

USE master;
GO

IF EXISTS (SELECT name FROM sys.databases WHERE name = N'AgroBidDb')
BEGIN
    ALTER DATABASE AgroBidDb SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE AgroBidDb;
END
GO

CREATE DATABASE AgroBidDb;
GO

USE AgroBidDb;
GO


CREATE TABLE dbo.Users (
    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_Users PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    FullName NVARCHAR(120) NOT NULL,
    PhoneNumber VARCHAR(15) NOT NULL CONSTRAINT UQ_Users_PhoneNumber UNIQUE,
    Email VARCHAR(150) NOT NULL CONSTRAINT UQ_Users_Email UNIQUE,
    PasswordHash VARCHAR(255) NOT NULL,
    Role VARCHAR(30) NOT NULL CONSTRAINT CK_Users_Role CHECK (Role IN ('Farmer', 'Buyer', 'Logistics', 'Admin')),
    IsKycVerified BIT NOT NULL DEFAULT 0,
    ReputationScore INT NOT NULL DEFAULT 100 CONSTRAINT CK_Users_Reputation CHECK (ReputationScore >= 0),
    CreatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAtUtc DATETIME2(3) NULL
);
GO

-- 2. Bảng Ví tạm giữ Escrow (Tích hợp ROWVERSION chống Race Condition)
CREATE TABLE dbo.EscrowWallets (
    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_EscrowWallets PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    OwnerId UNIQUEIDENTIFIER NOT NULL CONSTRAINT UQ_EscrowWallets_OwnerId UNIQUE,
    AvailableBalance DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    LockedBalance DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    RowVersion ROWVERSION NOT NULL, -- Tự động tăng mỗi khi cập nhật để chống ghi đè
    UpdatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_EscrowWallets_Users FOREIGN KEY (OwnerId) REFERENCES dbo.Users(Id),
    -- Ràng buộc BR-02: Tuyệt đối không cho phép âm số dư khả dụng hoặc số dư đóng băng
    CONSTRAINT CK_EscrowWallets_NonNegative CHECK (AvailableBalance >= 0 AND LockedBalance >= 0)
);
GO



-- 3. Bảng Điều phối Vận chuyển Xe lạnh (VRP Cold-Chain Dispatch)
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
GO

-- 4. Bảng Lô nông sản ngắn hạn (Kiểm soát Đồng hồ Độ tươi - BR-05)
CREATE TABLE dbo.AuctionLots (
    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_AuctionLots PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    FarmerId UNIQUEIDENTIFIER NOT NULL,
    DispatchId UNIQUEIDENTIFIER NULL,
    CropName NVARCHAR(100) NOT NULL,
    EstimatedWeightKg DECIMAL(12, 2) NOT NULL CONSTRAINT CK_AuctionLots_Weight CHECK (EstimatedWeightKg > 0),
    HarvestLocationGeo VARCHAR(100) NOT NULL,
    RequiredColdTempCelsius DECIMAL(5, 2) NOT NULL,
    HarvestedAtUtc DATETIME2(3) NOT NULL,
    MaxShelfLifeHours INT NOT NULL CONSTRAINT CK_AuctionLots_ShelfLife CHECK (MaxShelfLifeHours > 0),
    SafeExpirationUtc DATETIME2(3) NOT NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'Draft',
    CreatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_AuctionLots_Users FOREIGN KEY (FarmerId) REFERENCES dbo.Users(Id),
    CONSTRAINT FK_AuctionLots_Dispatches FOREIGN KEY (DispatchId) REFERENCES dbo.ColdChainDispatches(Id),
    -- Ràng buộc BR-05: Thời hạn độ tươi an toàn phải lớn hơn thời điểm thu hoạch
    CONSTRAINT CK_AuctionLots_ValidWindow CHECK (SafeExpirationUtc > HarvestedAtUtc)
);
GO

-- 5. Bảng Hộ chiếu Chất lượng AI (YOLOv11 Inspection Result - BR-01)
CREATE TABLE dbo.AiQualityPassports (
    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_AiQualityPassports PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    LotId UNIQUEIDENTIFIER NOT NULL CONSTRAINT UQ_AiQualityPassports_LotId UNIQUE,
    ReviewedByAdminId UNIQUEIDENTIFIER NULL,
    AssignedGrade VARCHAR(20) NOT NULL CONSTRAINT CK_AiPassport_Grade CHECK (AssignedGrade IN ('GradeA_Premium', 'GradeB_Standard', 'GradeC_Processing', 'Unverified')),
    ConfidenceScore DECIMAL(5, 2) NOT NULL CONSTRAINT CK_AiPassport_Score CHECK (ConfidenceScore >= 0 AND ConfidenceScore <= 100),
    UniformityRatio DECIMAL(5, 2) NOT NULL,
    DefectRate DECIMAL(5, 2) NOT NULL,
    BoundingBoxImageUrl NVARCHAR(500) NOT NULL,
    SuggestedFloorPrice DECIMAL(18, 2) NOT NULL,
    InspectedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_AiQualityPassports_Lots FOREIGN KEY (LotId) REFERENCES dbo.AuctionLots(Id) ON DELETE CASCADE,
    CONSTRAINT FK_AiQualityPassports_Admin FOREIGN KEY (ReviewedByAdminId) REFERENCES dbo.Users(Id)
);
GO


-- 6. Bảng Phiên đấu giá (Tích hợp ROWVERSION & Soft-Close - BR-03, BR-04)
CREATE TABLE dbo.AuctionSessions (
    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_AuctionSessions PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    LotId UNIQUEIDENTIFIER NOT NULL CONSTRAINT UQ_AuctionSessions_LotId UNIQUE,
    CurrentLeaderBuyerId UNIQUEIDENTIFIER NULL,
    FloorPrice DECIMAL(18, 2) NOT NULL,
    MinStepPrice DECIMAL(18, 2) NOT NULL,
    CurrentHighestBid DECIMAL(18, 2) NOT NULL,
    StartTimeUtc DATETIME2(3) NOT NULL,
    EndTimeUtc DATETIME2(3) NOT NULL,
    SoftCloseExtensionCount INT NOT NULL DEFAULT 0,
    Status VARCHAR(30) NOT NULL DEFAULT 'LiveBidding',
    RowVersion ROWVERSION NOT NULL, -- Chốt chặn Optimistic Concurrency trên SQL Server
    CONSTRAINT FK_AuctionSessions_Lots FOREIGN KEY (LotId) REFERENCES dbo.AuctionLots(Id),
    CONSTRAINT FK_AuctionSessions_LeaderUser FOREIGN KEY (CurrentLeaderBuyerId) REFERENCES dbo.Users(Id),
    -- Ràng buộc BR-03: Giá hiện tại không bao giờ thấp hơn giá sàn, bước giá phải dương
    CONSTRAINT CK_AuctionSessions_ValidPrice CHECK (CurrentHighestBid >= FloorPrice AND MinStepPrice > 0 AND FloorPrice > 0)
);
GO

-- 7. Bảng Lịch sử giao dịch Ví Escrow (Chống cộng tiền trùng lặp với IdempotencyKey)
CREATE TABLE dbo.EscrowTransactions (
    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_EscrowTransactions PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    WalletId UNIQUEIDENTIFIER NOT NULL,
    ReferenceSessionId UNIQUEIDENTIFIER NULL,
    Amount DECIMAL(18, 2) NOT NULL,
    BalanceAfterTx DECIMAL(18, 2) NOT NULL,
    TransactionType VARCHAR(30) NOT NULL CONSTRAINT CK_EscrowTx_Type CHECK (TransactionType IN ('Deposit', 'HoldForBid', 'ReleaseOutbid', 'ForfeitPenalty', 'FinalSettlement')),
    IdempotencyKey VARCHAR(64) NOT NULL CONSTRAINT UQ_EscrowTransactions_IdempotencyKey UNIQUE,
    HmacSignature VARCHAR(128) NOT NULL,
    CreatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_EscrowTransactions_Wallets FOREIGN KEY (WalletId) REFERENCES dbo.EscrowWallets(Id),
    CONSTRAINT FK_EscrowTransactions_Sessions FOREIGN KEY (ReferenceSessionId) REFERENCES dbo.AuctionSessions(Id)
);
GO

-- 8. Bảng Lịch sử đặt giá thời gian thực (Bid Records)
CREATE TABLE dbo.BidRecords (
    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_BidRecords PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    SessionId UNIQUEIDENTIFIER NOT NULL,
    BuyerId UNIQUEIDENTIFIER NOT NULL,
    BidAmount DECIMAL(18, 2) NOT NULL,
    LockedDepositAmount DECIMAL(18, 2) NOT NULL,
    TriggeredSoftClose BIT NOT NULL DEFAULT 0,
    PlacedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_BidRecords_Sessions FOREIGN KEY (SessionId) REFERENCES dbo.AuctionSessions(Id),
    CONSTRAINT FK_BidRecords_Users FOREIGN KEY (BuyerId) REFERENCES dbo.Users(Id)
);
GO



-- 9. Bảng Hợp đồng điện tử & Đối soát Mã QR tại vườn (BR-06)
CREATE TABLE dbo.DigitalContracts (
    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_DigitalContracts PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    SessionId UNIQUEIDENTIFIER NOT NULL CONSTRAINT UQ_DigitalContracts_SessionId UNIQUE,
    FarmerId UNIQUEIDENTIFIER NOT NULL,
    WinnerBuyerId UNIQUEIDENTIFIER NOT NULL,
    FinalAgreedPrice DECIMAL(18, 2) NOT NULL,
    PdfFileUrl NVARCHAR(500) NOT NULL,
    QrVerificationHash VARCHAR(128) NOT NULL CONSTRAINT UQ_DigitalContracts_QrHash UNIQUE,
    HandoverScenarioResult VARCHAR(40) NOT NULL DEFAULT 'PendingHandover',
    IsHandoverVerified BIT NOT NULL DEFAULT 0,
    VerifiedAtUtc DATETIME2(3) NULL,
    CONSTRAINT FK_DigitalContracts_Sessions FOREIGN KEY (SessionId) REFERENCES dbo.AuctionSessions(Id),
    CONSTRAINT FK_DigitalContracts_Farmer FOREIGN KEY (FarmerId) REFERENCES dbo.Users(Id),
    CONSTRAINT FK_DigitalContracts_Buyer FOREIGN KEY (WinnerBuyerId) REFERENCES dbo.Users(Id)
);
GO

-- 10. Bảng Sự kiện Bất đồng bộ (Transactional Outbox Pattern cho RabbitMQ)
CREATE TABLE dbo.OutboxMessages (
    Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_OutboxMessages PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    EventType VARCHAR(100) NOT NULL,
    PayloadJson NVARCHAR(MAX) NOT NULL,
    OccurredOnUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    ProcessedOnUtc DATETIME2(3) NULL,
    RetryCount INT NOT NULL DEFAULT 0,
    LastError NVARCHAR(500) NULL
);
GO

CREATE NONCLUSTERED INDEX IX_AuctionSessions_Live_EndTime
ON dbo.AuctionSessions (EndTimeUtc ASC)
INCLUDE (CurrentHighestBid, LotId, Status)
WHERE Status IN ('LiveBidding', 'SoftCloseExtended');

CREATE NONCLUSTERED INDEX IX_BidRecords_Session_Amount
ON dbo.BidRecords (SessionId ASC, BidAmount DESC, PlacedAtUtc DESC)
INCLUDE (BuyerId);

CREATE NONCLUSTERED INDEX IX_AuctionLots_DispatchCluster
ON dbo.AuctionLots (Status, RequiredColdTempCelsius)
INCLUDE (HarvestLocationGeo, EstimatedWeightKg);

CREATE NONCLUSTERED INDEX IX_OutboxMessages_Unprocessed
ON dbo.OutboxMessages (OccurredOnUtc ASC)
WHERE ProcessedOnUtc IS NULL;
GO

SELECT N'Khởi tạo Cơ sở dữ liệu AgroBidDb thành công 100%!' AS StatusMessage;
GO

IF OBJECT_ID('dbo.CropReferencePrices', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CropReferencePrices (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        CropCode NVARCHAR(50) NOT NULL UNIQUE,
        CropName NVARCHAR(150) NOT NULL,
        GrowingRegion NVARCHAR(150) NOT NULL,
        QualitySpec NVARCHAR(200) NOT NULL,
        MinPricePerKg DECIMAL(18,2) NOT NULL,
        MaxPricePerKg DECIMAL(18,2) NOT NULL,
        RequiredColdTempCelsius DECIMAL(5,1) NOT NULL,
        HarvestSeasonInfo NVARCHAR(250) NOT NULL,
        CooperativeSource NVARCHAR(200) NOT NULL,
        ImageUrl NVARCHAR(500) NOT NULL,
        UpdatedByAdmin NVARCHAR(150) NOT NULL DEFAULT N'Nguyễn Chí Nghĩa',
        UpdatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );

    INSERT INTO dbo.CropReferencePrices
        (CropCode, CropName, GrowingRegion, QualitySpec, MinPricePerKg, MaxPricePerKg, RequiredColdTempCelsius, HarvestSeasonInfo, CooperativeSource, ImageUrl)
    VALUES
        ('SAU_RIENG_RI6', N'Sầu riêng Ri6', N'Cai Lậy, Tiền Giang', N'Loại A (2–4 kg/trái, cơm vàng hạt lép)', 60000, 70000, 13.5, N'Rộ vụ chính T4–T6, vụ nghịch T10–T12', N'HTX Cai Lậy & Phong Điền cập nhật', 'https://images.unsplash.com/photo-1588665564140-840774214655?auto=format&fit=crop&w=600&q=80'),
        ('XOAI_HOA_LOC', N'Xoài cát Hòa Lộc', N'Cao Lãnh, Đồng Tháp', N'Loại A (350–500 g/trái, Brix ≥ 16%)', 28000, 35000, 12.5, N'Chính vụ T2–T5, vụ thu đông T10–T12', N'HTX Cao Lãnh cập nhật', 'https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=600&q=80'),
        ('BUOI_DA_XANH', N'Bưởi da xanh', N'Chợ Lách, Bến Tre', N'Loại A (1,2–1,6 kg/trái, ruột hồng đỏ)', 25000, 32000, 14.0, N'Thu hoạch quanh năm (Rộ nhất T8–T1)', N'HTX Chợ Lách cập nhật', 'https://images.unsplash.com/photo-1577234286642-fc512a5f8f11?auto=format&fit=crop&w=600&q=80'),
        ('CAM_SANH_TRA_ON', N'Cam sành Trà Ôn', N'Trà Ôn, Vĩnh Long', N'Loại 1 (4–5 trái/kg, vỏ bóng mọng nước)', 12000, 16000, 11.5, N'Đang vào mùa (T3–T4 & T9–T11)', N'Liên hiệp HTX Trà Ôn cập nhật', 'https://images.unsplash.com/photo-1547514701-42782101795e?auto=format&fit=crop&w=600&q=80'),
        ('DUA_HAU_KHONG_HAT', N'Dưa hấu không hạt', N'Long Mỹ, Hậu Giang', N'Loại 1 (2,5–4 kg/trái, ruột đỏ son)', 10000, 14000, 12.0, N'Đang vào mùa (T10–T3 năm sau)', N'HTX Long Mỹ cập nhật', 'https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=600&q=80');
END
GO


IF OBJECT_ID('dbo.SupportMessages', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.SupportMessages (
        Id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        ThreadId NVARCHAR(100) NOT NULL,
        CustomerName NVARCHAR(150) NOT NULL,
        CustomerPhone NVARCHAR(50) NOT NULL,
        SenderRole NVARCHAR(30) NOT NULL, -- 'Customer' | 'Admin'
        MessageText NVARCHAR(1000) NOT NULL,
        CreatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

-- 11. Bảng Cấu hình Động hệ thống (Admin Panel - Giai đoạn 1)
IF OBJECT_ID('dbo.SystemConfigurations', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.SystemConfigurations (
        ConfigKey NVARCHAR(100) NOT NULL CONSTRAINT PK_SystemConfigurations PRIMARY KEY,
        ConfigValue NVARCHAR(500) NOT NULL,
        Description NVARCHAR(500) NOT NULL DEFAULT N'',
        LastUpdatedUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME()
    );

    INSERT INTO dbo.SystemConfigurations (ConfigKey, ConfigValue, Description, LastUpdatedUtc)
    VALUES
        ('MinStepPrice', '200000', N'Bước giá tối thiểu mặc định cho mỗi lượt đặt giá (VNĐ)', '2026-01-01T00:00:00'),
        ('SoftCloseSeconds', '30', N'Số giây gia hạn tự động khi có lượt trả giá trong giai đoạn Soft-Close', '2026-01-01T00:00:00'),
        ('AutoWithdrawLimit', '50000000', N'Hạn mức rút tiền tự động tối đa không cần Admin duyệt (VNĐ)', '2026-01-01T00:00:00');
END
GO

-- 12. Bảng Yêu cầu Rút tiền chờ Admin duyệt (Admin Panel - Giai đoạn 1)
IF OBJECT_ID('dbo.WithdrawalRequests', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.WithdrawalRequests (
        Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_WithdrawalRequests PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        WalletId UNIQUEIDENTIFIER NOT NULL,
        Amount DECIMAL(18, 2) NOT NULL CONSTRAINT CK_WithdrawalRequests_Amount CHECK (Amount > 0),
        LinkedBankAccountId UNIQUEIDENTIFIER NOT NULL,
        Status NVARCHAR(30) NOT NULL DEFAULT 'PENDING',
        RequestedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
        ProcessedByAdmin NVARCHAR(150) NULL,
        ProcessedAtUtc DATETIME2(3) NULL,
        AdminNote NVARCHAR(500) NULL,
        CONSTRAINT FK_WithdrawalRequests_Wallets FOREIGN KEY (WalletId) REFERENCES dbo.EscrowWallets(Id)
    );
END
GO
