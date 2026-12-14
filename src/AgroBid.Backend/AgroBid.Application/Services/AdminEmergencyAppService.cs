using AgroBid.Application.Interfaces;
using AgroBid.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Application.Services;

public class AdminEmergencyAppService
{
    private readonly IAgroBidDbContext _dbContext;
    private readonly IRealtimeAuctionNotifier _notifier;
    private readonly IDistributedLockManager _lockManager;
    private readonly IOutboxEventWriter? _outboxWriter;

    public AdminEmergencyAppService(
        IAgroBidDbContext dbContext,
        IRealtimeAuctionNotifier notifier,
        IDistributedLockManager lockManager,
        IOutboxEventWriter? outboxWriter = null)
    {
        _dbContext = dbContext;
        _notifier = notifier;
        _lockManager = lockManager;
        _outboxWriter = outboxWriter;
    }

    public async Task ForceCancelAuctionAsync(Guid sessionId, string adminName, string reason)
    {
        var sessionLockKey = $"lock:auction:{sessionId}";
        await using var sessionLock = await _lockManager.TryAcquireLockAsync(sessionLockKey, 2000)
            ?? throw new InvalidOperationException("Phiên đấu giá đang bị khóa bởi giao dịch khác. Thử lại sau 2 giây.");

        var session = await _dbContext.AuctionSessions
            .FirstOrDefaultAsync(s => s.Id == sessionId)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên đấu giá.");

        // Gọi hàm ForceCancel có sẵn trong Domain Entity của bạn
        session.ForceCancel();

        decimal refundedAmount = 0m;
        Guid? refundedBuyerId = session.CurrentLeaderBuyerId;

        // Xử lý hoàn 100% cọc cho người đang dẫn đầu (nếu có)
        if (session.CurrentLeaderBuyerId.HasValue)
        {
            var leaderWallet = await _dbContext.EscrowWallets
                .FirstOrDefaultAsync(w => w.OwnerId == session.CurrentLeaderBuyerId.Value);

            if (leaderWallet != null)
            {
                var lockedDeposit = leaderWallet.CalculateRequiredDeposit(session.CurrentHighestBid);
                if (leaderWallet.LockedBalance >= lockedDeposit)
                {
                    leaderWallet.ReleaseLockedDeposit(lockedDeposit);
                    refundedAmount = lockedDeposit;
                }
            }
        }

        if (_outboxWriter is not null)
        {
            await _outboxWriter.EnqueueAsync("SessionEmergencyClosedIntegrationEvent", new
            {
                SessionId = sessionId,
                AdminName = adminName,
                Reason = reason,
                RefundedBuyerId = refundedBuyerId,
                RefundedAmount = refundedAmount,
                ClosedAtUtc = DateTime.UtcNow
            });
        }

        await _dbContext.SaveChangesAsync();

        await _notifier.BroadcastSessionEmergencyClosedAsync(sessionId, adminName, reason);
    }
}