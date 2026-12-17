using System.Security.Cryptography;
using System.Text;
using AgroBid.Application.Interfaces;
using AgroBid.Application.Services;
using AgroBid.Infrastructure.Persistence;
using AgroBid.Infrastructure.Services;
using AgroBid.Presentation.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Controllers;

public record LinkedBankAccountDto(
    Guid Id,
    Guid UserId,
    string BankCode,
    string BankName,
    string AccountNumber,
    string AccountHolderName,
    bool IsDefault,
    DateTime CreatedAtUtc);

public record AddBankAccountRequest(
    string BankCode,
    string BankName,
    string AccountNumber,
    string AccountHolderName,
    bool IsDefault = true);

public record CreateDepositQrRequest(
    decimal Amount,
    Guid? SourceBankAccountId = null);

public record WithdrawToBankRequest(
    decimal Amount,
    Guid LinkedBankAccountId,
    string? Note = null);

public record WalletTransactionDto(
    Guid Id,
    Guid UserId,
    string TransactionCode,
    string TxType,
    decimal Amount,
    string BankName,
    string AccountNumber,
    string AccountHolderName,
    string TransferContent,
    string Status,
    DateTime CreatedAtUtc);

public record SePayWebhookPayload(
    string? Gateway,
    string? TransactionDate,
    string? AccountNumber,
    string? Content,
    string? TransferType,
    decimal TransferAmount,
    string? ReferenceCode);

public record GatewayDepositRequest(decimal Amount, string? ReturnUrl = null);

public record MoMoIpnPayload(string OrderId, long Amount, int ResultCode, string Signature);

[ApiController]
[Route("api/v1/wallet-payment")]
[Authorize]
public class WalletPaymentController : ControllerBase
{
    private bool IsAuthorizedWalletOwner(Guid targetUserId)
    {
        var currentUserId = User.GetUserId();
        return currentUserId != Guid.Empty && currentUserId == targetUserId;
    }
    private readonly AgroBidDbContext _dbContext;
    private readonly IHubContext<BiddingHub> _hubContext;
    private readonly WalletPaymentAppService _walletPaymentService;
    private readonly PaymentGatewayService _paymentGatewayService;
    private readonly IDistributedLockManager _lockManager;
    private readonly IConfiguration _configuration;

    public WalletPaymentController(
        AgroBidDbContext dbContext,
        IHubContext<BiddingHub> hubContext,
        WalletPaymentAppService walletPaymentService,
        PaymentGatewayService paymentGatewayService,
        IDistributedLockManager lockManager,
        IConfiguration configuration)
    {
        _dbContext = dbContext;
        _hubContext = hubContext;
        _walletPaymentService = walletPaymentService;
        _paymentGatewayService = paymentGatewayService;
        _lockManager = lockManager;
        _configuration = configuration;
    }

    private (string BankCode, string BankBin, string BankName, string AccountNo, string AccountName, string Mode) GetEscrowBankConfig() =>
        (
            _configuration["EscrowBank:BankCode"] ?? "VCB",
            _configuration["EscrowBank:BankBin"] ?? "970436",
            _configuration["EscrowBank:BankName"] ?? "Vietcombank — Tài khoản Chuyên thu Ký quỹ AgroBid",
            _configuration["EscrowBank:AccountNo"] ?? "102688886666",
            _configuration["EscrowBank:AccountName"] ?? "CONG TY CP SAN NONG SAN AGROBID",
            _configuration["EscrowBank:Mode"] ?? "Sandbox"
        );

    /// <summary>
    /// Tự động khởi tạo bảng Liên kết Ngân hàng Cá nhân & Lịch sử Giao dịch Ví trong SQL Server
    /// </summary>
    private async Task EnsureBankingTablesExistAsync(Guid? userId = null)
    {
        await _dbContext.Database.ExecuteSqlRawAsync(@"
            IF COL_LENGTH('dbo.EscrowWallets', 'UpdatedAtUtc') IS NULL
                ALTER TABLE dbo.EscrowWallets ADD UpdatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();

            IF OBJECT_ID('dbo.LinkedBankAccounts', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.LinkedBankAccounts (
                    Id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
                    UserId UNIQUEIDENTIFIER NOT NULL,
                    BankCode NVARCHAR(30) NOT NULL,
                    BankName NVARCHAR(150) NOT NULL,
                    AccountNumber NVARCHAR(50) NOT NULL,
                    AccountHolderName NVARCHAR(150) NOT NULL,
                    IsDefault BIT NOT NULL DEFAULT 1,
                    CreatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
                );
            END

            IF OBJECT_ID('dbo.WalletTransactions', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.WalletTransactions (
                    Id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
                    UserId UNIQUEIDENTIFIER NOT NULL,
                    TransactionCode NVARCHAR(50) NOT NULL,
                    TxType NVARCHAR(30) NOT NULL, -- 'DEPOSIT_VIETQR' | 'WITHDRAW_BANK'
                    Amount DECIMAL(18,2) NOT NULL,
                    BankName NVARCHAR(150) NOT NULL,
                    AccountNumber NVARCHAR(50) NOT NULL,
                    AccountHolderName NVARCHAR(150) NOT NULL,
                    TransferContent NVARCHAR(250) NOT NULL,
                    Status NVARCHAR(30) NOT NULL, -- 'Pending' | 'Completed' | 'Rejected'
                    ExternalReferenceCode NVARCHAR(100) NULL,
                    CreatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
                );
            END
            ELSE IF COL_LENGTH('dbo.WalletTransactions', 'ExternalReferenceCode') IS NULL
            BEGIN
                ALTER TABLE dbo.WalletTransactions ADD ExternalReferenceCode NVARCHAR(100) NULL;
            END
        ");

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_WalletTransactions_TransactionCode' AND object_id = OBJECT_ID('dbo.WalletTransactions'))
                CREATE UNIQUE INDEX UX_WalletTransactions_TransactionCode ON dbo.WalletTransactions (TransactionCode);

            IF COL_LENGTH('dbo.WalletTransactions', 'ExternalReferenceCode') IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_WalletTransactions_ExternalRef' AND object_id = OBJECT_ID('dbo.WalletTransactions'))
                CREATE UNIQUE INDEX UX_WalletTransactions_ExternalRef ON dbo.WalletTransactions (ExternalReferenceCode) WHERE ExternalReferenceCode IS NOT NULL;
        ");

        if (userId.HasValue && userId.Value != Guid.Empty)
        {
            await _dbContext.Database.ExecuteSqlRawAsync(@"
                IF NOT EXISTS (SELECT 1 FROM dbo.EscrowWallets WHERE OwnerId = {0})
                BEGIN
                    INSERT INTO dbo.EscrowWallets (Id, OwnerId, AvailableBalance, LockedBalance, UpdatedAtUtc)
                    VALUES (NEWID(), {0}, 0, 0, SYSUTCDATETIME());
                END",
                userId.Value);
        }

        await _dbContext.EnsureAdminPhase1TablesAsync();
    }

    /// <summary>
    /// Lấy toàn bộ thông tin Ví Escrow, Danh sách Tài khoản Ngân hàng đã liên kết & Lịch sử Giao dịch
    /// </summary>
    [HttpGet("{userId:guid}/overview")]
    [Authorize(Roles = "Buyer,Farmer")]
    public async Task<IActionResult> GetWalletBankingOverview(Guid userId)
    {
        if (!IsAuthorizedWalletOwner(userId))
            return Forbid();

        await EnsureBankingTablesExistAsync(userId);

        var wallet = await _dbContext.Database
            .SqlQueryRaw<WalletRowDto>(
                "SELECT Id, OwnerId, AvailableBalance, LockedBalance FROM dbo.EscrowWallets WHERE OwnerId = {0}",
                userId)
            .FirstOrDefaultAsync();

        var bankAccounts = await _dbContext.Database
            .SqlQueryRaw<LinkedBankAccountDto>(
                @"SELECT Id, UserId, BankCode, BankName, AccountNumber, AccountHolderName, IsDefault, CreatedAtUtc
                  FROM dbo.LinkedBankAccounts
                  WHERE UserId = {0}
                  ORDER BY IsDefault DESC, CreatedAtUtc DESC",
                userId)
            .ToListAsync();

        var transactions = await _dbContext.Database
            .SqlQueryRaw<WalletTransactionDto>(
                @"SELECT TOP 30 Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc
                  FROM dbo.WalletTransactions
                  WHERE UserId = {0}
                  ORDER BY CreatedAtUtc DESC",
                userId)
            .ToListAsync();

        var escrowBank = GetEscrowBankConfig();
        return Ok(new
        {
            OwnerId = userId,
            AvailableBalance = wallet?.AvailableBalance ?? 0m,
            LockedBalance = wallet?.LockedBalance ?? 0m,
            EscrowReceivingBank = new
            {
                BankId = escrowBank.BankCode,
                BankBin = escrowBank.BankBin,
                BankName = escrowBank.BankName,
                AccountNo = escrowBank.AccountNo,
                AccountName = escrowBank.AccountName,
                Mode = escrowBank.Mode
            },
            LinkedBankAccounts = bankAccounts,
            Transactions = transactions
        });
    }

    /// <summary>
    /// Liên kết Tài khoản Ngân hàng Cá nhân mới cho Nhà vườn / Thương lái
    /// </summary>
    [HttpPost("{userId:guid}/bank-accounts")]
    [Authorize(Roles = "Buyer,Farmer")]
    public async Task<IActionResult> AddLinkedBankAccount(Guid userId, [FromBody] AddBankAccountRequest req)
    {
        if (!IsAuthorizedWalletOwner(userId))
            return Forbid();

        await EnsureBankingTablesExistAsync(userId);

        if (string.IsNullOrWhiteSpace(req.AccountNumber) || string.IsNullOrWhiteSpace(req.AccountHolderName))
            return BadRequest(new { Error = "Vui lòng nhập đầy đủ Số tài khoản và Tên chủ tài khoản." });

        var newId = Guid.NewGuid();
        var cleanHolder = req.AccountHolderName.Trim().ToUpperInvariant();
        var cleanAccNo = req.AccountNumber.Trim();

        if (req.IsDefault)
        {
            await _dbContext.Database.ExecuteSqlRawAsync(
                "UPDATE dbo.LinkedBankAccounts SET IsDefault = 0 WHERE UserId = {0}",
                userId);
        }

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            INSERT INTO dbo.LinkedBankAccounts (Id, UserId, BankCode, BankName, AccountNumber, AccountHolderName, IsDefault, CreatedAtUtc)
            VALUES ({0}, {1}, {2}, {3}, {4}, {5}, {6}, SYSUTCDATETIME())",
            newId, userId, req.BankCode.Trim(), req.BankName.Trim(), cleanAccNo, cleanHolder, req.IsDefault);

        return Ok(new
        {
            Id = newId,
            Message = $"Đã liên kết thành công tài khoản {req.BankName} ({cleanAccNo} - {cleanHolder})!"
        });
    }

    /// <summary>
    /// Gỡ bỏ Tài khoản Ngân hàng Cá nhân đã liên kết
    /// </summary>
    [HttpDelete("{userId:guid}/bank-accounts/{accountId:guid}")]
    [Authorize(Roles = "Buyer,Farmer")]
    public async Task<IActionResult> DeleteLinkedBankAccount(Guid userId, Guid accountId)
    {
        if (!IsAuthorizedWalletOwner(userId))
            return Forbid();

        await EnsureBankingTablesExistAsync(userId);
        await _dbContext.Database.ExecuteSqlRawAsync(
            "DELETE FROM dbo.LinkedBankAccounts WHERE Id = {0} AND UserId = {1}",
            accountId, userId);

        return Ok(new { Message = "Đã gỡ liên kết tài khoản ngân hàng." });
    }

    /// <summary>
    /// TẠO MÃ VIETQR NAPAS 247 ĐỘNG ĐỂ NẠP TIỀN THẬT TỪ APP NGÂN HÀNG
    /// </summary>
    [HttpPost("{userId:guid}/deposit/create-qr")]
    [Authorize(Roles = "Buyer,Farmer")]
    public async Task<IActionResult> CreateVietQrDepositOrder(Guid userId, [FromBody] CreateDepositQrRequest req)
    {
        if (!IsAuthorizedWalletOwner(userId))
            return Forbid();

        await EnsureBankingTablesExistAsync(userId);

        if (req.Amount < 10000m)
            return BadRequest(new { Error = "Số tiền nạp tối thiểu qua VietQR là 10.000 VNĐ." });

        var txId = Guid.NewGuid();
        var txCode = "AGRO" + Random.Shared.Next(100000, 999999);
        var transferContent = $"{txCode} NAP VI ESCROW";

        string sourceBankName = "Quét mã VietQR 24/7";
        string sourceAccNo = "App Ngân hàng";
        string sourceHolder = "Khách hàng AgroBid";

        if (req.SourceBankAccountId.HasValue && req.SourceBankAccountId.Value != Guid.Empty)
        {
            var srcAcc = await _dbContext.Database
                .SqlQueryRaw<LinkedBankAccountDto>(
                    "SELECT Id, UserId, BankCode, BankName, AccountNumber, AccountHolderName, IsDefault, CreatedAtUtc FROM dbo.LinkedBankAccounts WHERE Id = {0}",
                    req.SourceBankAccountId.Value)
                .FirstOrDefaultAsync();

            if (srcAcc is not null)
            {
                sourceBankName = srcAcc.BankName;
                sourceAccNo = srcAcc.AccountNumber;
                sourceHolder = srcAcc.AccountHolderName;
            }
        }

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            INSERT INTO dbo.WalletTransactions
                (Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc)
            VALUES
                ({0}, {1}, {2}, 'DEPOSIT_VIETQR', {3}, {4}, {5}, {6}, {7}, 'Pending', SYSUTCDATETIME())",
            txId, userId, txCode, req.Amount, sourceBankName, sourceAccNo, sourceHolder, transferContent);

        // Sinh URL ảnh VietQR EMVCo theo cấu hình EscrowBank trong appsettings.json
        var escrowBank = GetEscrowBankConfig();
        var encodedInfo = Uri.EscapeDataString(transferContent);
        var encodedName = Uri.EscapeDataString(escrowBank.AccountName);
        var vietQrImageUrl = $"https://img.vietqr.io/image/{escrowBank.BankCode}-{escrowBank.AccountNo}-compact2.png?amount={Math.Round(req.Amount)}&addInfo={encodedInfo}&accountName={encodedName}";

        return Ok(new
        {
            TransactionId = txId,
            TransactionCode = txCode,
            Amount = req.Amount,
            TransferContent = transferContent,
            ReceivingBankCode = escrowBank.BankCode,
            ReceivingBankName = escrowBank.BankName,
            ReceivingAccountNo = escrowBank.AccountNo,
            ReceivingAccountName = escrowBank.AccountName,
            Mode = escrowBank.Mode,
            VietQrImageUrl = vietQrImageUrl,
            Status = "Pending"
        });
    }

    /// <summary>
    /// XÁC NHẬN ĐỐI SOÁT LỆNH NẠP TIỀN VIETQR & CỘNG SỐ DƯ KHẢ DỤNG TỨC THÌ
    /// </summary>
    [HttpPost("deposit/{txId:guid}/confirm")]
    [Authorize(Roles = "Buyer,Farmer,Admin")]
    public async Task<IActionResult> ConfirmVietQrDeposit(Guid txId)
    {
        await EnsureBankingTablesExistAsync();

        var tx = await _dbContext.Database
            .SqlQueryRaw<WalletTransactionDto>(
                @"SELECT Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc
                  FROM dbo.WalletTransactions WHERE Id = {0}",
                txId)
            .FirstOrDefaultAsync();

        if (tx is null)
            return NotFound(new { Error = "Không tìm thấy giao dịch nạp tiền." });

        // Chống IDOR: chỉ chủ giao dịch hoặc Admin mới được xác nhận thủ công
        if (!User.IsInRole("Admin") && User.GetUserId() != tx.UserId)
            return Forbid();

        // M6-03b: Chặn tự xác nhận nạp tiền ngoài chế độ Sandbox (chỉ Admin hoặc Webhook ngân hàng xác thực được phép ở Live)
        var isSandboxMode = string.Equals(GetEscrowBankConfig().Mode, "Sandbox", StringComparison.OrdinalIgnoreCase);
        if (!isSandboxMode && !User.IsInRole("Admin"))
        {
            return StatusCode(403, new
            {
                Error = "Tính năng tự xác nhận nạp tiền chỉ khả dụng ở môi trường Sandbox. Ở chế độ thực tế, hệ thống chỉ cộng tiền qua webhook ngân hàng đã xác thực."
            });
        }

        return await FinalizeDepositTransactionAsync(tx);
    }

    private async Task<IActionResult> FinalizeDepositTransactionAsync(WalletTransactionDto tx, string? externalReferenceCode = null)
    {
        if (tx.Status == "Completed")
            return Ok(new { TransactionCode = tx.TransactionCode, AlreadyProcessed = true, Message = "Giao dịch này đã được đối soát và cộng tiền trước đó." });

        // FIN-02: Khóa đồng thời + Transaction + UPDATE nguyên tử WHERE Status = 'Pending' chống webhook/confirm trùng cộng tiền 2 lần
        await using var depositLock = await _lockManager.TryAcquireLockAsync($"lock:deposit:{tx.Id}", 3000)
            ?? throw new InvalidOperationException("Giao dịch nạp tiền này đang được đối soát đồng thời. Vui lòng thử lại sau giây lát.");

        await EnsureBankingTablesExistAsync(tx.UserId);

        var normalizedRef = string.IsNullOrWhiteSpace(externalReferenceCode) ? null : externalReferenceCode.Trim();

        await using var dbTx = await _dbContext.Database.BeginTransactionAsync();

        if (normalizedRef is not null)
        {
            var dupCount = await _dbContext.Database
                .SqlQueryRaw<int>(
                    "SELECT COUNT(*) AS Value FROM dbo.WalletTransactions WHERE ExternalReferenceCode = {0}",
                    normalizedRef)
                .FirstOrDefaultAsync();
            if (dupCount > 0)
            {
                await dbTx.RollbackAsync();
                return Ok(new
                {
                    TransactionCode = tx.TransactionCode,
                    AlreadyProcessed = true,
                    Message = $"Mã tham chiếu giao dịch ({normalizedRef}) đã được xử lý trước đó."
                });
            }
        }

        var affected = normalizedRef is null
            ? await _dbContext.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.WalletTransactions
                SET Status = 'Completed'
                WHERE Id = {0}
                  AND Status = 'Pending';",
                tx.Id)
            : await _dbContext.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.WalletTransactions
                SET Status = 'Completed',
                    ExternalReferenceCode = COALESCE(ExternalReferenceCode, {1})
                WHERE Id = {0}
                  AND Status = 'Pending';",
                tx.Id, normalizedRef);

        if (affected != 1)
        {
            await dbTx.RollbackAsync();
            var currentWallet = await _dbContext.Database
                .SqlQueryRaw<WalletRowDto>(
                    "SELECT Id, OwnerId, AvailableBalance, LockedBalance FROM dbo.EscrowWallets WHERE OwnerId = {0}",
                    tx.UserId)
                .FirstOrDefaultAsync();

            return Ok(new
            {
                TransactionCode = tx.TransactionCode,
                AlreadyProcessed = true,
                AvailableBalance = currentWallet?.AvailableBalance ?? 0m,
                LockedBalance = currentWallet?.LockedBalance ?? 0m,
                Message = "Giao dịch này đã được đối soát và cộng tiền trước đó (chống cộng trùng nguyên tử)."
            });
        }

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            UPDATE dbo.EscrowWallets
            SET AvailableBalance = AvailableBalance + {0},
                UpdatedAtUtc = SYSUTCDATETIME()
            WHERE OwnerId = {1};",
            tx.Amount, tx.UserId);

        await dbTx.CommitAsync();

        var updatedWallet = await _dbContext.Database
            .SqlQueryRaw<WalletRowDto>(
                "SELECT Id, OwnerId, AvailableBalance, LockedBalance FROM dbo.EscrowWallets WHERE OwnerId = {0}",
                tx.UserId)
            .FirstAsync();

        await _hubContext.Clients.All.SendAsync("WalletUpdatedEvent", new
        {
            UserId = tx.UserId,
            TransactionCode = tx.TransactionCode,
            Amount = tx.Amount,
            AvailableBalance = updatedWallet.AvailableBalance,
            LockedBalance = updatedWallet.LockedBalance
        });

        return Ok(new
        {
            TransactionCode = tx.TransactionCode,
            AddedAmount = tx.Amount,
            AvailableBalance = updatedWallet.AvailableBalance,
            LockedBalance = updatedWallet.LockedBalance,
            AlreadyProcessed = false,
            Message = $"Đối soát giao dịch ({tx.TransactionCode}) thành công! Đã cộng +{tx.Amount:N0} VNĐ vào Ví Escrow."
        });
    }

    /// <summary>
    /// WEBHOOK TỰ ĐỘNG NHẬN BIẾN ĐỘNG SỐ DƯ NGÂN HÀNG THẬT (TƯƠNG THÍCH SEPAY / CASSO / PAYOS)
    /// Khi người dùng chuyển khoản thật có nội dung chứa mã AGROxxxxxx, Webhook tự động khớp lệnh và cộng tiền
    /// </summary>
    [HttpPost("webhook/sepay")]
    [AllowAnonymous]
    public async Task<IActionResult> ReceiveRealBankWebhook([FromBody] SePayWebhookPayload payload)
    {
        // M6-04: Fail-closed nếu chưa cấu hình khóa SePay Apikey; xác thực constant-time
        var expectedApiKey = Environment.GetEnvironmentVariable("AGROBID_SEPAY_API_KEY")
            ?? _configuration["SePay:ApiKey"]
            ?? _configuration["EscrowBank:SePayApiKey"];
        if (string.IsNullOrWhiteSpace(expectedApiKey))
        {
            return StatusCode(503, new
            {
                Error = "Webhook SePay chưa được cấu hình khóa xác thực (SePay:ApiKey)."
            });
        }

        var authHeader = Request.Headers.Authorization.ToString().Trim();
        var providedKey = string.Empty;
        if (authHeader.StartsWith("Apikey ", StringComparison.OrdinalIgnoreCase))
            providedKey = authHeader["Apikey ".Length..].Trim();
        else if (authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            providedKey = authHeader["Bearer ".Length..].Trim();

        var expectedBytes = Encoding.UTF8.GetBytes(expectedApiKey.Trim());
        var providedBytes = Encoding.UTF8.GetBytes(providedKey);
        if (providedBytes.Length != expectedBytes.Length ||
            !CryptographicOperations.FixedTimeEquals(providedBytes, expectedBytes))
        {
            return Unauthorized(new { Error = "Thiếu hoặc sai khóa xác thực Apikey của SePay." });
        }

        await EnsureBankingTablesExistAsync();

        var content = (payload.Content ?? "").ToUpperInvariant();
        if (!string.Equals(payload.TransferType?.Trim(), "in", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { Success = false, Error = "Chỉ xử lý biến động tiền vào (transferType = 'in')." });

        if (payload.TransferAmount <= 0 || string.IsNullOrWhiteSpace(content))
            return BadRequest(new { Success = false, Error = "Dữ liệu webhook không hợp lệ." });

        if (!string.IsNullOrWhiteSpace(payload.ReferenceCode))
        {
            var existingRef = await _dbContext.Database
                .SqlQueryRaw<int>(
                    "SELECT COUNT(*) AS Value FROM dbo.WalletTransactions WHERE ExternalReferenceCode = {0}",
                    payload.ReferenceCode.Trim())
                .FirstOrDefaultAsync();
            if (existingRef > 0)
                return Ok(new { Success = true, AlreadyProcessed = true, ReferenceCode = payload.ReferenceCode.Trim() });
        }

        var pendingTxs = await _dbContext.Database
            .SqlQueryRaw<WalletTransactionDto>(
                @"SELECT Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc
                  FROM dbo.WalletTransactions
                  WHERE Status = 'Pending' AND TxType = 'DEPOSIT_VIETQR'")
            .ToListAsync();

        var matched = pendingTxs.FirstOrDefault(t => content.Contains(t.TransactionCode.ToUpperInvariant()));
        if (matched is null)
            return Ok(new { Success = false, Reason = "No matching TransactionCode found" });

        if (payload.TransferAmount < matched.Amount)
        {
            return BadRequest(new
            {
                Success = false,
                Error = $"Số tiền chuyển khoản ({payload.TransferAmount:N0} VNĐ) nhỏ hơn số tiền lệnh nạp ({matched.Amount:N0} VNĐ)."
            });
        }

        await FinalizeDepositTransactionAsync(matched, payload.ReferenceCode);
        return Ok(new { Success = true, MatchedTransactionCode = matched.TransactionCode });
    }

    /// <summary>
    /// TẠO GIAO DỊCH NẠP VÍ ESCROW QUA CỔNG THANH TOÁN VNPAY SANDBOX (KÝ HMAC-SHA512)
    /// </summary>
    [HttpPost("{userId:guid}/deposit/vnpay")]
    [Authorize(Roles = "Buyer,Farmer")]
    public async Task<IActionResult> CreateVnPayDeposit(Guid userId, [FromBody] GatewayDepositRequest req)
    {
        if (!IsAuthorizedWalletOwner(userId))
            return Forbid();

        await EnsureBankingTablesExistAsync(userId);

        if (req.Amount < 10000m)
            return BadRequest(new { Error = "Số tiền nạp tối thiểu qua VNPay là 10.000 VNĐ." });

        var txId = Guid.NewGuid();
        var txCode = "VNP" + Random.Shared.Next(100000, 999999);
        var orderInfo = $"Nap vi Escrow AgroBid {txCode}";
        var returnUrl = string.IsNullOrWhiteSpace(req.ReturnUrl)
            ? $"{Request.Scheme}://{Request.Host}/api/v1/wallet-payment/vnpay-return"
            : req.ReturnUrl.Trim();
        var clientIp = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1";

        var gatewayOrder = _paymentGatewayService.CreateVnPayPaymentUrl(txCode, req.Amount, orderInfo, clientIp, returnUrl);

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            INSERT INTO dbo.WalletTransactions
                (Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc)
            VALUES
                ({0}, {1}, {2}, 'DEPOSIT_VNPAY', {3}, N'Cổng VNPay Sandbox (HMAC-SHA512)', 'VNPAY-QR/ATM', N'Escrow AgroBid AI', {4}, 'Pending', SYSUTCDATETIME())",
            txId, userId, txCode, req.Amount, orderInfo);

        return Ok(new
        {
            TransactionId = txId,
            TransactionCode = txCode,
            Provider = "VNPay",
            Amount = req.Amount,
            PaymentUrl = gatewayOrder.PaymentUrl,
            SecureHashPreview = gatewayOrder.Signature[..Math.Min(24, gatewayOrder.Signature.Length)] + "...",
            IsSandboxMode = gatewayOrder.IsSandboxMode,
            Status = "Pending"
        });
    }

    /// <summary>
    /// CALLBACK / IPN XÁC NHẬN THANH TOÁN VNPAY (Hỗ trợ cả chữ ký HMAC-SHA512 thật & Sandbox confirm)
    /// </summary>
    [HttpGet("vnpay-return")]
    [AllowAnonymous]
    public async Task<IActionResult> HandleVnPayReturn()
    {
        await EnsureBankingTablesExistAsync();

        var queryDict = Request.Query.ToDictionary(k => k.Key, v => v.Value.ToString());
        if (!queryDict.TryGetValue("vnp_TxnRef", out var txCode) || string.IsNullOrWhiteSpace(txCode))
            return BadRequest(new { Error = "Thiếu mã tham chiếu giao dịch vnp_TxnRef." });

        var responseCode = queryDict.GetValueOrDefault("vnp_ResponseCode", "");
        var providedHash = queryDict.GetValueOrDefault("vnp_SecureHash", "");

        // M6-05: Luôn bắt buộc chữ ký HMAC-SHA512 hợp lệ (không bỏ qua khi thiếu hash hoặc truyền ?sandbox=true)
        if (string.IsNullOrWhiteSpace(providedHash) ||
            !_paymentGatewayService.VerifyVnPaySignature(queryDict, providedHash))
        {
            return BadRequest(new { Error = "Thiếu hoặc sai chữ ký HMAC-SHA512 VNPay." });
        }

        if (responseCode != "00")
            return BadRequest(new { Error = $"Giao dịch VNPay không thành công (Mã lỗi: {responseCode})." });

        var tx = await _dbContext.Database
            .SqlQueryRaw<WalletTransactionDto>(
                @"SELECT Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc
                  FROM dbo.WalletTransactions WHERE TransactionCode = {0}",
                txCode)
            .FirstOrDefaultAsync();

        if (tx is null)
            return NotFound(new { Error = "Không tìm thấy giao dịch VNPay tương ứng." });

        if (queryDict.TryGetValue("vnp_Amount", out var rawVnpAmount) &&
            long.TryParse(rawVnpAmount, out var vnpAmountScaled) &&
            vnpAmountScaled < (long)Math.Round(tx.Amount * 100m, MidpointRounding.AwayFromZero))
        {
            return BadRequest(new { Error = "Số tiền xác nhận từ VNPay không khớp với lệnh nạp." });
        }

        return await FinalizeDepositTransactionAsync(tx);
    }

    /// <summary>
    /// TẠO GIAO DỊCH NẠP VÍ ESCROW QUA CỔNG MOMO SANDBOX (KÝ HMAC-SHA256)
    /// </summary>
    [HttpPost("{userId:guid}/deposit/momo")]
    [Authorize(Roles = "Buyer,Farmer")]
    public async Task<IActionResult> CreateMoMoDeposit(Guid userId, [FromBody] GatewayDepositRequest req)
    {
        if (!IsAuthorizedWalletOwner(userId))
            return Forbid();

        await EnsureBankingTablesExistAsync(userId);

        if (req.Amount < 10000m)
            return BadRequest(new { Error = "Số tiền nạp tối thiểu qua MoMo là 10.000 VNĐ." });

        var txId = Guid.NewGuid();
        var txCode = "MOMO" + Random.Shared.Next(100000, 999999);
        var orderInfo = $"Nap vi Escrow AgroBid {txCode}";
        var redirectUrl = string.IsNullOrWhiteSpace(req.ReturnUrl)
            ? $"{Request.Scheme}://{Request.Host}/wallet"
            : req.ReturnUrl.Trim();
        var ipnUrl = $"{Request.Scheme}://{Request.Host}/api/v1/wallet-payment/momo-ipn";

        var gatewayOrder = _paymentGatewayService.CreateMoMoPaymentOrder(txCode, req.Amount, orderInfo, redirectUrl, ipnUrl);

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            INSERT INTO dbo.WalletTransactions
                (Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc)
            VALUES
                ({0}, {1}, {2}, 'DEPOSIT_MOMO', {3}, N'Ví điện tử MoMo Sandbox (HMAC-SHA256)', 'MOMO-WALLET', N'Escrow AgroBid AI', {4}, 'Pending', SYSUTCDATETIME())",
            txId, userId, txCode, req.Amount, orderInfo);

        return Ok(new
        {
            TransactionId = txId,
            TransactionCode = txCode,
            Provider = "MoMo",
            Amount = req.Amount,
            PaymentUrl = gatewayOrder.PaymentUrl,
            SignaturePreview = gatewayOrder.Signature[..Math.Min(24, gatewayOrder.Signature.Length)] + "...",
            IsSandboxMode = gatewayOrder.IsSandboxMode,
            Status = "Pending"
        });
    }

    /// <summary>
    /// IPN WEBHOOK XÁC NHẬN THANH TOÁN MOMO & CỘNG VÍ ESCROW TỰ ĐỘNG
    /// </summary>
    [HttpPost("momo-ipn")]
    [AllowAnonymous]
    public async Task<IActionResult> HandleMoMoIpn([FromBody] MoMoIpnPayload payload)
    {
        await EnsureBankingTablesExistAsync();

        if (payload.ResultCode != 0)
            return BadRequest(new { Error = $"Thanh toán MoMo thất bại (resultCode={payload.ResultCode})." });

        if (!_paymentGatewayService.VerifyMoMoSignature(payload.OrderId, payload.Amount, payload.ResultCode, payload.Signature))
            return BadRequest(new { Error = "Chữ ký HMAC-SHA256 MoMo không hợp lệ." });

        var tx = await _dbContext.Database
            .SqlQueryRaw<WalletTransactionDto>(
                @"SELECT Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc
                  FROM dbo.WalletTransactions WHERE TransactionCode = {0}",
                payload.OrderId)
            .FirstOrDefaultAsync();

        if (tx is null)
            return NotFound(new { Error = "Không tìm thấy giao dịch MoMo." });

        return await FinalizeDepositTransactionAsync(tx);
    }

    /// <summary>
    /// RÚT TIỀN TỪ VÍ ESCROW VỀ TÀI KHOẢN NGÂN HÀNG CÁ NHÂN ĐÃ LIÊN KẾT (Tự động hoặc Chờ Admin duyệt theo AutoWithdrawLimit)
    /// </summary>
    [HttpPost("{userId:guid}/withdraw")]
    [Authorize(Roles = "Buyer,Farmer")]
    public async Task<IActionResult> WithdrawToLinkedBank(Guid userId, [FromBody] WithdrawToBankRequest req)
    {
        if (!IsAuthorizedWalletOwner(userId))
            return Forbid();

        try
        {
            await EnsureBankingTablesExistAsync(userId);

            var bankAcc = await _dbContext.Database
                .SqlQueryRaw<LinkedBankAccountDto>(
                    @"SELECT Id, UserId, BankCode, BankName, AccountNumber, AccountHolderName, IsDefault, CreatedAtUtc
                      FROM dbo.LinkedBankAccounts
                      WHERE Id = {0} AND UserId = {1}",
                    req.LinkedBankAccountId, userId)
                .FirstOrDefaultAsync();

            if (bankAcc is null)
                return BadRequest(new { Error = "Vui lòng chọn hoặc liên kết một tài khoản ngân hàng cá nhân hợp lệ để nhận tiền." });

            // Gọi Application Service xử lý rút tiền theo hạn mức cấu hình động AutoWithdrawLimit qua IPayoutDisbursementProvider
            var result = await _walletPaymentService.ProcessWithdrawalAsync(
                new ProcessWithdrawalRequestDto(
                    userId,
                    req.Amount,
                    req.LinkedBankAccountId,
                    req.Note,
                    bankAcc.BankCode,
                    bankAcc.BankName,
                    bankAcc.AccountNumber,
                    bankAcc.AccountHolderName));

            if (!result.IsAutoApproved)
            {
                // Vượt hạn mức tự động: đã trừ AvailableBalance và lưu WithdrawalRequests với Status = PENDING
                return Ok(new
                {
                    Status = result.Status,
                    WithdrawalRequestId = result.WithdrawalRequestId,
                    TransactionCode = result.TransactionCode,
                    WithdrawnAmount = result.Amount,
                    AvailableBalance = result.AvailableBalance,
                    LockedBalance = result.LockedBalance,
                    ProviderMode = result.ProviderMode,
                    Message = result.Message
                });
            }

            // Trong hạn mức: ghi lịch sử sao kê giao dịch hoàn tất với mã chi hộ từ IPayoutDisbursementProvider
            var txId = Guid.NewGuid();
            var transferNote = string.IsNullOrWhiteSpace(req.Note)
                ? $"[{result.ProviderMode}] Rút tiền Ví AgroBid về {bankAcc.BankCode} - {bankAcc.AccountNumber}"
                : req.Note.Trim();

            await _dbContext.Database.ExecuteSqlRawAsync(@"
                INSERT INTO dbo.WalletTransactions
                    (Id, UserId, TransactionCode, TxType, Amount, BankName, AccountNumber, AccountHolderName, TransferContent, Status, CreatedAtUtc)
                VALUES
                    ({0}, {1}, {2}, 'WITHDRAW_BANK', {3}, {4}, {5}, {6}, {7}, 'Completed', SYSUTCDATETIME());",
                txId, userId, result.TransactionCode!, result.Amount, bankAcc.BankName, bankAcc.AccountNumber, bankAcc.AccountHolderName, transferNote);

            return Ok(new
            {
                Status = result.Status,
                TransactionCode = result.TransactionCode,
                WithdrawnAmount = result.Amount,
                AvailableBalance = result.AvailableBalance,
                LockedBalance = result.LockedBalance,
                ProviderMode = result.ProviderMode,
                Message = $"[{result.ProviderMode}] Đã ghi nhận lệnh chi hộ tự động ({result.TransactionCode}) số tiền {result.Amount:N0} VNĐ về TK {bankAcc.BankName} ({bankAcc.AccountNumber} - {bankAcc.AccountHolderName})."
            });
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }
}