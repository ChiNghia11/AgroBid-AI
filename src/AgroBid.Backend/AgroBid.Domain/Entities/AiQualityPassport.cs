using AgroBid.Domain.Common;

namespace AgroBid.Domain.Entities;

/// <summary>
/// Hộ chiếu Chất lượng Nông sản từ mô hình YOLOv11 (Thực thi BR-01)
/// </summary>
public class AiQualityPassport : BaseEntity
{
    public const decimal AutoApprovalThreshold = 80.0m;
    public const decimal ManualReviewThreshold = 50.0m;

    public Guid LotId { get; private set; }
    public Guid? ReviewedByAdminId { get; private set; }
    public LotQualityGrade AssignedGrade { get; private set; }
    public decimal ConfidenceScore { get; private set; }
    public decimal UniformityRatio { get; private set; }
    public decimal DefectRate { get; private set; }
    public string BoundingBoxImageUrl { get; private set; } = string.Empty;
    public decimal SuggestedFloorPrice { get; private set; }
    public DateTime InspectedAtUtc { get; private set; }

    private AiQualityPassport() { }

    public AiQualityPassport(
        Guid lotId,
        LotQualityGrade assignedGrade,
        decimal confidenceScore,
        decimal uniformityRatio,
        decimal defectRate,
        string boundingBoxImageUrl,
        decimal suggestedFloorPrice)
    {
        if (confidenceScore < 0 || confidenceScore > 100)
            throw new ArgumentException("Điểm tin cậy AI (Confidence Score) phải nằm trong khoảng 0 - 100.");

        LotId = lotId;
        AssignedGrade = assignedGrade;
        ConfidenceScore = confidenceScore;
        UniformityRatio = uniformityRatio;
        DefectRate = defectRate;
        BoundingBoxImageUrl = boundingBoxImageUrl;
        SuggestedFloorPrice = suggestedFloorPrice;
        InspectedAtUtc = DateTime.UtcNow;
    }

    public bool IsAutoApprovedByBr01() => ConfidenceScore >= AutoApprovalThreshold;

    public bool RequiresAdminReviewByBr01() =>
        ConfidenceScore >= ManualReviewThreshold && ConfidenceScore < AutoApprovalThreshold;
}