using AgroBid.Application.Interfaces;
using AgroBid.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Application.Services;

public record ProcessWithdrawalRequestDto(
    Guid UserId,
    decimal Amount,
    Guid LinkedBankAccountId,
    string? Note = null,
    string BankCode = "VCB",
    string BankName = "Ngân hàng liên kết",
    string AccountNumber = "0000000000",
    string AccountHolderName = "CHU TAI KHOAN");

public record ProcessWithdrawalResultDto(
    bool IsAutoApproved,
    string Status,
    string? TransactionCode,
    Guid? WithdrawalRequestId,
    decimal Amount,
    decimal AvailableBalance,
    decimal LockedBalance,
    string Message,
    string ProviderMode = "Sandbox");

/// <summary>
/// Dịch vụ xử lý rút tiền từ Ví Escrow theo hạn mức cấu hình động AutoWithdrawLimit.
/// Thống nhất kênh chi hộ qua IPayoutDisbursementProvider (DIP thuần):
/// - <= AutoWithdrawLimit: gọi ExecuteAutoPayoutAsync (môi trường Sandbox sinh mã SBX-WD-xxxxxx).
/// - > AutoWithdrawLimit: tạo WithdrawalRequest trạng thái PENDING chờ Quản trị viên duyệt Maker-Checker.
/// </summary>
public class WalletPaymentAppService
{
    private const decimal MinWithdrawalAmount = 50_000m;
    private const decimal DefaultAutoWithdrawLimit = 50_000_000m;

    private readonly IAgroBidDbContext _dbContext;
    private readonly ISystemConfigAppService _configService;
    private readonly IDistributedLockManager _lockManager;
    private readonly IPayoutDisbursementProvider? _payoutProvider;

    public WalletPaymentAppService(
        IAgroBidDbContext dbContext,
        ISystemConfigAppService configService,
        IDistributedLockManager lockManager,
        IPayoutDisbursementProvider? payoutProvider = null)
    {
        _dbContext = dbContext;
        _configService = configService;
        _lockManager = lockManager;
        _payoutProvider = payoutProvider;
    }

    public async Task<ProcessWithdrawalResultDto> ProcessWithdrawalAsync(ProcessWithdrawalRequestDto request)
    {
        if (request.Amount < MinWithdrawalAmount)
            throw new InvalidOperationException("Số tiền rút tối thiểu về ngân hàng là 50.000 VNĐ.");

        if (request.LinkedBankAccountId == Guid.Empty)
            throw new InvalidOperationException("Vui lòng chọn tài khoản ngân hàng liên kết hợp lệ để nhận tiền.");

        // Khóa ví để chống rút trùng số dư khi gửi nhiều yêu cầu đồng thời
        var walletLockKey = $"lock:wallet:{request.UserId}";
        await using var walletLock = await _lockManager.TryAcquireLockAsync(walletLockKey, 2000)
            ?? throw new InvalidOperationException("Ví của bạn đang xử lý giao dịch khác. Vui lòng thử lại sau giây lát.");

        var wallet = await _dbContext.EscrowWallets
            .FirstOrDefaultAsync(w => w.OwnerId == request.UserId)
            ?? throw new InvalidOperationException("Không tìm thấy Ví Escrow của người dùng.");

        var autoWithdrawLimit = await _configService.GetConfigValueAsync<decimal>(
            "AutoWithdrawLimit",
            DefaultAutoWithdrawLimit);

        // Luôn trừ trước AvailableBalance để giữ tiền và chống rút vượt số dư
        wallet.WithdrawFromAvailableBalance(request.Amount);

        if (request.Amount > autoWithdrawLimit)
        {
            var pendingRequest = new WithdrawalRequest(
                wallet.Id,
                request.Amount,
                request.LinkedBankAccountId);

            await _dbContext.WithdrawalRequests.AddAsync(pendingRequest);
            await _dbContext.SaveChangesAsync();

            return new ProcessWithdrawalResultDto(
                IsAutoApproved: false,
                Status: WithdrawalRequest.StatusPending,
                TransactionCode: null,
                WithdrawalRequestId: pendingRequest.Id,
                Amount: request.Amount,
                AvailableBalance: wallet.AvailableBalance,
                LockedBalance: wallet.LockedBalance,
                Message: $"Yêu cầu rút {request.Amount:N0} VNĐ vượt hạn mức tự động ({autoWithdrawLimit:N0} VNĐ). Đã chuyển Quản trị viên kiểm duyệt Maker–Checker.",
                ProviderMode: _payoutProvider?.ProviderMode ?? "Sandbox");
        }

        // Nhánh <= AutoWithdrawLimit: gọi qua IPayoutDisbursementProvider để thống nhất kiến trúc chi hộ
        string transactionCode;
        string providerMode;
        if (_payoutProvider is not null)
        {
            var payoutResult = await _payoutProvider.ExecuteAutoPayoutAsync(new PayoutDisbursementRequestDto(
                Guid.NewGuid(),
                request.UserId,
                request.Amount,
                request.BankCode,
                request.BankName,
                request.AccountNumber,
                request.AccountHolderName,
                Note: request.Note));

            if (!payoutResult.Succeeded)
                throw new InvalidOperationException(payoutResult.Message);

            transactionCode = payoutResult.DisbursementReference;
            providerMode = payoutResult.ProviderMode;
        }
        else
        {
            transactionCode = $"SBX-WD-{Random.Shared.Next(100000, 999999)}";
            providerMode = "Sandbox";
        }

        await _dbContext.SaveChangesAsync();

        return new ProcessWithdrawalResultDto(
            IsAutoApproved: true,
            Status: "COMPLETED",
            TransactionCode: transactionCode,
            WithdrawalRequestId: null,
            Amount: request.Amount,
            AvailableBalance: wallet.AvailableBalance,
            LockedBalance: wallet.LockedBalance,
            Message: $"[{providerMode}] Rút tiền tự động thành công {request.Amount:N0} VNĐ. Mã chi hộ: {transactionCode}.",
            ProviderMode: providerMode);
    }
}
