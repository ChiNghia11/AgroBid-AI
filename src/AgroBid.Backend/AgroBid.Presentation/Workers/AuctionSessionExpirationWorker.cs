using AgroBid.Application.Interfaces;
using AgroBid.Domain.Common;
using AgroBid.Infrastructure.Persistence;
using AgroBid.Presentation.Controllers;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Workers;

public record ExpiredSessionCandidateRow(
    Guid Id,
    Guid LotId,
    decimal CurrentHighestBid,
    Guid? CurrentLeaderBuyerId,
    string Status,
    DateTime EndTimeUtc);

/// <summary>
/// Tiến trình nền tự động chốt các phiên đấu giá đã hết thời gian (EndTimeUtc <= UtcNow).
/// - Tạo DI scope độc lập qua IServiceScopeFactory trong mỗi chu kỳ (không tiêm DbContext vào Singleton).
/// - Dùng chung khóa phân tán IDistributedLockManager với key "lock:auction:{sessionId}" giống LiveBiddingAppService
///   và kiểm tra lại EndTimeUtc bên trong vùng khóa để chống Race Condition với Soft-Close (+30s).
/// - Phân tách rõ 2 nhánh:
///     + Có người đặt giá (CurrentLeaderBuyerId != null) -> Completed (Chờ bàn giao QR)
///     + Không có lượt đặt giá (CurrentLeaderBuyerId == null) -> Cancelled (Hết giờ không có người mua)
/// </summary>
public class AuctionSessionExpirationWorker : BackgroundService
{
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(5);

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IDistributedLockManager _lockManager;
    private readonly IHubContext<BiddingHub> _hubContext;
    private readonly ILogger<AuctionSessionExpirationWorker> _logger;

    public AuctionSessionExpirationWorker(
        IServiceScopeFactory scopeFactory,
        IDistributedLockManager lockManager,
        IHubContext<BiddingHub> hubContext,
        ILogger<AuctionSessionExpirationWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _lockManager = lockManager;
        _hubContext = hubContext;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("AuctionSessionExpirationWorker started (poll interval: {Seconds}s).", PollInterval.TotalSeconds);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessExpiredSessionsOnceAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                // Bọc try-catch tuyệt đối để lỗi DB tạm thời không làm dừng BackgroundService
                _logger.LogError(ex, "Error occurred while scanning expired auction sessions.");
            }

            try
            {
                await Task.Delay(PollInterval, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    /// <summary>
    /// Thực hiện 1 chu kỳ quét và chốt các phiên đã quá giờ (tách hàm public để phục vụ kiểm thử đơn vị/tích hợp).
    /// </summary>
    public async Task<int> ProcessExpiredSessionsOnceAsync(CancellationToken cancellationToken = default)
    {
        List<Guid> candidateIds;
        await using (var listScope = _scopeFactory.CreateAsyncScope())
        {
            var db = listScope.ServiceProvider.GetRequiredService<AgroBidDbContext>();
            candidateIds = await db.AuctionSessions
                .AsNoTracking()
                .Where(s =>
                    (s.Status == AuctionSessionStatus.LiveBidding || s.Status == AuctionSessionStatus.SoftCloseExtended) &&
                    s.EndTimeUtc <= DateTime.UtcNow)
                .Select(s => s.Id)
                .ToListAsync(cancellationToken);
        }

        if (candidateIds.Count == 0)
            return 0;

        int closedCount = 0;

        foreach (var sessionId in candidateIds)
        {
            if (cancellationToken.IsCancellationRequested)
                break;

            // Dùng ĐÚNG key khóa với LiveBiddingAppService để chống Race Condition với lệnh đặt giá Soft-Close ở giây cuối
            var sessionLockKey = $"lock:auction:{sessionId}";
            await using var sessionLock = await _lockManager.TryAcquireLockAsync(sessionLockKey, 2000);
            if (sessionLock is null)
            {
                // Phiên đang có người đặt giá -> bỏ qua nhịp này, quét lại sau 5 giây
                continue;
            }

            await using var scope = _scopeFactory.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AgroBidDbContext>();

            // Đọc lại dữ liệu mới nhất BÊN TRONG vùng khóa và kiểm tra lại EndTimeUtc <= UtcNow
            var fresh = await db.AuctionSessions
                .AsNoTracking()
                .Where(s => s.Id == sessionId)
                .Select(s => new
                {
                    s.Id,
                    s.LotId,
                    s.CurrentHighestBid,
                    s.CurrentLeaderBuyerId,
                    s.Status,
                    s.EndTimeUtc
                })
                .FirstOrDefaultAsync(cancellationToken);

            if (fresh is null)
                continue;

            var stillOpen = fresh.Status == AuctionSessionStatus.LiveBidding ||
                            fresh.Status == AuctionSessionStatus.SoftCloseExtended;

            if (!stillOpen || fresh.EndTimeUtc > DateTime.UtcNow)
            {
                // Phiên vừa được Soft-Close gia hạn thêm +30s hoặc đã đóng -> không can thiệp
                continue;
            }

            var hasWinner = fresh.CurrentLeaderBuyerId.HasValue;
            var targetStatus = hasWinner
                ? nameof(AuctionSessionStatus.Completed)
                : nameof(AuctionSessionStatus.Cancelled);
            var outcome = hasWinner ? "WINNER_AWAITING_HANDOVER" : "EXPIRED_NO_BID";
            var summaryMessage = hasWinner
                ? "Phiên đấu giá đã kết thúc. Đã xác định thương lái trúng phiên và chuyển sang giai đoạn bàn giao QR tại vườn."
                : "Phiên đấu giá đã hết thời gian và kết thúc không có lượt đặt giá nào.";

            // Cập nhật nguyên tử có điều kiện để tránh chạm tới thực thể Domain và chống ghi đè lặp
            var affected = await db.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.AuctionSessions
                SET Status = {1}
                WHERE Id = {0}
                  AND Status IN ('LiveBidding', 'SoftCloseExtended')
                  AND EndTimeUtc <= SYSUTCDATETIME();",
                new object[] { sessionId, targetStatus },
                cancellationToken);

            if (affected <= 0)
                continue;

            closedCount++;

            string? winnerAlias = hasWinner
                ? SessionSharedHelpers.MaskBuyerAlias(fresh.CurrentLeaderBuyerId!.Value)
                : null;

            _logger.LogInformation(
                "Auto-closed expired session {SessionId} -> Status={Status}, Outcome={Outcome}, HighestBid={Bid}",
                sessionId, targetStatus, outcome, fresh.CurrentHighestBid);

            await _hubContext.Clients.All.SendAsync(
                "SessionEndedEvent",
                new
                {
                    SessionId = sessionId,
                    LotId = fresh.LotId,
                    Status = targetStatus,
                    Outcome = outcome,
                    FinalPrice = hasWinner ? fresh.CurrentHighestBid : 0m,
                    WinnerBuyerId = fresh.CurrentLeaderBuyerId,
                    WinnerBuyerName = winnerAlias,
                    Message = summaryMessage,
                    ClosedAtUtc = DateTime.UtcNow
                },
                cancellationToken);
        }

        return closedCount;
    }
}
