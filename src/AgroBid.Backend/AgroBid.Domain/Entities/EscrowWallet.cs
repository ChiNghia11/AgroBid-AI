using AgroBid.Domain.Common;

namespace AgroBid.Domain.Entities;

/// <summary>
/// Thực thể Ví Tạm giữ Bảo đảm (Escrow Wallet) - Thực thi BR-02, BID-02, BID-03, PAY-04, PAY-06
/// </summary>
public class EscrowWallet : BaseEntity
{
    public const decimal DepositPercentageRate = 0.10m;

    public Guid OwnerId { get; private set; }
    public decimal AvailableBalance { get; private set; }
    public decimal LockedBalance { get; private set; }
    public byte[] RowVersion { get; private set; } = Array.Empty<byte>();

    private EscrowWallet() { }

    public EscrowWallet(Guid ownerId, decimal initialBalance = 0m)
    {
        if (initialBalance < 0)
            throw new InvalidOperationException("Số dư khởi tạo không được âm.");

        OwnerId = ownerId;
        AvailableBalance = initialBalance;
        LockedBalance = 0m;
    }

    public decimal CalculateRequiredDeposit(decimal bidAmount)
    {
        return Math.Ceiling(bidAmount * DepositPercentageRate);
    }

    public bool HasSufficientDeposit(decimal bidAmount)
    {
        var requiredDeposit = CalculateRequiredDeposit(bidAmount);
        return AvailableBalance >= requiredDeposit;
    }

    /// <summary>
    /// BID-02: Khóa đúng 10% tiền cọc khi người mua mới vươn lên dẫn đầu (Thiếu 1 đồng cũng từ chối)
    /// </summary>
    public decimal HoldDepositForBid(decimal bidAmount)
    {
        var requiredDeposit = CalculateRequiredDeposit(bidAmount);
        if (AvailableBalance < requiredDeposit)
            throw new InvalidOperationException(
                $"BID-02: Số dư khả dụng ({AvailableBalance:N0} ₫) không đủ để giữ cọc 10% ({requiredDeposit:N0} ₫).");

        AvailableBalance -= requiredDeposit;
        LockedBalance += requiredDeposit;
        MarkUpdated();

        return requiredDeposit;
    }

    /// <summary>
    /// BID-03: Khi người đang dẫn đầu đặt giá cao hơn, chỉ giữ thêm phần chênh lệch (delta = need - oldDeposit)
    /// </summary>
    public decimal HoldDeltaDepositForCurrentLeader(decimal previousLeadingBid, decimal newBidAmount)
    {
        var oldDeposit = CalculateRequiredDeposit(previousLeadingBid);
        var newRequiredDeposit = CalculateRequiredDeposit(newBidAmount);
        var deltaDeposit = newRequiredDeposit - oldDeposit;

        if (deltaDeposit <= 0)
            return newRequiredDeposit;

        if (AvailableBalance < deltaDeposit)
            throw new InvalidOperationException(
                $"BID-03: Không đủ số dư khả dụng ({AvailableBalance:N0} ₫) để giữ thêm phần cọc chênh lệch ({deltaDeposit:N0} ₫).");

        AvailableBalance -= deltaDeposit;
        LockedBalance += deltaDeposit;
        MarkUpdated();

        return newRequiredDeposit;
    }

    /// <summary>
    /// BID-04: Giải phóng hoàn cọc nguyên tử khi bị thương lái khác vượt giá
    /// </summary>
    public void ReleaseLockedDeposit(decimal lockedDepositAmount)
    {
        if (lockedDepositAmount <= 0 || LockedBalance < lockedDepositAmount)
            throw new InvalidOperationException("Số tiền yêu cầu giải phóng vượt quá số dư đang tạm giữ.");

        LockedBalance -= lockedDepositAmount;
        AvailableBalance += lockedDepositAmount;
        MarkUpdated();
    }

    /// <summary>
    /// PAY-06 & PAY-07: Không giải ngân toàn bộ lô chỉ từ 10% cọc; chỉ giải ngân khi đã thu đủ 90% còn lại
    /// </summary>
    public void SettleFullLotPaymentToFarmer(
        decimal finalLotPrice,
        decimal lockedDepositAmount,
        bool isRemaining90PercentPaid,
        EscrowWallet farmerWallet)
    {
        if (!isRemaining90PercentPaid)
        {
            var remaining90 = finalLotPrice - lockedDepositAmount;
            throw new InvalidOperationException(
                $"PAY-06: Chưa thể giải ngân {finalLotPrice:N0} ₫ khi chỉ mới giữ 10% cọc ({lockedDepositAmount:N0} ₫). Cần hoàn tất thu {remaining90:N0} ₫ còn lại.");
        }

        if (LockedBalance < lockedDepositAmount)
            throw new InvalidOperationException("Số dư cọc đang khóa không khớp để tất toán.");

        LockedBalance -= lockedDepositAmount;
        farmerWallet.ReceiveCompensationOrPayment(finalLotPrice);
        MarkUpdated();
    }

    /// <summary>
    /// BR-06: Tịch thu 100% cọc của thương lái tự ý bỏ kèo để bồi thường cho Nhà vườn
    /// </summary>
    public void ForfeitDepositToFarmer(decimal penaltyDepositAmount, EscrowWallet farmerWallet)
    {
        if (LockedBalance < penaltyDepositAmount)
            throw new InvalidOperationException("Số dư đóng băng không đủ để khấu trừ phạt bỏ cọc.");

        LockedBalance -= penaltyDepositAmount;
        farmerWallet.ReceiveCompensationOrPayment(penaltyDepositAmount);
        MarkUpdated();
    }

    public void ReceiveCompensationOrPayment(decimal amount)
    {
        if (amount <= 0)
            throw new ArgumentException("Số tiền nhận vào phải lớn hơn 0.");

        AvailableBalance += amount;
        MarkUpdated();
    }

    /// <summary>
    /// Trừ số dư khả dụng khi người dùng tạo lệnh rút tiền (tự động hoặc chờ Admin duyệt)
    /// </summary>
    public void WithdrawFromAvailableBalance(decimal amount)
    {
        if (amount <= 0)
            throw new ArgumentException("Số tiền rút phải lớn hơn 0.");

        if (AvailableBalance < amount)
            throw new InvalidOperationException(
                $"Số dư khả dụng ({AvailableBalance:N0} đ) không đủ để rút {amount:N0} đ. (Lưu ý: Tiền cọc 10% đang khóa trong phiên đấu giá không thể rút).");

        AvailableBalance -= amount;
        MarkUpdated();
    }
}