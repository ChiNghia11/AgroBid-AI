using AgroBid.Domain.Common;
using AgroBid.Domain.ValueObjects;

namespace AgroBid.Domain.Entities;

/// <summary>
/// Thực thể Phiên đấu giá Thời gian thực - Thực thi BR-03, BR-04, BR-05, FAR-07, BID-08, BID-09, BID-10
/// </summary>
public class AuctionSession : BaseEntity
{
    public const int SoftCloseThresholdSeconds = 15;
    public const int SoftCloseExtensionSeconds = 30;
    public const int MaxSoftCloseExtensions = 3; // BID-09: Trần gia hạn demo tối đa 3 lần

    public Guid LotId { get; private set; }
    public decimal FloorPrice { get; private set; }
    public decimal MinStepPrice { get; private set; }
    public decimal CurrentHighestBid { get; private set; }
    public Guid? CurrentLeaderBuyerId { get; private set; }
    public DateTime StartTimeUtc { get; private set; }
    public DateTime EndTimeUtc { get; private set; }
    public int SoftCloseExtensionCount { get; private set; }
    public AuctionSessionStatus Status { get; private set; }
    public byte[] RowVersion { get; private set; } = Array.Empty<byte>();

    private AuctionSession() { }

    public AuctionSession(
        Guid lotId,
        decimal floorPrice,
        decimal minStepPrice,
        DateTime startTimeUtc,
        DateTime endTimeUtc,
        HarvestFreshnessWindow freshnessWindow)
    {
        if (floorPrice <= 0 || minStepPrice <= 0)
            throw new ArgumentException("Giá khởi điểm và bước giá tối thiểu phải lớn hơn 0.");

        if (!freshnessWindow.IsWithinSafeWindow(endTimeUtc))
            throw new InvalidOperationException("BR-05: Thời gian kết thúc phiên vượt quá ngưỡng độ tươi an toàn của nông sản.");

        LotId = lotId;
        FloorPrice = floorPrice;
        MinStepPrice = minStepPrice;
        CurrentHighestBid = floorPrice;
        StartTimeUtc = startTimeUtc;
        EndTimeUtc = endTimeUtc;
        Status = AuctionSessionStatus.LiveBidding;
    }

    /// <summary>
    /// FAR-07: Nhà vườn không được phép đặt giá vào phiên đấu giá
    /// </summary>
    public void EnsureBidderIsNotFarmer(Guid lotFarmerId, Guid bidderId, string? bidderRole = null)
    {
        if (bidderId == lotFarmerId || string.Equals(bidderRole, "Farmer", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("FAR-07: Nhà vườn chỉ theo dõi giá, không được phép đặt giá vào phiên đấu giá.");
        }
    }

    /// <summary>
    /// BR-03, BID-01, BID-08, BID-09, BID-10: Kiểm tra bước giá biên, thời điểm chốt và gia hạn Soft-Close (hỗ trợ cấu hình động)
    /// </summary>
    public bool ApplyNewLeadingBid(
        Guid buyerId,
        decimal newBidAmount,
        DateTime currentUtc,
        HarvestFreshnessWindow freshnessWindow,
        decimal? dynamicMinStepPrice = null,
        int? dynamicSoftCloseSeconds = null)
    {
        if (Status != AuctionSessionStatus.LiveBidding && Status != AuctionSessionStatus.SoftCloseExtended)
            throw new InvalidOperationException("BID-10: Phiên đấu giá hiện đã đóng, không nhận thêm lệnh đặt giá.");

        // BID-10: Không nhận bid tại hoặc sau thời điểm đóng (currentUtc >= EndTimeUtc)
        if (currentUtc >= EndTimeUtc)
            throw new InvalidOperationException("BID-10: Phiên đấu giá đã chạm thời điểm kết thúc.");

        // Ưu tiên bước giá động từ SystemConfiguration nếu có truyền vào
        var effectiveMinStepPrice = dynamicMinStepPrice is > 0
            ? dynamicMinStepPrice.Value
            : MinStepPrice;

        // BR-03 & BID-01: Kiểm tra bước giá biên chính xác từng đồng
        var minimumValidBid = CurrentLeaderBuyerId.HasValue
            ? CurrentHighestBid + effectiveMinStepPrice
            : FloorPrice;

        if (newBidAmount < minimumValidBid)
            throw new InvalidOperationException(
                $"BR-03 (BID-01): Mức giá đặt ({newBidAmount:N0} ₫) thấp hơn mức tối thiểu hợp lệ ({minimumValidBid:N0} ₫).");

        CurrentHighestBid = newBidAmount;
        CurrentLeaderBuyerId = buyerId;

        // BID-08 & BID-09: Gia hạn Soft-Close theo số giây cấu hình động khi 0 < remainingSeconds <= 15s, chưa vượt trần 3 lần và chưa vượt hạn độ tươi
        bool triggeredSoftClose = false;
        var remainingSeconds = (EndTimeUtc - currentUtc).TotalSeconds;
        var effectiveSoftCloseSeconds = dynamicSoftCloseSeconds is > 0
            ? dynamicSoftCloseSeconds.Value
            : SoftCloseExtensionSeconds;

        if (remainingSeconds > 0 && remainingSeconds <= SoftCloseThresholdSeconds && SoftCloseExtensionCount < MaxSoftCloseExtensions)
        {
            var proposedEndTime = EndTimeUtc.AddSeconds(effectiveSoftCloseSeconds);
            if (freshnessWindow.IsWithinSafeWindow(proposedEndTime))
            {
                EndTimeUtc = proposedEndTime;
                SoftCloseExtensionCount++;
                Status = AuctionSessionStatus.SoftCloseExtended;
                triggeredSoftClose = true;
            }
        }

        MarkUpdated();
        return triggeredSoftClose;
    }

    public void CloseAndSettleSession()
    {
        Status = AuctionSessionStatus.Settled;
        MarkUpdated();
    }

    /// <summary>
    /// Admin ép đóng phiên khẩn cấp (Force Cancel) khi phát hiện bất thường hoặc sự cố
    /// </summary>
    public void ForceCancel()
    {
        if (Status == AuctionSessionStatus.Cancelled)
            throw new InvalidOperationException("Phiên đấu giá này đã bị hủy khẩn cấp trước đó.");

        if (Status == AuctionSessionStatus.Settled || Status == AuctionSessionStatus.Completed)
            throw new InvalidOperationException("Không thể ép đóng phiên đấu giá đã tất toán hoặc hoàn thành.");

        Status = AuctionSessionStatus.Cancelled;
        MarkUpdated();
    }
}