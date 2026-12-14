using AgroBid.Application.Interfaces;
using AgroBid.Application.Services;
using AgroBid.Domain.Common;
using AgroBid.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Controllers;

/// <summary>
/// Cổng điều phối Đơn vị Vận chuyển Xe lạnh (Logistics):
/// - Lấy danh sách đơn thu gom tại vườn (không tiết lộ mã QR bí mật)
/// - Nhập mã QR 2 phía từ Nhà vườn để đối chiếu và tất toán giải ngân.
/// </summary>
[ApiController]
[Route("api/v1/sessions")]
public class LogisticsHandoverController : ControllerBase
{
    private readonly AgroBidDbContext _dbContext;
    private readonly HandoverOrchestrationService _handoverService;
    private readonly IDistributedLockManager _lockManager;

    public LogisticsHandoverController(
        AgroBidDbContext dbContext,
        HandoverOrchestrationService handoverService,
        IDistributedLockManager lockManager)
    {
        _dbContext = dbContext;
        _handoverService = handoverService;
        _lockManager = lockManager;
    }

    [HttpGet("logistics-dispatch")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> GetLogisticsDispatchOrders()
    {
        var rows = await _dbContext.Database
            .SqlQueryRaw<LogisticsDispatchRowDto>(@"
                SELECT
                    s.Id AS SessionId,
                    l.Id AS LotId,
                    l.CropName,
                    l.EstimatedWeightKg,
                    l.HarvestLocationGeo,
                    l.RequiredColdTempCelsius,
                    s.CurrentHighestBid,
                    s.Status AS SessionStatus,
                    s.EndTimeUtc,
                    ISNULL(uf.FullName, N'Nhà vườn ĐBSCL') AS FarmerName,
                    ISNULL(uf.PhoneNumber, '') AS FarmerPhone,
                    ISNULL(ub.FullName, N'Thương lái') AS BuyerName,
                    ISNULL(ub.PhoneNumber, '') AS BuyerPhone,
                    ISNULL(h.IsFarmerConfirmed, CAST(0 AS BIT)) AS IsFarmerConfirmedHandover,
                    h.ConfirmedAtUtc,
                    h.SettledAtUtc,
                    h.SettlementScenario
                FROM dbo.AuctionSessions s
                INNER JOIN dbo.AuctionLots l ON s.LotId = l.Id
                LEFT JOIN dbo.Users uf ON l.FarmerId = uf.Id
                LEFT JOIN dbo.Users ub ON s.CurrentLeaderBuyerId = ub.Id
                LEFT JOIN dbo.HandoverQrCodes h ON s.Id = h.SessionId
                WHERE s.CurrentLeaderBuyerId IS NOT NULL
                  AND s.Status IN ('Completed', 'Settled')
                ORDER BY s.EndTimeUtc ASC")
            .ToListAsync();

        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);
        var result = rows.Select(r => new
        {
            r.SessionId,
            r.LotId,
            r.CropName,
            r.EstimatedWeightKg,
            r.HarvestLocationGeo,
            r.RequiredColdTempCelsius,
            r.CurrentHighestBid,
            r.SessionStatus,
            r.EndTimeUtc,
            r.FarmerName,
            r.FarmerPhone,
            r.BuyerName,
            r.BuyerPhone,
            r.IsFarmerConfirmedHandover,
            r.ConfirmedAtUtc,
            r.SettledAtUtc,
            r.SettlementScenario,
            Origin = metaMap.TryGetValue(r.LotId, out var m) && !string.IsNullOrWhiteSpace(m.CustomOrigin)
                ? m.CustomOrigin
                : "Đồng bằng sông Cửu Long"
        });

        return Ok(result);
    }

    [HttpPost("{sessionId:guid}/settle-qr")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> SettleSessionWithQr(Guid sessionId, [FromBody] HandoverQrRequestDto request)
    {
        try
        {
            // Khóa đồng thời chống bấm đúp quyết toán QR giải ngân trùng
            await using var handoverLock = await _lockManager.TryAcquireLockAsync($"lock:handover:{sessionId}", 3000)
                ?? throw new InvalidOperationException("Chuyến hàng này đang được đối chiếu quyết toán đồng thời. Vui lòng chờ giây lát.");

            var sessionInfo = await _dbContext.AuctionSessions
                .AsNoTracking()
                .Where(s => s.Id == sessionId)
                .Select(s => new { s.Id, s.LotId, s.Status })
                .FirstOrDefaultAsync();

            if (sessionInfo is null)
                return NotFound(new { Error = "Không tìm thấy phiên đấu giá." });

            if (sessionInfo.Status == AuctionSessionStatus.Settled)
                return BadRequest(new { Error = "Phiên đấu giá này đã hoàn tất bàn giao QR và quyết toán trước đó." });

            if (sessionInfo.Status != AuctionSessionStatus.Completed)
                return BadRequest(new { Error = "Phiên đấu giá chưa ở trạng thái Đã chốt phiên (Completed), không thể đối soát bàn giao QR." });

            var farmerId = await _dbContext.AuctionLots
                .AsNoTracking()
                .Where(l => l.Id == sessionInfo.LotId)
                .Select(l => l.FarmerId)
                .FirstOrDefaultAsync();

            if (farmerId != Guid.Empty)
            {
                await SessionSharedHelpers.EnsureWalletExistsInDbAsync(_dbContext, farmerId, 0m);
            }

            var storedQr = await _dbContext.Database
                .SqlQueryRaw<HandoverQrRowDto>(
                    @"SELECT SessionId, LotId, FarmerId, QrCode, IsFarmerConfirmed, ConfirmedAtUtc, ExpiresAtUtc, SettledAtUtc, SettlementScenario
                      FROM dbo.HandoverQrCodes WHERE SessionId = {0}",
                    sessionId)
                .FirstOrDefaultAsync();

            if (storedQr is null || !storedQr.IsFarmerConfirmed)
                return BadRequest(new { Error = "Nhà vườn chưa xác nhận sẵn sàng bàn giao và phát hành mã QR cho lô hàng này." });

            if (storedQr.ExpiresAtUtc.HasValue && storedQr.ExpiresAtUtc.Value <= DateTime.UtcNow)
                return BadRequest(new { Error = "Mã QR bàn giao đã hết hạn hiệu lực (quá 24 giờ). Vui lòng yêu cầu Nhà vườn tạo mã QR mới." });

            HandoverOrchestrationService.ValidateTwoPartyQrScan(
                request.QrCode ?? "",
                storedQr.QrCode,
                storedQr.IsFarmerConfirmed,
                storedQr.SettledAtUtc.HasValue);

            var verifiedRequest = request with { IsFarmerConfirmed = true };
            var result = await _handoverService.VerifyQrAndSettleSessionAsync(sessionId, verifiedRequest);

            await _dbContext.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.HandoverQrCodes
                SET SettledAtUtc = SYSUTCDATETIME(), SettlementScenario = {1}
                WHERE SessionId = {0} AND SettledAtUtc IS NULL",
                sessionId, result.ScenarioApplied);

            return Ok(result);
        }
        catch (Exception ex)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }
}
