using AgroBid.Application.Interfaces;
using AgroBid.Application.Services;
using AgroBid.Domain.Common;
using AgroBid.Domain.Entities;
using AgroBid.Infrastructure.Persistence;
using AgroBid.Infrastructure.Services;
using AgroBid.Presentation.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Controllers;

public record UpdateSystemConfigRequest(string ConfigValue, string? Description = null);

public record ForceCancelAuctionRequest(string? Reason = null);

public record RejectWithdrawalRequest(string? Reason = null);

public record ApproveWithdrawalRequest(string DisbursementReference);

public record PendingWithdrawalDetailRowDto(
    Guid Id,
    Guid WalletId,
    Guid OwnerId,
    string OwnerFullName,
    string OwnerPhone,
    decimal Amount,
    Guid LinkedBankAccountId,
    string BankCode,
    string BankName,
    string AccountNumber,
    string AccountHolderName,
    string Status,
    DateTime RequestedAtUtc,
    string? DisbursementReference);

public record AdminSessionRowDto(
    Guid SessionId,
    Guid LotId,
    string CropName,
    decimal EstimatedWeightKg,
    decimal FloorPrice,
    decimal CurrentHighestBid,
    Guid? CurrentLeaderBuyerId,
    string? LeaderBuyerName,
    string Status,
    DateTime EndTimeUtc,
    int SoftCloseExtensionCount);

public record IntCountRow(int Value);

/// <summary>
/// API Quản trị hệ thống: chỉ tài khoản có vai trò Admin mới được phép truy cập
/// </summary>
[ApiController]
[Route("api/v1/admin")]
[Authorize(Roles = "Admin")]
public class AdminPanelController : ControllerBase
{
    private readonly AgroBidDbContext _dbContext;
    private readonly ISystemConfigAppService _configService;
    private readonly AdminEmergencyAppService _emergencyService;
    private readonly AdminWithdrawalApprovalAppService _withdrawalApprovalService;
    private readonly RedisDistributedLockManager _lockManager;
    private readonly OutboxProcessorBackgroundService _outboxWorker;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;

    public AdminPanelController(
        AgroBidDbContext dbContext,
        ISystemConfigAppService configService,
        AdminEmergencyAppService emergencyService,
        AdminWithdrawalApprovalAppService withdrawalApprovalService,
        RedisDistributedLockManager lockManager,
        OutboxProcessorBackgroundService outboxWorker,
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration)
    {
        _dbContext = dbContext;
        _configService = configService;
        _emergencyService = emergencyService;
        _withdrawalApprovalService = withdrawalApprovalService;
        _lockManager = lockManager;
        _outboxWorker = outboxWorker;
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
    }

    [HttpGet("dashboard-stats")]
    public async Task<IActionResult> GetDashboardStats()
    {
        await _dbContext.EnsureAdminPhase1TablesAsync();

        var activeSessions = await _dbContext.AuctionSessions.CountAsync(
            s => s.Status == AuctionSessionStatus.LiveBidding || s.Status == AuctionSessionStatus.SoftCloseExtended);
        var awaitingHandoverSessions = await _dbContext.AuctionSessions.CountAsync(
            s => s.Status == AuctionSessionStatus.Completed);
        var settledSessions = await _dbContext.AuctionSessions.CountAsync(
            s => s.Status == AuctionSessionStatus.Settled);
        var cancelledSessions = await _dbContext.AuctionSessions.CountAsync(
            s => s.Status == AuctionSessionStatus.Cancelled);
        var pendingReviewLots = await _dbContext.AuctionLots.CountAsync(
            l => l.Status == AuctionSessionStatus.PendingAdminReview);
        var pendingWithdrawals = await _dbContext.WithdrawalRequests.CountAsync(
            w => w.Status == WithdrawalRequest.StatusPending);

        var totalUsersRow = await _dbContext.Database
            .SqlQueryRaw<IntCountRow>("SELECT COUNT(*) AS Value FROM dbo.Users")
            .FirstOrDefaultAsync();

        int supportThreads = 0;
        try
        {
            var threadsRow = await _dbContext.Database
                .SqlQueryRaw<IntCountRow>("SELECT COUNT(DISTINCT ThreadId) AS Value FROM dbo.SupportMessages")
                .FirstOrDefaultAsync();
            supportThreads = threadsRow?.Value ?? 0;
        }
        catch { }

        return Ok(new
        {
            ActiveSessions = activeSessions,
            AwaitingHandoverSessions = awaitingHandoverSessions,
            SettledSessions = settledSessions,
            CancelledSessions = cancelledSessions,
            PendingReviewLots = pendingReviewLots,
            PendingWithdrawals = pendingWithdrawals,
            TotalUsers = totalUsersRow?.Value ?? 0,
            SupportThreads = supportThreads,
            GeneratedAtUtc = DateTime.UtcNow
        });
    }

    [HttpGet("sessions")]
    public async Task<IActionResult> GetAllSessionsForAdmin()
    {
        await _dbContext.EnsureAdminPhase1TablesAsync();

        var rows = await _dbContext.Database
            .SqlQueryRaw<AdminSessionRowDto>(@"
                SELECT
                    s.Id AS SessionId,
                    s.LotId,
                    l.CropName,
                    l.EstimatedWeightKg,
                    s.FloorPrice,
                    s.CurrentHighestBid,
                    s.CurrentLeaderBuyerId,
                    u.FullName AS LeaderBuyerName,
                    s.Status,
                    s.EndTimeUtc,
                    s.SoftCloseExtensionCount
                FROM dbo.AuctionSessions s
                INNER JOIN dbo.AuctionLots l ON s.LotId = l.Id
                LEFT JOIN dbo.Users u ON s.CurrentLeaderBuyerId = u.Id
                ORDER BY s.StartTimeUtc DESC")
            .ToListAsync();

        return Ok(rows);
    }

    [HttpGet("configs")]
    public async Task<IActionResult> GetAllConfigs()
    {
        await _dbContext.EnsureAdminPhase1TablesAsync();
        var configs = await _configService.GetAllConfigsAsync();
        return Ok(configs);
    }

    [HttpPut("configs/{configKey}")]
    public async Task<IActionResult> UpdateConfig(string configKey, [FromBody] UpdateSystemConfigRequest request)
    {
        try
        {
            await _dbContext.EnsureAdminPhase1TablesAsync();
            var updated = await _configService.UpdateConfigAsync(configKey, request.ConfigValue, request.Description);
            return Ok(new
            {
                updated.ConfigKey,
                updated.ConfigValue,
                updated.Description,
                updated.LastUpdatedUtc,
                Message = $"Đã cập nhật cấu hình '{updated.ConfigKey}' = '{updated.ConfigValue}'."
            });
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }

    [HttpGet("withdrawals/pending")]
    public async Task<IActionResult> GetPendingWithdrawalRequests()
    {
        await _dbContext.EnsureAdminPhase1TablesAsync();

        var payoutMode = _configuration["EscrowBank:Mode"] ?? "Sandbox";
        var rows = await _dbContext.Database
            .SqlQueryRaw<PendingWithdrawalDetailRowDto>(@"
                SELECT
                    w.Id,
                    w.WalletId,
                    ISNULL(ew.OwnerId, '00000000-0000-0000-0000-000000000000') AS OwnerId,
                    ISNULL(u.FullName, N'Thành viên AgroBid') AS OwnerFullName,
                    ISNULL(u.PhoneNumber, '') AS OwnerPhone,
                    w.Amount,
                    w.LinkedBankAccountId,
                    ISNULL(b.BankCode, 'VCB') AS BankCode,
                    ISNULL(b.BankName, N'Ngân hàng liên kết') AS BankName,
                    ISNULL(b.AccountNumber, '') AS AccountNumber,
                    ISNULL(b.AccountHolderName, '') AS AccountHolderName,
                    w.Status,
                    w.RequestedAtUtc,
                    w.DisbursementReference
                FROM dbo.WithdrawalRequests w
                LEFT JOIN dbo.EscrowWallets ew ON w.WalletId = ew.Id
                LEFT JOIN dbo.Users u ON ew.OwnerId = u.Id
                LEFT JOIN dbo.LinkedBankAccounts b ON w.LinkedBankAccountId = b.Id
                WHERE w.Status = 'PENDING'
                ORDER BY w.RequestedAtUtc DESC")
            .ToListAsync();

        var enriched = rows.Select(r =>
        {
            var transferInfo = $"CHI TRA RUT TIEN {r.Id.ToString("N")[..8].ToUpperInvariant()}";
            string? payoutQrUrl = null;
            if (!string.IsNullOrWhiteSpace(r.BankCode) && !string.IsNullOrWhiteSpace(r.AccountNumber))
            {
                payoutQrUrl =
                    $"https://img.vietqr.io/image/{Uri.EscapeDataString(r.BankCode)}-{Uri.EscapeDataString(r.AccountNumber)}-compact2.png" +
                    $"?amount={Math.Round(r.Amount)}&addInfo={Uri.EscapeDataString(transferInfo)}&accountName={Uri.EscapeDataString(r.AccountHolderName)}";
            }

            return new
            {
                r.Id,
                r.WalletId,
                r.OwnerId,
                r.OwnerFullName,
                r.OwnerPhone,
                r.Amount,
                r.LinkedBankAccountId,
                r.BankCode,
                r.BankName,
                r.AccountNumber,
                r.AccountHolderName,
                r.Status,
                r.RequestedAtUtc,
                r.DisbursementReference,
                PayoutTransferContent = transferInfo,
                PayoutVietQrUrl = payoutQrUrl,
                PayoutMode = payoutMode
            };
        });

        return Ok(enriched);
    }

    [HttpPost("withdrawals/{withdrawalId:guid}/approve")]
    public async Task<IActionResult> ApproveWithdrawal(
        Guid withdrawalId,
        [FromBody] ApproveWithdrawalRequest? request = null)
    {
        try
        {
            await _dbContext.EnsureAdminPhase1TablesAsync();

            var disbursementRef = request?.DisbursementReference?.Trim();
            if (string.IsNullOrWhiteSpace(disbursementRef) || disbursementRef.Length < 3)
                return BadRequest(new { Error = "Bắt buộc nhập Mã giao dịch ngân hàng / Mã UNC hợp lệ (tối thiểu 3 ký tự) khi phê duyệt lệnh rút tiền." });

            // Lấy thông tin ngân hàng thụ hưởng để đối chiếu & ghi sao kê
            var detail = await _dbContext.Database
                .SqlQueryRaw<PendingWithdrawalDetailRowDto>(@"
                    SELECT TOP 1
                        w.Id,
                        w.WalletId,
                        ISNULL(ew.OwnerId, '00000000-0000-0000-0000-000000000000') AS OwnerId,
                        ISNULL(u.FullName, N'Thành viên AgroBid') AS OwnerFullName,
                        ISNULL(u.PhoneNumber, '') AS OwnerPhone,
                        w.Amount,
                        w.LinkedBankAccountId,
                        ISNULL(b.BankCode, 'VCB') AS BankCode,
                        ISNULL(b.BankName, N'Ngân hàng liên kết') AS BankName,
                        ISNULL(b.AccountNumber, '') AS AccountNumber,
                        ISNULL(b.AccountHolderName, '') AS AccountHolderName,
                        w.Status,
                        w.RequestedAtUtc,
                        w.DisbursementReference
                    FROM dbo.WithdrawalRequests w
                    LEFT JOIN dbo.EscrowWallets ew ON w.WalletId = ew.Id
                    LEFT JOIN dbo.Users u ON ew.OwnerId = u.Id
                    LEFT JOIN dbo.LinkedBankAccounts b ON w.LinkedBankAccountId = b.Id
                    WHERE w.Id = {0}",
                    withdrawalId)
                .FirstOrDefaultAsync();

            if (detail is null)
                return NotFound(new { Error = "Không tìm thấy lệnh rút tiền." });

            var adminName = $"{User.GetFullName()} (Admin)";

            // Chống duyệt trùng (Idempotency) trong AdminWithdrawalApprovalAppService (khóa lock:withdrawal:{id} + kiểm tra PENDING)
            var approval = await _withdrawalApprovalService.ApproveWithdrawalAsync(
                withdrawalId,
                adminName,
                disbursementRef,
                detail.BankCode,
                detail.BankName,
                detail.AccountNumber,
                detail.AccountHolderName);

            // Lưu cột DisbursementReference vào SQL Server (chỉ ghi khi đang chưa có reference để chống ghi đè)
            await _dbContext.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.WithdrawalRequests
                SET DisbursementReference = {1}
                WHERE Id = {0} AND Status = 'APPROVED' AND DisbursementReference IS NULL;",
                withdrawalId, approval.DisbursementReference);

            // Ghi đồng bộ sao kê vào bảng WalletTransactions nếu bảng tồn tại
            if (detail.OwnerId != Guid.Empty)
            {
                await _dbContext.Database.ExecuteSqlRawAsync(@"
                    IF OBJECT_ID('dbo.WalletTransactions', 'U') IS NOT NULL
                    BEGIN
                        INSERT INTO dbo.WalletTransactions
                            (Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc)
                        VALUES
                            (NEWID(), {0}, {1}, 'WITHDRAW_BANK', {2}, {3}, {4}, {5}, {6}, 'Completed', SYSUTCDATETIME());
                    END",
                    detail.OwnerId,
                    approval.DisbursementReference,
                    approval.Amount,
                    detail.BankName,
                    detail.AccountNumber,
                    detail.AccountHolderName,
                    $"[{approval.ProviderMode}] Admin duyệt chi trả (UNC: {approval.DisbursementReference})");
            }

            return Ok(new
            {
                WithdrawalId = withdrawalId,
                Status = approval.Status,
                DisbursementReference = approval.DisbursementReference,
                ProviderMode = approval.ProviderMode,
                Message = approval.Message
            });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { Error = ex.Message });
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }

    [HttpPost("withdrawals/{withdrawalId:guid}/reject")]
    public async Task<IActionResult> RejectWithdrawal(Guid withdrawalId, [FromBody] RejectWithdrawalRequest? request = null)
    {
        try
        {
            await _dbContext.EnsureAdminPhase1TablesAsync();
            var adminName = $"{User.GetFullName()} (Admin)";
            var reason = string.IsNullOrWhiteSpace(request?.Reason)
                ? "Quản trị viên từ chối yêu cầu rút tiền và hoàn trả số dư khả dụng."
                : request.Reason.Trim();
            var message = await _withdrawalApprovalService.RejectWithdrawalAsync(withdrawalId, adminName, reason);
            return Ok(new { WithdrawalId = withdrawalId, Status = WithdrawalRequest.StatusRejected, Message = message });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { Error = ex.Message });
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }

    [HttpPost("sessions/{sessionId:guid}/force-cancel")]
    public async Task<IActionResult> ForceCancelSession(Guid sessionId, [FromBody] ForceCancelAuctionRequest? request = null)
    {
        try
        {
            await _dbContext.EnsureAdminPhase1TablesAsync();

            var adminName = $"{User.GetFullName()} (Admin)";
            var reason = string.IsNullOrWhiteSpace(request?.Reason)
                ? "Phiên đấu giá đã bị quản trị viên đóng khẩn cấp."
                : request.Reason.Trim();

            await _emergencyService.ForceCancelAuctionAsync(sessionId, adminName, reason);

            return Ok(new { SessionId = sessionId, Reason = reason, AdminName = adminName, Message = "Đã đóng khẩn cấp phiên đấu giá và hoàn cọc cho người dẫn đầu." });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { Error = ex.Message });
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }

    [HttpGet("outbox")]
    public async Task<IActionResult> GetRecentOutboxMessages()
    {
        await _dbContext.EnsureAdminPhase1TablesAsync();
        var items = await _dbContext.OutboxMessages
            .AsNoTracking()
            .OrderByDescending(x => x.OccurredOnUtc)
            .Take(25)
            .ToListAsync();
        return Ok(items);
    }

    [HttpGet("system-status")]
    public async Task<IActionResult> GetSystemStatus()
    {
        await _dbContext.EnsureAdminPhase1TablesAsync();
        bool aiHealthy = false;
        string aiEngineInfo = "Offline";
        try
        {
            var client = _httpClientFactory.CreateClient("AiPythonService");
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            var resp = await client.GetAsync("/health", cts.Token);
            if (resp.IsSuccessStatusCode)
            {
                aiHealthy = true;
                aiEngineInfo = await resp.Content.ReadAsStringAsync(cts.Token);
            }
        }
        catch { }

        var pendingOutbox = await _dbContext.OutboxMessages.CountAsync(x => x.ProcessedOnUtc == null);
        var processedOutbox = await _dbContext.OutboxMessages.CountAsync(x => x.ProcessedOnUtc != null);

        return Ok(new
        {
            Database = "SQL Server (AgroBidDb)",
            DistributedLock = _lockManager.ActiveMode,
            RedisConnected = _lockManager.IsRedisActive,
            RabbitMqConnected = _outboxWorker.IsRabbitMqConnected,
            OutboxMode = _outboxWorker.IsRabbitMqConnected ? "RabbitMQ Exchange" : "Outbox nội bộ",
            OutboxPending = pendingOutbox,
            OutboxProcessed = processedOutbox,
            AiServiceHealthy = aiHealthy,
            AiServiceHealthRaw = aiEngineInfo,
            CheckedAtUtc = DateTime.UtcNow
        });
    }
}
