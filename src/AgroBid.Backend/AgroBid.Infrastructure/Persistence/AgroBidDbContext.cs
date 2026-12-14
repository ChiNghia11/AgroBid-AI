using AgroBid.Application.Interfaces;
using AgroBid.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Infrastructure.Persistence;

public class AgroBidDbContext : DbContext, IAgroBidDbContext
{
    public AgroBidDbContext(DbContextOptions<AgroBidDbContext> options) : base(options) { }

    public DbSet<EscrowWallet> EscrowWallets => Set<EscrowWallet>();
    public DbSet<AuctionLot> AuctionLots => Set<AuctionLot>();
    public DbSet<AiQualityPassport> AiQualityPassports => Set<AiQualityPassport>();
    public DbSet<AuctionSession> AuctionSessions => Set<AuctionSession>();
    public DbSet<BidRecord> BidRecords => Set<BidRecord>();
    public DbSet<SystemConfiguration> SystemConfigurations => Set<SystemConfiguration>();
    public DbSet<WithdrawalRequest> WithdrawalRequests => Set<WithdrawalRequest>();
    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<EscrowWallet>(entity =>
        {
            entity.ToTable("EscrowWallets");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.AvailableBalance).HasColumnType("decimal(18,2)");
            entity.Property(e => e.LockedBalance).HasColumnType("decimal(18,2)");
            // Xóa cấu hình RowVersion để tránh lỗi "Cannot insert an explicit value into a timestamp column"
            entity.Ignore(e => e.RowVersion);
            entity.Ignore(e => e.CreatedAtUtc);
        });

        modelBuilder.Entity<AuctionLot>(entity =>
        {
            entity.ToTable("AuctionLots");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.EstimatedWeightKg).HasColumnType("decimal(12,2)");
            entity.Property(e => e.RequiredColdTempCelsius).HasColumnType("decimal(5,2)");
            entity.Property(e => e.Status).HasConversion<string>();
            entity.Ignore(e => e.UpdatedAtUtc);

            entity.HasOne(e => e.QualityPassport)
                  .WithOne()
                  .HasForeignKey<AiQualityPassport>(p => p.LotId);
        });

        modelBuilder.Entity<AiQualityPassport>(entity =>
        {
            entity.ToTable("AiQualityPassports");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.AssignedGrade).HasConversion<string>();
            entity.Property(e => e.ConfidenceScore).HasColumnType("decimal(5,2)");
            entity.Property(e => e.UniformityRatio).HasColumnType("decimal(5,2)");
            entity.Property(e => e.DefectRate).HasColumnType("decimal(5,2)");
            entity.Property(e => e.SuggestedFloorPrice).HasColumnType("decimal(18,2)");
            entity.Ignore(e => e.CreatedAtUtc);
            entity.Ignore(e => e.UpdatedAtUtc);
        });

        modelBuilder.Entity<AuctionSession>(entity =>
        {
            entity.ToTable("AuctionSessions");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.FloorPrice).HasColumnType("decimal(18,2)");
            entity.Property(e => e.MinStepPrice).HasColumnType("decimal(18,2)");
            entity.Property(e => e.CurrentHighestBid).HasColumnType("decimal(18,2)");
            entity.Property(e => e.Status).HasConversion<string>();
            entity.Ignore(e => e.RowVersion);
            entity.Ignore(e => e.CreatedAtUtc);
            entity.Ignore(e => e.UpdatedAtUtc);
        });

        modelBuilder.Entity<BidRecord>(entity =>
        {
            entity.ToTable("BidRecords");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.BidAmount).HasColumnType("decimal(18,2)");
            entity.Property(e => e.LockedDepositAmount).HasColumnType("decimal(18,2)");
            entity.Ignore(e => e.CreatedAtUtc);
            entity.Ignore(e => e.UpdatedAtUtc);
        });

        var seedUpdatedUtc = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

        modelBuilder.Entity<SystemConfiguration>(entity =>
        {
            entity.ToTable("SystemConfigurations");
            entity.HasKey(e => e.ConfigKey);
            entity.Property(e => e.ConfigKey).HasMaxLength(100).IsRequired();
            entity.Property(e => e.ConfigValue).HasMaxLength(500).IsRequired();
            entity.Property(e => e.Description).HasMaxLength(500);
            entity.Property(e => e.LastUpdatedUtc).IsRequired();

            // Seed sẵn 3 tham số cấu hình động cốt lõi của sàn AgroBid AI (không dùng IsRowVersion)
            entity.HasData(
                new SystemConfiguration(
                    "MinStepPrice",
                    "200000",
                    "Bước giá tối thiểu mặc định cho mỗi lượt đặt giá (VNĐ)",
                    seedUpdatedUtc),
                new SystemConfiguration(
                    "SoftCloseSeconds",
                    "30",
                    "Số giây gia hạn tự động khi có lượt trả giá trong giai đoạn Soft-Close",
                    seedUpdatedUtc),
                new SystemConfiguration(
                    "AutoWithdrawLimit",
                    "50000000",
                    "Hạn mức rút tiền tự động tối đa không cần Admin duyệt (VNĐ)",
                    seedUpdatedUtc));
        });

        modelBuilder.Entity<WithdrawalRequest>(entity =>
        {
            entity.ToTable("WithdrawalRequests");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.WalletId).IsRequired();
            entity.Property(e => e.Amount).HasColumnType("decimal(18,2)").IsRequired();
            entity.Property(e => e.LinkedBankAccountId).IsRequired();
            entity.Property(e => e.Status).HasMaxLength(30).IsRequired();
            entity.Property(e => e.RequestedAtUtc).IsRequired();
            entity.Property(e => e.ProcessedByAdmin).HasMaxLength(150);
            entity.Property(e => e.ProcessedAtUtc);
            entity.Property(e => e.AdminNote).HasMaxLength(500);
        });

        modelBuilder.Entity<OutboxMessage>(entity =>
        {
            entity.ToTable("OutboxMessages");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.EventType).HasMaxLength(100).IsRequired();
            entity.Property(e => e.PayloadJson).IsRequired();
            entity.Property(e => e.OccurredOnUtc).IsRequired();
            entity.Property(e => e.ProcessedOnUtc);
            entity.Property(e => e.RetryCount).IsRequired();
            entity.Property(e => e.LastError).HasMaxLength(500);
        });
    }

    /// <summary>
    /// Đảm bảo các bảng Giai đoạn 1 & Outbox (SystemConfigurations, WithdrawalRequests, OutboxMessages) và các cột mở rộng đã tồn tại trong SQL Server
    /// </summary>
    public async Task EnsureAdminPhase1TablesAsync()
    {
        await Database.ExecuteSqlRawAsync(@"
            IF OBJECT_ID('dbo.SystemConfigurations', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.SystemConfigurations (
                    ConfigKey NVARCHAR(100) NOT NULL PRIMARY KEY,
                    ConfigValue NVARCHAR(500) NOT NULL,
                    Description NVARCHAR(500) NOT NULL DEFAULT N'',
                    LastUpdatedUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME()
                );
            END

            IF NOT EXISTS (SELECT 1 FROM dbo.SystemConfigurations WHERE ConfigKey = 'MinStepPrice')
                INSERT INTO dbo.SystemConfigurations (ConfigKey, ConfigValue, Description, LastUpdatedUtc)
                VALUES ('MinStepPrice', '200000', N'Bước giá tối thiểu mặc định cho mỗi lượt đặt giá (VNĐ)', '2026-01-01T00:00:00');

            IF NOT EXISTS (SELECT 1 FROM dbo.SystemConfigurations WHERE ConfigKey = 'SoftCloseSeconds')
                INSERT INTO dbo.SystemConfigurations (ConfigKey, ConfigValue, Description, LastUpdatedUtc)
                VALUES ('SoftCloseSeconds', '30', N'Số giây gia hạn tự động khi có lượt trả giá trong giai đoạn Soft-Close', '2026-01-01T00:00:00');

            IF NOT EXISTS (SELECT 1 FROM dbo.SystemConfigurations WHERE ConfigKey = 'AutoWithdrawLimit')
                INSERT INTO dbo.SystemConfigurations (ConfigKey, ConfigValue, Description, LastUpdatedUtc)
                VALUES ('AutoWithdrawLimit', '50000000', N'Hạn mức rút tiền tự động tối đa không cần Admin duyệt (VNĐ)', '2026-01-01T00:00:00');

            IF OBJECT_ID('dbo.WithdrawalRequests', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.WithdrawalRequests (
                    Id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
                    WalletId UNIQUEIDENTIFIER NOT NULL,
                    Amount DECIMAL(18, 2) NOT NULL,
                    LinkedBankAccountId UNIQUEIDENTIFIER NOT NULL,
                    Status NVARCHAR(30) NOT NULL DEFAULT 'PENDING',
                    RequestedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
                    ProcessedByAdmin NVARCHAR(150) NULL,
                    ProcessedAtUtc DATETIME2(3) NULL,
                    AdminNote NVARCHAR(500) NULL,
                    DisbursementReference NVARCHAR(100) NULL
                );
            END
            ELSE
            BEGIN
                IF COL_LENGTH('dbo.WithdrawalRequests', 'ProcessedByAdmin') IS NULL
                    ALTER TABLE dbo.WithdrawalRequests ADD ProcessedByAdmin NVARCHAR(150) NULL;
                IF COL_LENGTH('dbo.WithdrawalRequests', 'ProcessedAtUtc') IS NULL
                    ALTER TABLE dbo.WithdrawalRequests ADD ProcessedAtUtc DATETIME2(3) NULL;
                IF COL_LENGTH('dbo.WithdrawalRequests', 'AdminNote') IS NULL
                    ALTER TABLE dbo.WithdrawalRequests ADD AdminNote NVARCHAR(500) NULL;
                IF COL_LENGTH('dbo.WithdrawalRequests', 'DisbursementReference') IS NULL
                    ALTER TABLE dbo.WithdrawalRequests ADD DisbursementReference NVARCHAR(100) NULL;
            END

            IF OBJECT_ID('dbo.OutboxMessages', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.OutboxMessages (
                    Id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
                    EventType VARCHAR(100) NOT NULL,
                    PayloadJson NVARCHAR(MAX) NOT NULL,
                    OccurredOnUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
                    ProcessedOnUtc DATETIME2(3) NULL,
                    RetryCount INT NOT NULL DEFAULT 0,
                    LastError NVARCHAR(500) NULL
                );
            END
        ");
    }
}