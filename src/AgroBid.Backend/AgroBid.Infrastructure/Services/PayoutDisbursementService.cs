using AgroBid.Application.Interfaces;
using Microsoft.Extensions.Configuration;

namespace AgroBid.Infrastructure.Services;

/// <summary>
/// Bản cài đặt môi trường thử nghiệm (Sandbox) của IPayoutDisbursementProvider.
/// - Nhánh rút tự động (<= AutoWithdrawLimit): sinh mã chi hộ giả lập SBX-WD-xxxxxx để kiểm thử luồng khép kín.
/// - Nhánh Maker-Checker (> AutoWithdrawLimit): xác nhận mã UNC / mã giao dịch ngân hàng do Quản trị viên nhập.
/// Khi triển khai thương mại, chỉ cần thay đăng ký DI bằng provider gọi Open Banking / TGTT (9Pay, Bảo Kim, VNPay...).
/// </summary>
public sealed class SandboxPayoutDisbursementProvider : IPayoutDisbursementProvider
{
    private readonly string _mode;

    public SandboxPayoutDisbursementProvider(IConfiguration? configuration = null)
    {
        _mode = configuration?["EscrowBank:Mode"] ?? "Sandbox";
    }

    public string ProviderMode => _mode;

    public Task<PayoutDisbursementResultDto> ExecuteAutoPayoutAsync(
        PayoutDisbursementRequestDto request,
        CancellationToken cancellationToken = default)
    {
        if (request.Amount <= 0)
            throw new ArgumentException("Số tiền chi hộ phải lớn hơn 0.");

        if (string.IsNullOrWhiteSpace(request.AccountNumber))
            throw new ArgumentException("Thiếu số tài khoản ngân hàng thụ hưởng.");

        var reference = $"SBX-WD-{Random.Shared.Next(100000, 999999)}";
        var msg = $"[{_mode}] Đã ghi nhận lệnh chi hộ tự động ({reference}) số tiền {request.Amount:N0} VNĐ tới {request.BankName} ({request.AccountNumber} - {request.AccountHolderName}).";
        return Task.FromResult(new PayoutDisbursementResultDto(true, reference, _mode, msg));
    }

    public Task<PayoutDisbursementResultDto> ConfirmManualDisbursementAsync(
        PayoutDisbursementRequestDto request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.ManualBankReference) || request.ManualBankReference.Trim().Length < 3)
            throw new ArgumentException("Bắt buộc nhập Mã giao dịch ngân hàng / Mã UNC hợp lệ (tối thiểu 3 ký tự) khi phê duyệt chi trả.");

        var normalizedRef = request.ManualBankReference.Trim().ToUpperInvariant();
        var msg = $"[{_mode}] Đã xác nhận đối chiếu chi trả thủ công với mã giao dịch ngân hàng {normalizedRef}.";
        return Task.FromResult(new PayoutDisbursementResultDto(true, normalizedRef, _mode, msg));
    }
}
