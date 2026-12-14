namespace AgroBid.Domain.Common;

public enum LotQualityGrade
{
    Unverified = 0,
    GradeA_Premium = 1,
    GradeB_Standard = 2,
    GradeC_Processing = 3
}

public enum AuctionSessionStatus
{
    Draft = 0,
    PendingAdminReview = 1,
    ApprovedReady = 2,
    LiveBidding = 3,
    SoftCloseExtended = 4,
    Settled = 5,
    Dispatched = 6,
    Completed = 7,
    Disputed = 8,
    Cancelled = 9
}

public abstract class BaseEntity
{
    public Guid Id { get; protected set; } = Guid.NewGuid();
    public DateTime CreatedAtUtc { get; protected set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; protected set; }

    protected void MarkUpdated()
    {
        UpdatedAtUtc = DateTime.UtcNow;
    }
}