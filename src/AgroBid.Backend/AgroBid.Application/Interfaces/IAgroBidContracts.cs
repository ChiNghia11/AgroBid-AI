using AgroBid.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Application.Interfaces;

public record AiVisionGradingResultDto(
    string AssignedGrade,
    decimal ConfidenceScore,
    decimal UniformityRatio,
    decimal DefectRate,
    string BoundingBoxImageUrl,
    decimal SuggestedFloorPrice,
    decimal RecommendedStepPrice,
    string Br01GateStatus,
    string AiExplanation);

/// <summary>
/// ISP & DIP: Giao diện kết nối sang Microservice AI Python (YOLOv11 + RAG)
/// </summary>
public interface IAiVisionGradingClient
{
    Task<AiVisionGradingResultDto> InspectCropLotAsync(
        string cropName,
        decimal estimatedWeightKg,
        string imageUrlOrName);
}

public interface IDistributedLockManager
{
    Task<IAsyncDisposable?> TryAcquireLockAsync(string resourceKey, int ttlMilliseconds = 2000);
}

public interface IRealtimeAuctionNotifier
{
    Task BroadcastNewBidPlacedAsync(
        Guid sessionId,
        decimal newHighestBid,
        Guid leaderBuyerId,
        DateTime endTimeUtc,
        bool triggeredSoftClose);

  
    Task BroadcastSessionEmergencyClosedAsync(
        Guid sessionId,
        string adminName,
        string reason);
}


public interface IOutboxEventWriter
{
    Task EnqueueAsync(string eventType, object payload, CancellationToken cancellationToken = default);
}

public record PayoutDisbursementRequestDto(
    Guid RequestId,
    Guid UserId,
    decimal Amount,
    string BankCode,
    string BankName,
    string AccountNumber,
    string AccountHolderName,
    string? ManualBankReference = null,
    string? Note = null);

public record PayoutDisbursementResultDto(
    bool Succeeded,
    string DisbursementReference,
    string ProviderMode,
    string Message);

/// <summary>
/// DIP thuần: Trừu tượng hóa kênh chi hộ (Disbursement) ra ngân hàng cho cả 2 nhánh
/// (rút tự động trong hạn mức và duyệt Maker-Checker vượt hạn mức).
/// </summary>
public interface IPayoutDisbursementProvider
{
    string ProviderMode { get; }
    Task<PayoutDisbursementResultDto> ExecuteAutoPayoutAsync(
        PayoutDisbursementRequestDto request,
        CancellationToken cancellationToken = default);
    Task<PayoutDisbursementResultDto> ConfirmManualDisbursementAsync(
        PayoutDisbursementRequestDto request,
        CancellationToken cancellationToken = default);
}

public interface IAgroBidDbContext
{
    DbSet<EscrowWallet> EscrowWallets { get; }
    DbSet<AuctionLot> AuctionLots { get; }
    DbSet<AiQualityPassport> AiQualityPassports { get; }
    DbSet<AuctionSession> AuctionSessions { get; }
    DbSet<BidRecord> BidRecords { get; }
    DbSet<SystemConfiguration> SystemConfigurations { get; }
    DbSet<WithdrawalRequest> WithdrawalRequests { get; }
    DbSet<OutboxMessage> OutboxMessages { get; }
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}


public interface ISystemConfigAppService
{
    Task<T> GetConfigValueAsync<T>(string configKey, T defaultValue = default!);
    Task<SystemConfiguration> UpdateConfigAsync(string configKey, string newValue, string? description = null);
    Task<List<SystemConfiguration>> GetAllConfigsAsync();
}

public interface IAuctionBiddingRepository
{
    Task<AuctionSession?> GetSessionByIdAsync(Guid sessionId);
    Task<AuctionLot?> GetLotByIdAsync(Guid lotId);
    Task<EscrowWallet?> GetWalletByOwnerIdAsync(Guid ownerId);
    Task AddBidRecordAsync(BidRecord bidRecord);
    Task AddLotAndSessionAsync(AuctionLot lot, AiQualityPassport passport, AuctionSession? session);
    Task<List<object>> GetActiveSessionsOverviewAsync();
    Task SaveChangesWithTransactionAsync();
}