using AgroBid.Domain.Common;
using AgroBid.Domain.ValueObjects;

namespace AgroBid.Domain.Entities;

/// <summary>
/// Thực thể Lô Nông sản Ngắn hạn của Nhà vườn
/// </summary>
public class AuctionLot : BaseEntity
{
    public Guid FarmerId { get; private set; }
    public Guid? DispatchId { get; private set; }
    public string CropName { get; private set; } = string.Empty;
    public decimal EstimatedWeightKg { get; private set; }
    public string HarvestLocationGeo { get; private set; } = string.Empty;
    public decimal RequiredColdTempCelsius { get; private set; }
    public DateTime HarvestedAtUtc { get; private set; }
    public int MaxShelfLifeHours { get; private set; }
    public DateTime SafeExpirationUtc { get; private set; }
    public AuctionSessionStatus Status { get; private set; }

    public AiQualityPassport? QualityPassport { get; private set; }

    private AuctionLot() { }

    public AuctionLot(
        Guid farmerId,
        string cropName,
        decimal estimatedWeightKg,
        string harvestLocationGeo,
        decimal requiredColdTempCelsius,
        DateTime harvestedAtUtc,
        int maxShelfLifeHours)
    {
        var freshness = new HarvestFreshnessWindow(harvestedAtUtc, maxShelfLifeHours);

        FarmerId = farmerId;
        CropName = cropName;
        EstimatedWeightKg = estimatedWeightKg;
        HarvestLocationGeo = harvestLocationGeo;
        RequiredColdTempCelsius = requiredColdTempCelsius;
        HarvestedAtUtc = freshness.HarvestedAtUtc;
        MaxShelfLifeHours = freshness.MaxShelfLifeHours;
        SafeExpirationUtc = freshness.SafeExpirationUtc;
        Status = AuctionSessionStatus.Draft;
    }

    public HarvestFreshnessWindow GetFreshnessWindow() =>
        new(HarvestedAtUtc, MaxShelfLifeHours);

    /// <summary>
    /// BR-01: Đánh giá cổng kiểm định tự động ngay khi gắn Hộ chiếu AI
    /// </summary>
    public void AttachAiPassportAndEvaluateGate(AiQualityPassport passport)
    {
        QualityPassport = passport;

        if (passport.IsAutoApprovedByBr01())
        {
            Status = AuctionSessionStatus.ApprovedReady;
        }
        else if (passport.RequiresAdminReviewByBr01())
        {
            Status = AuctionSessionStatus.PendingAdminReview;
        }
        else
        {
            throw new InvalidOperationException(
                $"BR-01: Điểm tin cậy AI ({passport.ConfidenceScore}%) dưới 50%. Yêu cầu chụp lại ảnh lô hàng rõ nét hơn.");
        }

        MarkUpdated();
    }
}