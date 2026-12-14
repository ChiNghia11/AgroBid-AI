using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using AgroBid.Application.Interfaces;
using AgroBid.Domain.Common;
using AgroBid.Domain.Entities;
using AgroBid.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Infrastructure.Services;

public class SqlServerAuctionRepository : IAuctionBiddingRepository
{
    private readonly AgroBidDbContext _dbContext;

    public SqlServerAuctionRepository(AgroBidDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public Task<AuctionSession?> GetSessionByIdAsync(Guid sessionId) =>
        _dbContext.AuctionSessions.FirstOrDefaultAsync(s => s.Id == sessionId);

    public Task<AuctionLot?> GetLotByIdAsync(Guid lotId) =>
        _dbContext.AuctionLots.Include(l => l.QualityPassport).FirstOrDefaultAsync(l => l.Id == lotId);

    public Task<EscrowWallet?> GetWalletByOwnerIdAsync(Guid ownerId) =>
        _dbContext.EscrowWallets.FirstOrDefaultAsync(w => w.OwnerId == ownerId);

    public async Task AddBidRecordAsync(BidRecord bidRecord) =>
        await _dbContext.BidRecords.AddAsync(bidRecord);

    public async Task AddLotAndSessionAsync(AuctionLot lot, AiQualityPassport passport, AuctionSession? session)
    {
        await _dbContext.AuctionLots.AddAsync(lot);
        await _dbContext.AiQualityPassports.AddAsync(passport);
        if (session is not null)
        {
            await _dbContext.AuctionSessions.AddAsync(session);
        }
    }

    public async Task<List<object>> GetActiveSessionsOverviewAsync()
    {
        var utcNow = DateTime.UtcNow;
        var query = from s in _dbContext.AuctionSessions.AsNoTracking()
                    join l in _dbContext.AuctionLots.AsNoTracking() on s.LotId equals l.Id
                    join p in _dbContext.AiQualityPassports.AsNoTracking() on l.Id equals p.LotId into pj
                    from passport in pj.DefaultIfEmpty()
                    where (s.Status == AuctionSessionStatus.LiveBidding || s.Status == AuctionSessionStatus.SoftCloseExtended)
                          && s.EndTimeUtc > utcNow
                    orderby s.EndTimeUtc ascending
                    select new
                    {
                        SessionId = s.Id,
                        LotId = l.Id,
                        CropName = l.CropName,
                        EstimatedWeightKg = l.EstimatedWeightKg,
                        HarvestLocationGeo = l.HarvestLocationGeo,
                        RequiredColdTempCelsius = l.RequiredColdTempCelsius,
                        AiGrade = passport != null ? passport.AssignedGrade.ToString() : "Unverified",
                        AiConfidenceScore = passport != null ? passport.ConfidenceScore : 0m,
                        UniformityRatio = passport != null ? passport.UniformityRatio : 0m,
                        DefectRate = passport != null ? passport.DefectRate : 0m,
                        BoundingBoxImageUrl = passport != null ? passport.BoundingBoxImageUrl : "",
                        FloorPrice = s.FloorPrice,
                        MinStepPrice = s.MinStepPrice,
                        CurrentHighestBid = s.CurrentHighestBid,
                        CurrentLeaderBuyerId = s.CurrentLeaderBuyerId,
                        EndTimeUtc = s.EndTimeUtc,
                        SoftCloseExtensionCount = s.SoftCloseExtensionCount,
                        Status = s.Status.ToString()
                    };

        return await query.Cast<object>().ToListAsync();
    }

    public async Task SaveChangesWithTransactionAsync()
    {
        await using var transaction = await _dbContext.Database.BeginTransactionAsync();
        try
        {
            await _dbContext.SaveChangesAsync();
            await transaction.CommitAsync();
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }
}

public class FastApiVisionGradingClient(HttpClient httpClient) : IAiVisionGradingClient
{
    private sealed record FastApiResponse(
        [property: JsonPropertyName("assigned_grade")] string AssignedGrade,
        [property: JsonPropertyName("confidence_score")] decimal ConfidenceScore,
        [property: JsonPropertyName("uniformity_ratio")] decimal UniformityRatio,
        [property: JsonPropertyName("defect_rate")] decimal DefectRate,
        [property: JsonPropertyName("bounding_box_image_url")] string BoundingBoxImageUrl,
        [property: JsonPropertyName("suggested_floor_price")] decimal SuggestedFloorPrice,
        [property: JsonPropertyName("recommended_step_price")] decimal RecommendedStepPrice,
        [property: JsonPropertyName("br01_gate_status")] string Br01GateStatus,
        [property: JsonPropertyName("ai_explanation")] string AiExplanation);

    public async Task<AiVisionGradingResultDto> InspectCropLotAsync(
        string cropName,
        decimal estimatedWeightKg,
        string imageUrlOrName)
    {
        var payload = new
        {
            crop_name = cropName,
            estimated_weight_kg = estimatedWeightKg,
            image_url_or_name = imageUrlOrName
        };

        var response = await httpClient.PostAsJsonAsync("/ai/v1/inspect-lot", payload);
        response.EnsureSuccessStatusCode();

        var data = await response.Content.ReadFromJsonAsync<FastApiResponse>()
            ?? throw new InvalidOperationException("Không nhận được phản hồi hợp lệ từ Microservice AI.");

        return new AiVisionGradingResultDto(
            data.AssignedGrade,
            data.ConfidenceScore,
            data.UniformityRatio,
            data.DefectRate,
            data.BoundingBoxImageUrl,
            data.SuggestedFloorPrice,
            data.RecommendedStepPrice,
            data.Br01GateStatus,
            data.AiExplanation);
    }
}

public class LocalDistributedLockManager : IDistributedLockManager
{
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> Locks = new();

    public async Task<IAsyncDisposable?> TryAcquireLockAsync(string resourceKey, int ttlMilliseconds = 2000)
    {
        var semaphore = Locks.GetOrAdd(resourceKey, _ => new SemaphoreSlim(1, 1));
        if (await semaphore.WaitAsync(ttlMilliseconds))
        {
            return new LockReleaser(semaphore);
        }
        return null;
    }

    private sealed class LockReleaser(SemaphoreSlim semaphore) : IAsyncDisposable
    {
        public ValueTask DisposeAsync()
        {
            semaphore.Release();
            return ValueTask.CompletedTask;
        }
    }
}