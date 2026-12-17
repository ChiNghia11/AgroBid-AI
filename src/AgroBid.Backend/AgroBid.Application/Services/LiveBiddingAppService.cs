using System.Collections.Concurrent;
using AgroBid.Application.Interfaces;
using AgroBid.Domain.Entities;

namespace AgroBid.Application.Services;

public record PlaceBidRequestDto(Guid BuyerId, decimal BidAmount, string? Role = "Buyer");

public record PlaceBidResultDto(
    Guid SessionId,
    decimal NewHighestBid,
    Guid LeaderBuyerId,
    decimal LockedDeposit,
    DateTime EndTimeUtc,
    bool TriggeredSoftClose,
    string Message);

public class LiveBiddingAppService
{
    private readonly IDistributedLockManager _lockManager;
    private readonly IAuctionBiddingRepository _repository;
    private readonly IRealtimeAuctionNotifier _notifier;
    private readonly ISystemConfigAppService _configService;
    private readonly IOutboxEventWriter? _outboxWriter;

    public LiveBiddingAppService(
        IDistributedLockManager lockManager,
        IAuctionBiddingRepository repository,
        IRealtimeAuctionNotifier notifier,
        ISystemConfigAppService configService,
        IOutboxEventWriter? outboxWriter = null)
    {
        _lockManager = lockManager;
        _repository = repository;
        _notifier = notifier;
        _configService = configService;
        _outboxWriter = outboxWriter;
    }

    public async Task<PlaceBidResultDto> PlaceRealTimeBidAsync(Guid sessionId, PlaceBidRequestDto request)
    {
        // 1. Khóa phân tán trên cả Phiên đấu giá VÀ Ví người mua
        var sessionLockKey = $"lock:auction:{sessionId}";
        var walletLockKey = $"lock:wallet:{request.BuyerId}";

        await using var sessionLock = await _lockManager.TryAcquireLockAsync(sessionLockKey, 2000)
            ?? throw new InvalidOperationException("BID-06: Phiên đấu giá đang xử lý lệnh đồng thời. Vui lòng thử lại.");

        await using var walletLock = await _lockManager.TryAcquireLockAsync(walletLockKey, 2000)
            ?? throw new InvalidOperationException("BID-07: Ví của bạn đang xử lý giao dịch ở phiên khác.");

        var session = await _repository.GetSessionByIdAsync(sessionId)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên đấu giá.");

        var lot = await _repository.GetLotByIdAsync(session.LotId)
            ?? throw new KeyNotFoundException("Không tìm thấy lô nông sản tương ứng.");

        // 2. Chặn tuyệt đối Nhà vườn tự đặt giá
        session.EnsureBidderIsNotFarmer(lot.FarmerId, request.BuyerId, request.Role);

        // Đọc cấu hình động từ RAM Cache / DB và đảm bảo không bao giờ thấp hơn MinStepPrice riêng của phiên
        var configMinStepPrice = await _configService.GetConfigValueAsync<decimal>("MinStepPrice", 200_000m);
        var effectiveMinStepPrice = Math.Max(session.MinStepPrice, configMinStepPrice);
        var dynamicSoftCloseSeconds = await _configService.GetConfigValueAsync<int>("SoftCloseSeconds", 30);

        // 3. Đồng nhất với Domain (AuctionSession.cs): lượt đặt đầu cho phép bằng FloorPrice; từ lượt 2 trở đi cộng bước giá tối thiểu
        var minRequiredBid = session.CurrentLeaderBuyerId.HasValue
            ? session.CurrentHighestBid + effectiveMinStepPrice
            : session.FloorPrice;
        if (request.BidAmount < minRequiredBid)
            throw new InvalidOperationException($"BR-03: Mức giá đặt ({request.BidAmount:N0} đ) phải tối thiểu từ {minRequiredBid:N0} đ.");

        var newBuyerWallet = await _repository.GetWalletByOwnerIdAsync(request.BuyerId)
            ?? throw new InvalidOperationException("Thương lái chưa kích hoạt Ví tạm giữ Escrow.");

        var previousLeaderId = session.CurrentLeaderBuyerId;
        var previousHighestBid = session.CurrentHighestBid;

        // 4. Áp dụng giá mới & kiểm tra Soft-Close với tham số động
        var triggeredSoftClose = session.ApplyNewLeadingBid(
            request.BuyerId,
            request.BidAmount,
            DateTime.UtcNow,
            lot.GetFreshnessWindow(),
            effectiveMinStepPrice,
            dynamicSoftCloseSeconds);

        // 5. Xử lý khóa cọc 10% và hoàn cọc
        decimal totalLockedForLeader;
        if (previousLeaderId.HasValue && previousLeaderId.Value == request.BuyerId)
        {
            totalLockedForLeader = newBuyerWallet.HoldDeltaDepositForCurrentLeader(previousHighestBid, request.BidAmount);
        }
        else
        {
            totalLockedForLeader = newBuyerWallet.HoldDepositForBid(request.BidAmount);

            if (previousLeaderId.HasValue)
            {
                var previousLeaderWallet = await _repository.GetWalletByOwnerIdAsync(previousLeaderId.Value);
                if (previousLeaderWallet is not null)
                {
                    // Hoàn 100% cọc cho người cũ (Sửa lỗi AUC-04)
                    var refundDeposit = previousLeaderWallet.CalculateRequiredDeposit(previousHighestBid);
                    previousLeaderWallet.ReleaseLockedDeposit(refundDeposit);
                }
            }
        }

        var bidRecord = new BidRecord(session.Id, request.BuyerId, request.BidAmount, totalLockedForLeader, triggeredSoftClose);
        await _repository.AddBidRecordAsync(bidRecord);

        if (_outboxWriter is not null)
        {
            await _outboxWriter.EnqueueAsync("BidPlacedIntegrationEvent", new
            {
                SessionId = session.Id,
                LotId = session.LotId,
                BuyerId = request.BuyerId,
                PreviousLeaderBuyerId = previousLeaderId,
                BidAmount = session.CurrentHighestBid,
                LockedDeposit = totalLockedForLeader,
                TriggeredSoftClose = triggeredSoftClose,
                EndTimeUtc = session.EndTimeUtc,
                OccurredAtUtc = DateTime.UtcNow
            });
        }

        await _repository.SaveChangesWithTransactionAsync();

        await _notifier.BroadcastNewBidPlacedAsync(
            session.Id,
            session.CurrentHighestBid,
            request.BuyerId,
            session.EndTimeUtc,
            triggeredSoftClose);

        return new PlaceBidResultDto(
            session.Id,
            session.CurrentHighestBid,
            request.BuyerId,
            totalLockedForLeader,
            session.EndTimeUtc,
            triggeredSoftClose,
            "Đặt giá thành công! Đã cập nhật cọc 10% nguyên tử trong Ví Escrow.");
    }
}