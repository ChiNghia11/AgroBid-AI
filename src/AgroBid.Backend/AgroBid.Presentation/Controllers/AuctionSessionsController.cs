using System.Text.Json;
using AgroBid.Application.Interfaces;
using AgroBid.Application.Services;
using AgroBid.Infrastructure.Persistence;
using AgroBid.Presentation.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Controllers;

/// <summary>
/// Quản lý Chợ đấu giá trực tiếp (xem phiên công khai, đặt giá khóa cọc 10%, lịch sử phiên đã tham gia của Thương lái và số dư ví cơ bản).
/// </summary>
[ApiController]
[Route("api/v1/sessions")]
public class AuctionSessionsController : ControllerBase
{
    private readonly AgroBidDbContext _dbContext;
    private readonly IAuctionBiddingRepository _repository;
    private readonly LiveBiddingAppService _biddingService;

    public AuctionSessionsController(
        AgroBidDbContext dbContext,
        IAuctionBiddingRepository repository,
        LiveBiddingAppService biddingService)
    {
        _dbContext = dbContext;
        _repository = repository;
        _biddingService = biddingService;
    }

    [HttpGet("active")]
    [AllowAnonymous]
    public async Task<IActionResult> GetActiveSessions()
    {
        Response.Headers["X-Server-Time-Utc"] = DateTime.UtcNow.ToString("O");
        var sessions = await _repository.GetActiveSessionsOverviewAsync();
        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);
        var realBidCounts = await _dbContext.BidRecords
            .AsNoTracking()
            .GroupBy(b => b.SessionId)
            .Select(g => new { SessionId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.SessionId, x => x.Count);

        static Guid SafeGuid(JsonElement el, string propName) =>
            el.TryGetProperty(propName, out var p) && p.ValueKind == JsonValueKind.String && Guid.TryParse(p.GetString(), out var g) ? g : Guid.Empty;

        static Guid? SafeNullableGuid(JsonElement el, string propName) =>
            el.TryGetProperty(propName, out var p) && p.ValueKind == JsonValueKind.String && Guid.TryParse(p.GetString(), out var g) ? g : null;

        static decimal SafeDecimal(JsonElement el, string propName, decimal def = 0m) =>
            el.TryGetProperty(propName, out var p) && p.ValueKind == JsonValueKind.Number && p.TryGetDecimal(out var d) ? d : def;

        static int SafeInt(JsonElement el, string propName, int def = 0) =>
            el.TryGetProperty(propName, out var p) && p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out var i) ? i : def;

        static string SafeString(JsonElement el, string propName, string def = "") =>
            el.TryGetProperty(propName, out var p) && p.ValueKind != JsonValueKind.Null && p.ValueKind != JsonValueKind.Undefined ? p.ToString() : def;

        static DateTime SafeDateTime(JsonElement el, string propName) =>
            el.TryGetProperty(propName, out var p) && p.ValueKind == JsonValueKind.String && p.TryGetDateTime(out var dt) ? dt : DateTime.UtcNow.AddMinutes(45);

        var enriched = sessions.Select(s =>
        {
            var el = JsonSerializer.SerializeToElement(s);
            var sessionId = SafeGuid(el, "SessionId");
            if (sessionId == Guid.Empty) sessionId = SafeGuid(el, "Id");
            var lotId = SafeGuid(el, "LotId");
            var leaderId = SafeNullableGuid(el, "LeaderBuyerId") ?? SafeNullableGuid(el, "CurrentLeaderBuyerId");

            List<string> resolvedImages = new();
            string? resolvedOrigin = null;
            int bidCount = realBidCounts.GetValueOrDefault(sessionId, 0);

            if (metaMap.TryGetValue(lotId, out var dbMeta))
            {
                resolvedOrigin = dbMeta.CustomOrigin;
                if (!string.IsNullOrWhiteSpace(dbMeta.ImagesJson))
                {
                    try { resolvedImages = JsonSerializer.Deserialize<List<string>>(dbMeta.ImagesJson) ?? new List<string>(); }
                    catch { }
                }
            }

            if (resolvedImages.Count == 0)
            {
                if (SessionSharedHelpers.SessionImagesStore.TryGetValue(sessionId, out var sImgs)) resolvedImages = sImgs;
                else if (SessionSharedHelpers.LotImagesStore.TryGetValue(lotId, out var lImgs)) resolvedImages = lImgs;
            }

            if (string.IsNullOrWhiteSpace(resolvedOrigin))
            {
                if (SessionSharedHelpers.SessionOriginStore.TryGetValue(sessionId, out var sOrig)) resolvedOrigin = sOrig;
                else if (SessionSharedHelpers.LotOriginStore.TryGetValue(lotId, out var lOrig)) resolvedOrigin = lOrig;
            }

            return new
            {
                SessionId = sessionId,
                LotId = lotId,
                CropName = SafeString(el, "CropName", "Sầu riêng Ri6"),
                EstimatedWeightKg = SafeDecimal(el, "EstimatedWeightKg", 1000m),
                RequiredColdTempCelsius = SafeDecimal(el, "RequiredColdTempCelsius", 12.5m),
                FloorPrice = SafeDecimal(el, "FloorPrice", 0m),
                MinStepPrice = SafeDecimal(el, "MinStepPrice", 200000m),
                CurrentHighestBid = SafeDecimal(el, "CurrentHighestBid", 0m),
                LeaderBuyerId = leaderId,
                AiGrade = SafeString(el, "AiGrade", "GradeA_Premium"),
                AiConfidenceScore = SafeDecimal(el, "AiConfidenceScore", 92.0m),
                UniformityRatio = SafeDecimal(el, "UniformityRatio", 94.0m),
                DefectRate = SafeDecimal(el, "DefectRate", 2.0m),
                BoundingBoxImageUrl = SafeString(el, "BoundingBoxImageUrl", ""),
                EndTimeUtc = SafeDateTime(el, "EndTimeUtc"),
                SoftCloseExtensionCount = SafeInt(el, "SoftCloseExtensionCount", 0),
                Status = SafeString(el, "Status", "LiveBidding"),
                BidCount = bidCount,
                UploadedImages = resolvedImages,
                CustomOrigin = resolvedOrigin
            };
        });

        return Ok(enriched);
    }

    [HttpGet("{sessionId:guid}")]
    [AllowAnonymous]
    public async Task<IActionResult> GetSessionDetail(Guid sessionId)
    {
        var session = await _dbContext.AuctionSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sessionId);
        if (session is null)
            return NotFound(new { Error = "Không tìm thấy phiên đấu giá." });

        var lot = await _dbContext.AuctionLots.AsNoTracking().FirstOrDefaultAsync(l => l.Id == session.LotId);
        var passport = await _dbContext.AiQualityPassports.AsNoTracking().FirstOrDefaultAsync(p => p.LotId == session.LotId);
        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);

        List<string> resolvedImages = new();
        string? resolvedOrigin = null;
        int bidCount = 0;

        if (metaMap.TryGetValue(session.LotId, out var dbMeta))
        {
            resolvedOrigin = dbMeta.CustomOrigin;
            bidCount = dbMeta.BidCount;
            if (!string.IsNullOrWhiteSpace(dbMeta.ImagesJson))
            {
                try { resolvedImages = JsonSerializer.Deserialize<List<string>>(dbMeta.ImagesJson) ?? new List<string>(); }
                catch { }
            }
        }
        if (resolvedImages.Count == 0)
        {
            if (SessionSharedHelpers.SessionImagesStore.TryGetValue(sessionId, out var sImgs)) resolvedImages = sImgs;
            else if (SessionSharedHelpers.LotImagesStore.TryGetValue(session.LotId, out var lImgs)) resolvedImages = lImgs;
        }
        if (string.IsNullOrWhiteSpace(resolvedOrigin))
        {
            if (SessionSharedHelpers.SessionOriginStore.TryGetValue(sessionId, out var sOrig)) resolvedOrigin = sOrig;
            else if (SessionSharedHelpers.LotOriginStore.TryGetValue(session.LotId, out var lOrig)) resolvedOrigin = lOrig;
        }

        var isAdmin = User.IsInRole("Admin");
        var currentUserId = User.GetUserId();

        string FormatBidderDisplay(Guid buyerId, string? realFullName)
        {
            if (isAdmin && !string.IsNullOrWhiteSpace(realFullName))
                return realFullName;
            var alias = SessionSharedHelpers.MaskBuyerAlias(buyerId);
            if (currentUserId != Guid.Empty && currentUserId == buyerId)
                return $"Bạn ({alias})";
            return alias;
        }

        var rawBidHistory = await _dbContext.Database
            .SqlQueryRaw<BidHistoryRowDto>(@"
                SELECT TOP 30
                    b.Id,
                    b.SessionId,
                    b.BuyerId,
                    ISNULL(u.FullName, N'') AS BuyerName,
                    b.BidAmount,
                    b.LockedDepositAmount,
                    b.TriggeredSoftClose,
                    b.PlacedAtUtc
                FROM dbo.BidRecords b
                LEFT JOIN dbo.Users u ON b.BuyerId = u.Id
                WHERE b.SessionId = {0}
                ORDER BY b.PlacedAtUtc DESC",
                sessionId)
            .ToListAsync();

        var bidHistory = rawBidHistory.Select(b => b with
        {
            BuyerName = FormatBidderDisplay(b.BuyerId, b.BuyerName)
        }).ToList();

        string? leaderBuyerName = null;
        if (session.CurrentLeaderBuyerId.HasValue)
        {
            string? realLeaderName = null;
            if (isAdmin)
            {
                var leaderUser = await _dbContext.Database
                    .SqlQueryRaw<UserDto>(
                        "SELECT Id, FullName, PhoneNumber, Email, Role, ReputationScore FROM dbo.Users WHERE Id = {0}",
                        session.CurrentLeaderBuyerId.Value)
                    .FirstOrDefaultAsync();
                realLeaderName = leaderUser?.FullName;
            }
            leaderBuyerName = FormatBidderDisplay(session.CurrentLeaderBuyerId.Value, realLeaderName);
        }

        var serverNowUtc = DateTime.UtcNow;
        Response.Headers["X-Server-Time-Utc"] = serverNowUtc.ToString("O");

        return Ok(new
        {
            SessionId = session.Id,
            LotId = session.LotId,
            FarmerId = lot?.FarmerId,
            CropName = lot?.CropName ?? "Nông sản ĐBSCL",
            EstimatedWeightKg = lot?.EstimatedWeightKg ?? 1000m,
            RequiredColdTempCelsius = lot?.RequiredColdTempCelsius ?? 12.5m,
            HarvestLocationGeo = lot?.HarvestLocationGeo ?? "10.0084,105.6725",
            SafeExpirationUtc = lot?.SafeExpirationUtc,
            FloorPrice = session.FloorPrice,
            MinStepPrice = session.MinStepPrice,
            CurrentHighestBid = session.CurrentHighestBid,
            LeaderBuyerId = session.CurrentLeaderBuyerId,
            LeaderBuyerName = leaderBuyerName,
            AiGrade = passport?.AssignedGrade.ToString() ?? "Unverified",
            AiConfidenceScore = passport?.ConfidenceScore ?? 0m,
            UniformityRatio = passport?.UniformityRatio ?? 0m,
            DefectRate = passport?.DefectRate ?? 0m,
            BoundingBoxImageUrl = passport?.BoundingBoxImageUrl ?? "",
            SuggestedFloorPrice = passport?.SuggestedFloorPrice ?? session.FloorPrice,
            StartTimeUtc = session.StartTimeUtc,
            EndTimeUtc = session.EndTimeUtc,
            ServerTimeUtc = serverNowUtc,
            SoftCloseExtensionCount = session.SoftCloseExtensionCount,
            Status = session.Status.ToString(),
            BidCount = Math.Max(bidCount, bidHistory.Count),
            UploadedImages = resolvedImages,
            CustomOrigin = resolvedOrigin,
            BidHistory = bidHistory
        });
    }

    [HttpGet("{sessionId:guid}/bids")]
    [AllowAnonymous]
    public async Task<IActionResult> GetSessionBids(Guid sessionId)
    {
        var isAdmin = User.IsInRole("Admin");
        var currentUserId = User.GetUserId();

        var rawBidHistory = await _dbContext.Database
            .SqlQueryRaw<BidHistoryRowDto>(@"
                SELECT TOP 50
                    b.Id,
                    b.SessionId,
                    b.BuyerId,
                    ISNULL(u.FullName, N'') AS BuyerName,
                    b.BidAmount,
                    b.LockedDepositAmount,
                    b.TriggeredSoftClose,
                    b.PlacedAtUtc
                FROM dbo.BidRecords b
                LEFT JOIN dbo.Users u ON b.BuyerId = u.Id
                WHERE b.SessionId = {0}
                ORDER BY b.PlacedAtUtc DESC",
                sessionId)
            .ToListAsync();

        var masked = rawBidHistory.Select(b => b with
        {
            BuyerName = isAdmin && !string.IsNullOrWhiteSpace(b.BuyerName)
                ? b.BuyerName
                : (currentUserId != Guid.Empty && currentUserId == b.BuyerId
                    ? $"Bạn ({SessionSharedHelpers.MaskBuyerAlias(b.BuyerId)})"
                    : SessionSharedHelpers.MaskBuyerAlias(b.BuyerId))
        }).ToList();

        return Ok(masked);
    }

    [HttpPost("{sessionId:guid}/bids")]
    [Authorize(Roles = "Buyer")]
    [EnableRateLimiting("bid-policy")]
    public async Task<IActionResult> PlaceBid(Guid sessionId, [FromBody] PlaceBidRequestDto request)
    {
        try
        {
            // Chống IDOR: luôn lấy BuyerId và Role từ JWT claim đã xác thực
            var authenticatedBuyerId = User.GetUserId();
            if (authenticatedBuyerId == Guid.Empty)
                return Unauthorized(new { Error = "Phiên đăng nhập không hợp lệ." });

            await SessionSharedHelpers.EnsureWalletExistsInDbAsync(_dbContext, authenticatedBuyerId, 0m);

            // TUYỆT ĐỐI KHÔNG đọc tracked entity AuctionSession trước khi vào vùng khóa DistributedLock trong LiveBiddingAppService
            // để tránh EF Core Change Tracker giữ bản cũ (stale cache) gây Race Condition khi nhiều lệnh đặt giá đến cùng lúc.
            var safeBidRequest = new PlaceBidRequestDto(authenticatedBuyerId, request.BidAmount, "Buyer");
            var result = await _biddingService.PlaceRealTimeBidAsync(sessionId, safeBidRequest);

            await _dbContext.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.LotCustomMetadata
                SET BidCount = BidCount + 1, UpdatedAtUtc = SYSUTCDATETIME()
                WHERE LotId = (SELECT TOP 1 LotId FROM dbo.AuctionSessions WHERE Id = {0})",
                sessionId);

            return Ok(result);
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { Error = ex.Message });
        }
        catch (Exception ex)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }

    [HttpGet("my-bids")]
    [Authorize(Roles = "Buyer")]
    public async Task<IActionResult> GetBuyerOwnBids()
    {
        var buyerId = User.GetUserId();

        var rows = await _dbContext.Database
            .SqlQueryRaw<BuyerBidSummaryRowDto>(@"
                SELECT
                    s.Id AS SessionId,
                    s.LotId,
                    l.CropName,
                    l.EstimatedWeightKg,
                    s.FloorPrice,
                    s.CurrentHighestBid,
                    s.CurrentLeaderBuyerId,
                    MAX(b.BidAmount) AS MyHighestBid,
                    COUNT(b.Id) AS MyBidCount,
                    s.Status,
                    s.EndTimeUtc,
                    MAX(b.PlacedAtUtc) AS LastBidAtUtc
                FROM dbo.BidRecords b
                INNER JOIN dbo.AuctionSessions s ON b.SessionId = s.Id
                INNER JOIN dbo.AuctionLots l ON s.LotId = l.Id
                WHERE b.BuyerId = {0}
                GROUP BY s.Id, s.LotId, l.CropName, l.EstimatedWeightKg, s.FloorPrice,
                         s.CurrentHighestBid, s.CurrentLeaderBuyerId, s.Status, s.EndTimeUtc
                ORDER BY MAX(b.PlacedAtUtc) DESC",
                buyerId)
            .ToListAsync();

        var mapped = rows.Select(r => new
        {
            r.SessionId,
            r.LotId,
            r.CropName,
            r.EstimatedWeightKg,
            r.FloorPrice,
            r.CurrentHighestBid,
            r.MyHighestBid,
            r.MyBidCount,
            IsLeading = r.CurrentLeaderBuyerId.HasValue && r.CurrentLeaderBuyerId.Value == buyerId,
            r.Status,
            r.EndTimeUtc,
            r.LastBidAtUtc
        });

        return Ok(mapped);
    }

    [HttpGet("wallet/{userId:guid}")]
    [Authorize(Roles = "Buyer,Farmer,Admin")]
    public async Task<IActionResult> GetUserWallet(Guid userId)
    {
        if (!User.IsInRole("Admin") && User.GetUserId() != userId)
            return Forbid();

        await SessionSharedHelpers.EnsureWalletExistsInDbAsync(_dbContext, userId, 0m);

        var wallet = await _dbContext.Database
            .SqlQueryRaw<WalletRowDto>(
                "SELECT Id, OwnerId, AvailableBalance, LockedBalance FROM dbo.EscrowWallets WHERE OwnerId = {0}",
                userId)
            .FirstOrDefaultAsync();

        return Ok(new
        {
            OwnerId = userId,
            AvailableBalance = wallet?.AvailableBalance ?? 0m,
            LockedBalance = wallet?.LockedBalance ?? 0m
        });
    }

    [HttpPost("wallet/{userId:guid}/deposit")]
    [Authorize(Roles = "Buyer,Farmer")]
    public async Task<IActionResult> DepositToWallet(Guid userId, [FromBody] WalletTxRequest req)
    {
        if (User.GetUserId() != userId)
            return Forbid();

        if (req.Amount <= 0)
            return BadRequest(new { Error = "Số tiền nạp phải lớn hơn 0." });

        await SessionSharedHelpers.EnsureWalletExistsInDbAsync(_dbContext, userId, 0m);

        await _dbContext.Database.ExecuteSqlRawAsync(
            "UPDATE dbo.EscrowWallets SET AvailableBalance = AvailableBalance + {0}, UpdatedAtUtc = SYSUTCDATETIME() WHERE OwnerId = {1}",
            req.Amount, userId);

        var updated = await _dbContext.Database
            .SqlQueryRaw<WalletRowDto>(
                "SELECT Id, OwnerId, AvailableBalance, LockedBalance FROM dbo.EscrowWallets WHERE OwnerId = {0}",
                userId)
            .FirstAsync();

        return Ok(new
        {
            AvailableBalance = updated.AvailableBalance,
            LockedBalance = updated.LockedBalance,
            Message = $"Đã nạp thành công {req.Amount:N0} VNĐ vào ví."
        });
    }

    [HttpPost("wallet/{userId:guid}/withdraw")]
    [Authorize(Roles = "Buyer,Farmer")]
    public async Task<IActionResult> WithdrawFromWallet(Guid userId, [FromBody] WalletTxRequest req)
    {
        if (User.GetUserId() != userId)
            return Forbid();

        await SessionSharedHelpers.EnsureWalletExistsInDbAsync(_dbContext, userId, 0m);

        var wallet = await _dbContext.Database
            .SqlQueryRaw<WalletRowDto>(
                "SELECT Id, OwnerId, AvailableBalance, LockedBalance FROM dbo.EscrowWallets WHERE OwnerId = {0}",
                userId)
            .FirstOrDefaultAsync();

        if (wallet is null || wallet.AvailableBalance < req.Amount || req.Amount <= 0)
            return BadRequest(new { Error = "Số dư khả dụng không đủ để thực hiện lệnh rút tiền." });

        await _dbContext.Database.ExecuteSqlRawAsync(
            "UPDATE dbo.EscrowWallets SET AvailableBalance = AvailableBalance - {0}, UpdatedAtUtc = SYSUTCDATETIME() WHERE OwnerId = {1}",
            req.Amount, userId);

        var updated = await _dbContext.Database
            .SqlQueryRaw<WalletRowDto>(
                "SELECT Id, OwnerId, AvailableBalance, LockedBalance FROM dbo.EscrowWallets WHERE OwnerId = {0}",
                userId)
            .FirstAsync();

        return Ok(new
        {
            AvailableBalance = updated.AvailableBalance,
            LockedBalance = updated.LockedBalance,
            Message = $"Đã chuyển {req.Amount:N0} VNĐ về tài khoản ngân hàng liên kết."
        });
    }

    [HttpGet("wallets-summary")]
    [Authorize(Roles = "Admin")]
    public IActionResult GetWalletsSummary()
    {
        return Ok(new { FarmerAvailable = 0m, BuyerAvailable = 0m, BuyerLocked = 0m });
    }
}
