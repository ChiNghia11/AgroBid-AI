using AgroBid.Infrastructure.Persistence;
using AgroBid.Presentation.Security;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Bootstrap;

public record BootstrapIntCountRow(int Value);

/// <summary>
/// Khởi tạo lược đồ bảng phụ và tài khoản Quản trị viên ĐÚNG 1 LẦN DUY NHẤT lúc ứng dụng khởi động.
/// - Tránh chạy DDL và băm PBKDF2 lặp lại trên từng HTTP request (bảo vệ CPU và thông lượng).
/// - Không ghi cứng mật khẩu dạng văn bản thuần trong mã nguồn C#; luôn băm PBKDF2 trước khi lưu SQL Server.
/// </summary>
public static class DatabaseBootstrapInitializer
{
    public static async Task InitializeAsync(IServiceProvider services, IConfiguration configuration)
    {
        await using var scope = services.CreateAsyncScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<AgroBidDbContext>();
        var jwtAuth = scope.ServiceProvider.GetRequiredService<JwtAuthService>();
        var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>()
            .CreateLogger("DatabaseBootstrapInitializer");

        try
        {
            await EnsureAuxiliaryTablesOnceAsync(dbContext);
            await EnsureSeedAdminOnceAsync(dbContext, jwtAuth, configuration);
            logger.LogInformation("Database bootstrap completed successfully (auxiliary tables & hashed admin verified).");
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Database bootstrap encountered an error during startup.");
        }
    }

    public static async Task EnsureAuxiliaryTablesOnceAsync(AgroBidDbContext dbContext)
    {
        await dbContext.Database.ExecuteSqlRawAsync(@"
            IF COL_LENGTH('dbo.EscrowWallets', 'UpdatedAtUtc') IS NULL
                ALTER TABLE dbo.EscrowWallets ADD UpdatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();

            IF OBJECT_ID('dbo.LotCustomMetadata', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.LotCustomMetadata (
                    LotId UNIQUEIDENTIFIER PRIMARY KEY,
                    CustomOrigin NVARCHAR(200) NULL,
                    ImagesJson NVARCHAR(MAX) NULL,
                    BidCount INT NOT NULL DEFAULT 1,
                    UpdatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
                );
            END

            IF OBJECT_ID('dbo.HandoverQrCodes', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.HandoverQrCodes (
                    SessionId UNIQUEIDENTIFIER PRIMARY KEY,
                    LotId UNIQUEIDENTIFIER NOT NULL,
                    FarmerId UNIQUEIDENTIFIER NOT NULL,
                    QrCode NVARCHAR(64) NOT NULL,
                    IsFarmerConfirmed BIT NOT NULL DEFAULT 0,
                    ConfirmedAtUtc DATETIME2 NULL,
                    ExpiresAtUtc DATETIME2 NULL,
                    SettledAtUtc DATETIME2 NULL,
                    SettlementScenario NVARCHAR(40) NULL
                );
            END
            ELSE IF COL_LENGTH('dbo.HandoverQrCodes', 'ExpiresAtUtc') IS NULL
            BEGIN
                ALTER TABLE dbo.HandoverQrCodes ADD ExpiresAtUtc DATETIME2 NULL;
            END

            IF OBJECT_ID('dbo.WalletTransactions', 'U') IS NOT NULL
            BEGIN
                IF COL_LENGTH('dbo.WalletTransactions', 'ExternalReferenceCode') IS NULL
                    ALTER TABLE dbo.WalletTransactions ADD ExternalReferenceCode NVARCHAR(100) NULL;
            END

            IF OBJECT_ID('dbo.ColdChainDispatches', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.ColdChainDispatches (
                    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_ColdChainDispatches PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
                    LogisticsProviderId UNIQUEIDENTIFIER NOT NULL,
                    VehiclePlateNumber VARCHAR(20) NOT NULL,
                    TargetTempCelsius DECIMAL(5, 2) NOT NULL,
                    CurrentMeasuredTemp DECIMAL(5, 2) NOT NULL,
                    OptimizedRouteGeoJson NVARCHAR(MAX) NULL,
                    DispatchStatus VARCHAR(30) NOT NULL DEFAULT 'Scheduled',
                    CreatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
                    CONSTRAINT FK_ColdChainDispatches_Users FOREIGN KEY (LogisticsProviderId) REFERENCES dbo.Users(Id)
                );
            END

            IF COL_LENGTH('dbo.AuctionLots', 'DispatchId') IS NULL
                ALTER TABLE dbo.AuctionLots ADD DispatchId UNIQUEIDENTIFIER NULL;

            IF OBJECT_ID('dbo.AiInspectionTickets', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.AiInspectionTickets (
                    TicketId UNIQUEIDENTIFIER PRIMARY KEY,
                    FarmerId UNIQUEIDENTIFIER NOT NULL,
                    DetectedCropKey NVARCHAR(100) NOT NULL,
                    DetectedCropFullName NVARCHAR(200) NOT NULL,
                    ConfidenceScore DECIMAL(5,2) NOT NULL,
                    UniformityRatio DECIMAL(5,2) NOT NULL,
                    DefectRate DECIMAL(5,2) NOT NULL,
                    UnitPriceFloor DECIMAL(18,2) NOT NULL,
                    BoundingBoxImageUrl NVARCHAR(500) NULL,
                    Explanation NVARCHAR(1000) NULL,
                    CreatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    ExpiresAtUtc DATETIME2 NOT NULL,
                    IsConsumed BIT NOT NULL DEFAULT 0,
                    ConsumedAtUtc DATETIME2 NULL
                );
            END
        ");

        // Batch riêng cho UNIQUE INDEX (T-SQL biên dịch nguyên batch nên cần chạy sau khi ALTER TABLE thêm cột xong)
        await dbContext.Database.ExecuteSqlRawAsync(@"
            IF OBJECT_ID('dbo.WalletTransactions', 'U') IS NOT NULL
            BEGIN
                IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_WalletTransactions_TransactionCode' AND object_id = OBJECT_ID('dbo.WalletTransactions'))
                    CREATE UNIQUE INDEX UX_WalletTransactions_TransactionCode ON dbo.WalletTransactions (TransactionCode);

                IF COL_LENGTH('dbo.WalletTransactions', 'ExternalReferenceCode') IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_WalletTransactions_ExternalRef' AND object_id = OBJECT_ID('dbo.WalletTransactions'))
                    CREATE UNIQUE INDEX UX_WalletTransactions_ExternalRef ON dbo.WalletTransactions (ExternalReferenceCode) WHERE ExternalReferenceCode IS NOT NULL;
            END
        ");

        await dbContext.EnsureAdminPhase1TablesAsync();
    }

    public static async Task EnsureSeedAdminOnceAsync(
        AgroBidDbContext dbContext,
        JwtAuthService jwtAuth,
        IConfiguration configuration)
    {
        var adminPhone = configuration["SeedAdmin:PhoneNumber"] ?? "0917776313";
        var adminName = configuration["SeedAdmin:FullName"] ?? "Nguyễn Chí Nghĩa";
        var adminEmail = configuration["SeedAdmin:Email"] ?? "nghia1111646@gmail.com";

        var existingCount = await dbContext.Database
            .SqlQueryRaw<BootstrapIntCountRow>(
                "SELECT COUNT(*) AS Value FROM dbo.Users WHERE PhoneNumber = {0}",
                adminPhone)
            .FirstOrDefaultAsync();

        // Chỉ thực hiện băm PBKDF2 khi thực sự cần tạo mới tài khoản Admin
        if ((existingCount?.Value ?? 0) == 0)
        {
            var initialPassword = ResolveSeedAdminPassword(configuration);
            var passwordHash = jwtAuth.HashPassword(initialPassword);

            await dbContext.Database.ExecuteSqlRawAsync(@"
                IF EXISTS (SELECT 1 FROM dbo.Users WHERE Id = '99999999-9999-9999-9999-999999999999')
                BEGIN
                    UPDATE dbo.Users
                    SET FullName = {0},
                        PhoneNumber = {1},
                        Email = {2},
                        PasswordHash = {3},
                        Role = 'Admin'
                    WHERE Id = '99999999-9999-9999-9999-999999999999';
                END
                ELSE
                BEGIN
                    INSERT INTO dbo.Users (Id, FullName, PhoneNumber, Email, PasswordHash, Role, IsKycVerified, ReputationScore)
                    VALUES ('99999999-9999-9999-9999-999999999999', {0}, {1}, {2}, {3}, 'Admin', 1, 100);
                END",
                adminName, adminPhone, adminEmail, passwordHash);
        }

        await dbContext.Database.ExecuteSqlRawAsync(@"
            IF NOT EXISTS (SELECT 1 FROM dbo.EscrowWallets WHERE OwnerId = '99999999-9999-9999-9999-999999999999')
            BEGIN
                INSERT INTO dbo.EscrowWallets (Id, OwnerId, AvailableBalance, LockedBalance, UpdatedAtUtc)
                VALUES (NEWID(), '99999999-9999-9999-9999-999999999999', 0, 0, SYSUTCDATETIME());
            END");
    }

    public static async Task ResetCleanStateAsync(
        AgroBidDbContext dbContext,
        JwtAuthService jwtAuth,
        IConfiguration configuration)
    {
        await EnsureAuxiliaryTablesOnceAsync(dbContext);

        var adminPhone = configuration["SeedAdmin:PhoneNumber"] ?? "0917776313";
        var adminName = configuration["SeedAdmin:FullName"] ?? "Nguyễn Chí Nghĩa";
        var adminEmail = configuration["SeedAdmin:Email"] ?? "nghia1111646@gmail.com";

        // Bảo toàn hash mật khẩu hiện hành của Admin nếu đã tồn tại, tránh reset về mật khẩu mặc định
        var existingHash = await dbContext.Database
            .SqlQueryRaw<string>(
                "SELECT TOP 1 PasswordHash AS Value FROM dbo.Users WHERE PhoneNumber = {0}",
                adminPhone)
            .FirstOrDefaultAsync();

        var hashedAdminPass = !string.IsNullOrWhiteSpace(existingHash) && existingHash.StartsWith("AQAAAA", StringComparison.Ordinal)
            ? existingHash
            : jwtAuth.HashPassword(ResolveSeedAdminPassword(configuration));

        await dbContext.Database.ExecuteSqlRawAsync(@"
            DELETE FROM dbo.HandoverQrCodes;
            DELETE FROM dbo.AiInspectionTickets;
            DELETE FROM dbo.LotCustomMetadata;
            DELETE FROM dbo.BidRecords;
            DELETE FROM dbo.AuctionSessions;
            DELETE FROM dbo.AiQualityPassports;
            DELETE FROM dbo.AuctionLots;
            IF OBJECT_ID('dbo.SupportMessages', 'U') IS NOT NULL
                DELETE FROM dbo.SupportMessages;
            IF OBJECT_ID('dbo.SupportThreadTokens', 'U') IS NOT NULL
                DELETE FROM dbo.SupportThreadTokens;
            IF OBJECT_ID('dbo.ColdChainDispatches', 'U') IS NOT NULL
                DELETE FROM dbo.ColdChainDispatches;
            DELETE FROM dbo.EscrowWallets;
            DELETE FROM dbo.Users;

            INSERT INTO dbo.Users (Id, FullName, PhoneNumber, Email, PasswordHash, Role, IsKycVerified, ReputationScore)
            VALUES ('99999999-9999-9999-9999-999999999999', {0}, {1}, {2}, {3}, 'Admin', 1, 100);

            INSERT INTO dbo.EscrowWallets (Id, OwnerId, AvailableBalance, LockedBalance, UpdatedAtUtc)
            VALUES (NEWID(), '99999999-9999-9999-9999-999999999999', 0, 0, SYSUTCDATETIME());",
            adminName, adminPhone, adminEmail, hashedAdminPass);
    }

    private static string ResolveSeedAdminPassword(IConfiguration configuration)
    {
        var configured = configuration["SeedAdmin:DefaultPassword"];
        if (!string.IsNullOrWhiteSpace(configured) &&
            !configured.StartsWith("CHANGE_ME", StringComparison.OrdinalIgnoreCase))
        {
            return configured;
        }
        return Environment.GetEnvironmentVariable("AGROBID_SEED_ADMIN_PASSWORD")
            ?? Guid.NewGuid().ToString("N")[..16];
    }
}
