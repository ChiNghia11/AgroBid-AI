using AgroBid.Domain.Common;

namespace AgroBid.Domain.Entities;

public class BidRecord : BaseEntity
{
    public Guid SessionId { get; private set; }
    public Guid BuyerId { get; private set; }
    public decimal BidAmount { get; private set; }
    public decimal LockedDepositAmount { get; private set; }
    public bool TriggeredSoftClose { get; private set; }
    public DateTime PlacedAtUtc { get; private set; }

    private BidRecord() { }

    public BidRecord(
        Guid sessionId,
        Guid buyerId,
        decimal bidAmount,
        decimal lockedDepositAmount,
        bool triggeredSoftClose)
    {
        SessionId = sessionId;
        BuyerId = buyerId;
        BidAmount = bidAmount;
        LockedDepositAmount = lockedDepositAmount;
        TriggeredSoftClose = triggeredSoftClose;
        PlacedAtUtc = DateTime.UtcNow;
    }
}