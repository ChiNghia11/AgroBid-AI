namespace AgroBid.Domain.Entities;


public class WithdrawalRequest
{
    public string? ProcessedByAdmin { get; private set; }
    public DateTime? ProcessedAtUtc { get; private set; }
    public string? AdminNote { get; private set; }
    public const string StatusPending = "PENDING";
    public const string StatusApproved = "APPROVED";
    public const string StatusRejected = "REJECTED";

    public Guid Id { get; private set; }
    public Guid WalletId { get; private set; }
    public decimal Amount { get; private set; }
    public Guid LinkedBankAccountId { get; private set; }
    public string Status { get; private set; } = StatusPending;
    public DateTime RequestedAtUtc { get; private set; }

    // Constructor mặc định dành cho EF Core
    private WithdrawalRequest() { }

    public WithdrawalRequest(Guid walletId, decimal amount, Guid linkedBankAccountId)
    {
        if (walletId == Guid.Empty)
            throw new ArgumentException("WalletId không hợp lệ.", nameof(walletId));

        if (amount <= 0)
            throw new ArgumentException("Số tiền rút phải lớn hơn 0.", nameof(amount));

        if (linkedBankAccountId == Guid.Empty)
            throw new ArgumentException("LinkedBankAccountId không hợp lệ.", nameof(linkedBankAccountId));

        Id = Guid.NewGuid();
        WalletId = walletId;
        Amount = amount;
        LinkedBankAccountId = linkedBankAccountId;
        Status = StatusPending;
        RequestedAtUtc = DateTime.UtcNow;
    }

    /// <summary>
    /// Chuyển trạng thái lệnh rút tiền thành APPROVED
    /// </summary>
    public void MarkAsApproved(string adminName, DateTime processedAtUtc)
    {
        if (Status != "PENDING")
            throw new InvalidOperationException("Chỉ có thể duyệt các lệnh đang chờ (PENDING).");
            
        Status = "APPROVED";
        ProcessedByAdmin = adminName;
        ProcessedAtUtc = processedAtUtc;
    }

    /// <summary>
    /// Chuyển trạng thái lệnh rút tiền thành REJECTED
    /// </summary>
    public void MarkAsRejected(string adminName, string reason, DateTime processedAtUtc)
    {
        if (Status != "PENDING")
            throw new InvalidOperationException("Chỉ có thể từ chối các lệnh đang chờ (PENDING).");
            
        Status = "REJECTED";
        ProcessedByAdmin = adminName;
        AdminNote = reason;
        ProcessedAtUtc = processedAtUtc;
    }
}
