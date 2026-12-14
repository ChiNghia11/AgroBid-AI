using AgroBid.Application.Interfaces;
using AgroBid.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Application.Services;

public record ApproveWithdrawalResultDto(
    Guid WithdrawalId,
    Guid WalletId,
    Guid LinkedBankAccountId,
    decimal Amount,
    string Status,
    string DisbursementReference,
    string ProviderMode,
    string Message);

/// <summary>
/// Quản trị viên duyệt/từ chối lệnh rút tiền vượt hạn mức (Maker–Checker).
/// - Bắt buộc nhập Mã giao dịch ngân hàng / Mã UNC (DisbursementReference).
/// - Chống duyệt trùng (Idempotency) bằng khóa lock:withdrawal:{id} + kiểm tra trạng thái PENDING.
/// </summary>
public class AdminWithdrawalApprovalAppService
{
    private readonly IAgroBidDbContext _dbContext;
    private readonly IDistributedLockManager? _lockManager;
    private readonly IPayoutDisbursementProvider? _payoutProvider;

    public AdminWithdrawalApprovalAppService(
        IAgroBidDbContext dbContext,
        IDistributedLockManager? lockManager = null,
        IPayoutDisbursementProvider? payoutProvider = null)
    {
        _dbContext = dbContext;
        _lockManager = lockManager;
        _payoutProvider = payoutProvider;
    }

    public async Task<ApproveWithdrawalResultDto> ApproveWithdrawalAsync(
        Guid withdrawalRequestId,
        string adminName,
        string disbursementReference,
        string bankCode = "",
        string bankName = "",
        string accountNumber = "",
        string accountHolderName = "")
    {
        if (string.IsNullOrWhiteSpace(disbursementReference) || disbursementReference.Trim().Length < 3)
            throw new ArgumentException("Bắt buộc nhập Mã giao dịch ngân hàng / Mã UNC hợp lệ (tối thiểu 3 ký tự) trước khi phê duyệt.");

        IAsyncDisposable? withdrawalLock = null;
        if (_lockManager is not null)
        {
            withdrawalLock = await _lockManager.TryAcquireLockAsync($"lock:withdrawal:{withdrawalRequestId}", 3000)
                ?? throw new InvalidOperationException("Yêu cầu rút tiền này đang được xử lý đồng thời. Vui lòng chờ giây lát.");
        }

        try
        {
            var request = await _dbContext.WithdrawalRequests
                .FirstOrDefaultAsync(w => w.Id == withdrawalRequestId)
                ?? throw new KeyNotFoundException("Không tìm thấy lệnh rút tiền.");

            if (request.Status != WithdrawalRequest.StatusPending)
                throw new InvalidOperationException($"Yêu cầu rút tiền này đã được xử lý trước đó (trạng thái hiện tại: {request.Status}). Chặn duyệt trùng.");

            string finalRef = disbursementReference.Trim().ToUpperInvariant();
            string providerMode = _payoutProvider?.ProviderMode ?? "Sandbox";

            if (_payoutProvider is not null)
            {
                var confirmResult = await _payoutProvider.ConfirmManualDisbursementAsync(new PayoutDisbursementRequestDto(
                    request.Id,
                    Guid.Empty,
                    request.Amount,
                    bankCode,
                    bankName,
                    accountNumber,
                    accountHolderName,
                    ManualBankReference: finalRef));

                if (!confirmResult.Succeeded)
                    throw new InvalidOperationException(confirmResult.Message);

                finalRef = confirmResult.DisbursementReference;
                providerMode = confirmResult.ProviderMode;
            }

            request.MarkAsApproved(adminName, DateTime.UtcNow);
            await _dbContext.SaveChangesAsync();

            return new ApproveWithdrawalResultDto(
                request.Id,
                request.WalletId,
                request.LinkedBankAccountId,
                request.Amount,
                WithdrawalRequest.StatusApproved,
                finalRef,
                providerMode,
                $"[{providerMode}] Đã phê duyệt lệnh rút {request.Amount:N0} VNĐ với mã giao dịch ngân hàng {finalRef}.");
        }
        finally
        {
            if (withdrawalLock is not null)
                await withdrawalLock.DisposeAsync();
        }
    }

    public async Task<string> RejectWithdrawalAsync(Guid withdrawalRequestId, string adminName, string reason)
    {
        IAsyncDisposable? withdrawalLock = null;
        if (_lockManager is not null)
        {
            withdrawalLock = await _lockManager.TryAcquireLockAsync($"lock:withdrawal:{withdrawalRequestId}", 3000)
                ?? throw new InvalidOperationException("Yêu cầu rút tiền này đang được xử lý đồng thời. Vui lòng chờ giây lát.");
        }

        try
        {
            var request = await _dbContext.WithdrawalRequests
                .FirstOrDefaultAsync(w => w.Id == withdrawalRequestId)
                ?? throw new KeyNotFoundException("Không tìm thấy lệnh rút tiền.");

            if (request.Status != WithdrawalRequest.StatusPending)
                throw new InvalidOperationException($"Không thể từ chối lệnh đang ở trạng thái {request.Status}.");

            var wallet = await _dbContext.EscrowWallets
                .FirstOrDefaultAsync(w => w.Id == request.WalletId)
                ?? throw new InvalidOperationException("Không tìm thấy Ví Escrow liên kết.");

            // Hoàn tiền lại cho người dùng vì lệnh rút bị từ chối
            wallet.ReceiveCompensationOrPayment(request.Amount);

            request.MarkAsRejected(adminName, reason, DateTime.UtcNow);
            await _dbContext.SaveChangesAsync();

            return $"Đã từ chối lệnh rút tiền và hoàn {request.Amount:N0} VNĐ về ví người dùng. Lý do: {reason}";
        }
        finally
        {
            if (withdrawalLock is not null)
                await withdrawalLock.DisposeAsync();
        }
    }
}
