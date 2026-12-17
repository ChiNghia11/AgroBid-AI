using System.Text.Json;
using System.Text.Json.Nodes;
using AgroBid.Application.Interfaces;
using AgroBid.Application.Services;
using AgroBid.Domain.Common;
using AgroBid.Domain.Entities;
using AgroBid.Infrastructure.Persistence;
using AgroBid.Presentation.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Controllers;

public sealed record CreateColdChainTripRequest(
    List<Guid> LotIds,
    string VehiclePlateNumber,
    decimal? MaxWeightKg = null,
    decimal? InitialTempCelsius = null,
    string? DepotName = null,
    double? DepotLat = null,
    double? DepotLng = null);

public sealed record UpdateColdChainTripStatusRequest(string Status);

public sealed record RecordColdChainTemperatureRequest(
    decimal TemperatureCelsius,
    string? Note = null);

internal sealed record ColdChainIntRow(int Value);
internal sealed record ColdChainDecimalRow(decimal Value);

internal sealed record LotDispatchOwnershipRow(
    Guid LotId,
    Guid FarmerId,
    Guid? DispatchId,
    Guid? DispatchOwnerId,
    string? DispatchStatus);

internal sealed record ColdChainDispatchDbRow(
    Guid Id,
    Guid LogisticsProviderId,
    string VehiclePlateNumber,
    decimal TargetTempCelsius,
    decimal CurrentMeasuredTemp,
    string? OptimizedRouteGeoJson,
    string DispatchStatus,
    DateTime CreatedAtUtc);

/// <summary>
/// Cổng điều phối Đơn vị Vận chuyển Xe lạnh (Logistics):
/// - Lấy danh sách đơn thu gom tại vườn (không tiết lộ mã QR bí mật)
/// - Nhập mã QR 2 phía từ Nhà vườn để đối chiếu và tất toán giải ngân
/// - Gợi ý gom cụm đơn &amp; quản lý chuyến xe lạnh ghép tuyến (OSRM đường bộ / Fallback Haversine + 2-Opt).
/// </summary>
[ApiController]
[Route("api/v1/sessions")]
public class LogisticsHandoverController : ControllerBase
{
    private const int MaxLotsPerTrip = 25;
    private const int LockWaitMs = 3000;

    private readonly AgroBidDbContext _dbContext;
    private readonly HandoverOrchestrationService _handoverService;
    private readonly IDistributedLockManager _lockManager;
    private readonly ColdChainDispatchPlanner _planner;

    public LogisticsHandoverController(
        AgroBidDbContext dbContext,
        HandoverOrchestrationService handoverService,
        IDistributedLockManager lockManager,
        ColdChainDispatchPlanner planner)
    {
        _dbContext = dbContext;
        _handoverService = handoverService;
        _lockManager = lockManager;
        _planner = planner;
    }

    [HttpGet("logistics-dispatch")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> GetLogisticsDispatchOrders()
    {
        var currentUserId = User.GetUserId();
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
                    h.SettlementScenario,
                    l.DispatchId,
                    d.DispatchStatus,
                    d.VehiclePlateNumber,
                    d.LogisticsProviderId AS DispatchOwnerId
                FROM dbo.AuctionSessions s
                INNER JOIN dbo.AuctionLots l ON s.LotId = l.Id
                LEFT JOIN dbo.Users uf ON l.FarmerId = uf.Id
                LEFT JOIN dbo.Users ub ON s.CurrentLeaderBuyerId = ub.Id
                LEFT JOIN dbo.HandoverQrCodes h ON s.Id = h.SessionId
                LEFT JOIN dbo.ColdChainDispatches d ON l.DispatchId = d.Id
                WHERE s.CurrentLeaderBuyerId IS NOT NULL
                  AND s.Status IN ('Completed', 'Settled')
                ORDER BY s.EndTimeUtc ASC")
            .ToListAsync();

        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);
        var result = rows.Select(r =>
        {
            var isAssignedToMe = r.DispatchId.HasValue && r.DispatchOwnerId.HasValue && r.DispatchOwnerId.Value == currentUserId;
            var isAssignedToOther = r.DispatchId.HasValue && (!r.DispatchOwnerId.HasValue || r.DispatchOwnerId.Value != currentUserId);
            return new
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
                r.DispatchId,
                r.DispatchStatus,
                r.VehiclePlateNumber,
                IsAssignedToMe = isAssignedToMe,
                IsAssignedToOther = isAssignedToOther,
                Origin = metaMap.TryGetValue(r.LotId, out var m) && !string.IsNullOrWhiteSpace(m.CustomOrigin)
                    ? m.CustomOrigin
                    : "Đồng bằng sông Cửu Long"
            };
        });

        return Ok(result);
    }

    /// <summary>
    /// UC3.1: Gợi ý gom cụm đơn Completed chưa ghép chuyến bằng Haversine + 2-Opt (không gọi OSRM tuần tự để đảm bảo &lt; 50ms).
    /// </summary>
    [HttpGet("logistics-dispatch/suggestions")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> GetColdChainSuggestions(
        [FromQuery] decimal? maxWeightKg = null,
        [FromQuery] double? depotLat = null,
        [FromQuery] double? depotLng = null,
        [FromQuery] string? depotName = null)
    {
        try
        {
            var capacity = maxWeightKg ?? ColdChainDispatch.DefaultMaxCapacityKg;
            if (capacity < ColdChainDispatch.MinCapacityKg || capacity > ColdChainDispatch.MaxCapacityLimitKg)
            {
                return BadRequest(new
                {
                    Error = $"Tải trọng xe lạnh phải nằm trong khoảng {ColdChainDispatch.MinCapacityKg:N0} – {ColdChainDispatch.MaxCapacityLimitKg:N0} kg."
                });
            }

            var depot = ResolveDepot(depotName, depotLat, depotLng);
            var candidates = await LoadEligibleUnassignedCandidatesAsync();
            var plan = _planner.SuggestClusters(candidates, capacity, depot);
            return Ok(plan);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }

    /// <summary>
    /// UC3.2: Lấy danh sách chuyến xe lạnh ghép tuyến thuộc đơn vị vận chuyển hiện tại.
    /// </summary>
    [HttpGet("logistics-dispatch/trips")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> GetMyColdChainTrips()
    {
        var currentUserId = User.GetUserId();
        if (currentUserId == Guid.Empty)
            return Unauthorized(new { Error = "Không xác định được tài khoản đơn vị vận chuyển." });

        var trips = await _dbContext.Database
            .SqlQueryRaw<ColdChainDispatchDbRow>(@"
                SELECT
                    Id,
                    LogisticsProviderId,
                    VehiclePlateNumber,
                    TargetTempCelsius,
                    CurrentMeasuredTemp,
                    OptimizedRouteGeoJson,
                    DispatchStatus,
                    CreatedAtUtc
                FROM dbo.ColdChainDispatches
                WHERE LogisticsProviderId = {0}
                ORDER BY
                    CASE DispatchStatus
                        WHEN 'InTransit' THEN 0
                        WHEN 'Scheduled' THEN 1
                        ELSE 2
                    END,
                    CreatedAtUtc DESC",
                currentUserId)
            .ToListAsync();

        if (trips.Count == 0)
            return Ok(Array.Empty<object>());

        var linkedLots = await LoadLotsByDispatchOwnerAsync(currentUserId);
        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);
        var lotsByTrip = linkedLots
            .Where(l => l.DispatchId.HasValue)
            .GroupBy(l => l.DispatchId!.Value)
            .ToDictionary(g => g.Key, g => g.ToList());

        var payload = trips.Select(trip =>
        {
            var tripLots = lotsByTrip.TryGetValue(trip.Id, out var list) ? list : [];
            return BuildTripResponseDto(trip, tripLots, metaMap);
        });

        return Ok(payload);
    }

    /// <summary>
    /// UC3.2: Tạo chuyến xe lạnh ghép tuyến mới.
    /// - Gọi OSRM (timeout cứng 2,5s, fallback Haversine + 2-Opt) TRƯỚC khi lấy khóa phân tán và mở SQL Transaction.
    /// - Khóa IDistributedLockManager theo lotId sắp xếp tăng dần để chống deadlock.
    /// - Cập nhật nguyên tử WHERE Id = @lotId AND DispatchId IS NULL để chống 2 tài xế giật chung 1 đơn.
    /// </summary>
    [HttpPost("logistics-dispatch/trips")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> CreateColdChainTrip(
        [FromBody] CreateColdChainTripRequest request,
        CancellationToken cancellationToken)
    {
        var currentUserId = User.GetUserId();
        if (currentUserId == Guid.Empty)
            return Unauthorized(new { Error = "Không xác định được tài khoản đơn vị vận chuyển." });

        if (request.LotIds is null || request.LotIds.Count == 0)
            return BadRequest(new { Error = "Vui lòng chọn ít nhất 1 lô hàng ở trạng thái Đã chốt phiên (Completed) để lập chuyến." });

        var distinctLotIds = request.LotIds
            .Where(id => id != Guid.Empty)
            .Distinct()
            .OrderBy(id => id.ToString("N"), StringComparer.Ordinal)
            .ToList();

        if (distinctLotIds.Count == 0)
            return BadRequest(new { Error = "Danh sách mã lô hàng không hợp lệ." });

        if (distinctLotIds.Count > MaxLotsPerTrip)
            return BadRequest(new { Error = $"Mỗi chuyến xe lạnh chỉ hỗ trợ tối đa {MaxLotsPerTrip} lô hàng." });

        DepotInfo depot;
        ColdChainDispatch dispatch;
        try
        {
            depot = ResolveDepot(request.DepotName, request.DepotLat, request.DepotLng);
            var capacity = request.MaxWeightKg ?? ColdChainDispatch.DefaultMaxCapacityKg;
            dispatch = new ColdChainDispatch(
                logisticsProviderId: currentUserId,
                vehiclePlateNumber: request.VehiclePlateNumber,
                maxCapacityKg: capacity,
                initialTempCelsius: request.InitialTempCelsius);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { Error = ex.Message });
        }

        // Bước 1: Đọc trước thông tin lô (chưa giữ khóa/transaction) để validate nghiệp vụ và tính tuyến OSRM
        var selectedRows = await LoadLotsByIdsAsync(distinctLotIds);
        if (selectedRows.Count != distinctLotIds.Count)
            return BadRequest(new { Error = "Một hoặc nhiều lô hàng được chọn không tồn tại trong hệ thống." });

        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);
        var candidates = new List<ColdChainLotCandidate>(selectedRows.Count);

        foreach (var row in selectedRows)
        {
            if (row.DispatchId.HasValue)
            {
                return Conflict(new
                {
                    Error = $"Lô '{row.CropName}' đã được gán vào chuyến xe khác ({row.VehiclePlateNumber ?? row.DispatchId.Value.ToString()[..8]})."
                });
            }

            if (!string.Equals(row.SessionStatus, "Completed", StringComparison.OrdinalIgnoreCase) || row.SettledAtUtc.HasValue)
            {
                return BadRequest(new
                {
                    Error = $"Lô '{row.CropName}' hiện ở trạng thái '{row.SessionStatus}', chỉ được ghép các đơn đã chốt phiên (Completed) và chưa bàn giao QR."
                });
            }

            if (!GeoCoordinate.TryParse(row.HarvestLocationGeo, out _))
            {
                return BadRequest(new
                {
                    Error = $"Lô '{row.CropName}' không có tọa độ GPS hợp lệ ('{row.HarvestLocationGeo}')."
                });
            }

            try
            {
                dispatch.AddCompatibleLotSpec(row.RequiredColdTempCelsius, row.EstimatedWeightKg, row.CropName);
            }
            catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
            {
                return BadRequest(new { Error = ex.Message });
            }

            var origin = metaMap.TryGetValue(row.LotId, out var m) && !string.IsNullOrWhiteSpace(m.CustomOrigin)
                ? m.CustomOrigin
                : "Đồng bằng sông Cửu Long";

            candidates.Add(new ColdChainLotCandidate(
                SessionId: row.SessionId,
                LotId: row.LotId,
                CropName: row.CropName,
                EstimatedWeightKg: row.EstimatedWeightKg,
                RequiredColdTempCelsius: row.RequiredColdTempCelsius,
                HarvestLocationGeo: row.HarvestLocationGeo,
                Origin: origin,
                FarmerName: row.FarmerName,
                FarmerPhone: row.FarmerPhone,
                CurrentHighestBid: row.CurrentHighestBid,
                IsFarmerConfirmedHandover: row.IsFarmerConfirmedHandover,
                SessionStatus: row.SessionStatus,
                EndTimeUtc: row.EndTimeUtc));
        }

        // Bước 2: Gọi OSRM (timeout cứng 2,5s) + fallback Haversine + 2-Opt NGOÀI vùng khóa & Transaction
        BuiltDispatchRoute builtRoute;
        try
        {
            builtRoute = await _planner.BuildOptimizedRouteAsync(
                dispatch,
                candidates,
                depot,
                request.InitialTempCelsius,
                cancellationToken);
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        {
            return BadRequest(new { Error = ex.Message });
        }

        // Bước 3: Lấy khóa phân tán theo lotId tăng dần (chống deadlock) và cập nhật nguyên tử trong Transaction
        var acquiredLocks = new List<IAsyncDisposable>(distinctLotIds.Count);
        try
        {
            foreach (var lotId in distinctLotIds)
            {
                var handle = await _lockManager.TryAcquireLockAsync($"lock:lot-dispatch:{lotId:N}", LockWaitMs);
                if (handle is null)
                {
                    return Conflict(new
                    {
                        Error = "Một trong các lô hàng đang được đơn vị vận chuyển khác lập chuyến đồng thời. Vui lòng thử lại sau giây lát."
                    });
                }

                acquiredLocks.Add(handle);
            }

            var createdAtUtc = DateTime.UtcNow;
            await using var tx = await _dbContext.Database.BeginTransactionAsync();

            await _dbContext.Database.ExecuteSqlRawAsync(@"
                INSERT INTO dbo.ColdChainDispatches
                    (Id, LogisticsProviderId, VehiclePlateNumber, TargetTempCelsius, CurrentMeasuredTemp, OptimizedRouteGeoJson, DispatchStatus, CreatedAtUtc)
                VALUES
                    ({0}, {1}, {2}, {3}, {4}, {5}, {6}, {7})",
                dispatch.Id,
                dispatch.LogisticsProviderId,
                dispatch.VehiclePlateNumber,
                dispatch.TargetTempCelsius,
                dispatch.CurrentMeasuredTemp,
                builtRoute.OptimizedRouteGeoJson,
                dispatch.DispatchStatus,
                createdAtUtc);

            foreach (var lotId in distinctLotIds)
            {
                var affected = await _dbContext.Database.ExecuteSqlRawAsync(@"
                    UPDATE l
                    SET l.DispatchId = {0}
                    FROM dbo.AuctionLots l
                    INNER JOIN dbo.AuctionSessions s ON s.LotId = l.Id
                    LEFT JOIN dbo.HandoverQrCodes h ON h.SessionId = s.Id
                    WHERE l.Id = {1}
                      AND l.DispatchId IS NULL
                      AND s.Status = 'Completed'
                      AND s.CurrentLeaderBuyerId IS NOT NULL
                      AND h.SettledAtUtc IS NULL",
                    dispatch.Id,
                    lotId);

                if (affected != 1)
                {
                    await tx.RollbackAsync();
                    return Conflict(new
                    {
                        Error = "Một hoặc nhiều lô hàng vừa được đơn vị vận chuyển khác nhận ghép hoặc đã hoàn tất bàn giao. Vui lòng làm mới danh sách."
                    });
                }
            }

            await tx.CommitAsync();

            var dbRow = new ColdChainDispatchDbRow(
                dispatch.Id,
                dispatch.LogisticsProviderId,
                dispatch.VehiclePlateNumber,
                dispatch.TargetTempCelsius,
                dispatch.CurrentMeasuredTemp,
                builtRoute.OptimizedRouteGeoJson,
                dispatch.DispatchStatus,
                createdAtUtc);

            var updatedRows = selectedRows.Select(r => r with
            {
                DispatchId = dispatch.Id,
                DispatchStatus = dispatch.DispatchStatus,
                VehiclePlateNumber = dispatch.VehiclePlateNumber,
                DispatchOwnerId = currentUserId
            }).ToList();

            return Ok(BuildTripResponseDto(dbRow, updatedRows, metaMap));
        }
        finally
        {
            for (var i = acquiredLocks.Count - 1; i >= 0; i--)
            {
                await acquiredLocks[i].DisposeAsync();
            }
        }
    }

    /// <summary>
    /// Chuyển trạng thái chuyến xe lạnh (Scheduled -&gt; InTransit khi bắt đầu xuất phát).
    /// Trạng thái Completed được hệ thống tự động chốt khi toàn bộ lô trong chuyến đã đối soát QR.
    /// </summary>
    [HttpPatch("logistics-dispatch/trips/{tripId:guid}/status")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> UpdateColdChainTripStatus(
        Guid tripId,
        [FromBody] UpdateColdChainTripStatusRequest request)
    {
        var currentUserId = User.GetUserId();
        if (currentUserId == Guid.Empty)
            return Unauthorized(new { Error = "Không xác định được tài khoản đơn vị vận chuyển." });

        if (!string.Equals(request.Status?.Trim(), "InTransit", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new
            {
                Error = "Chỉ hỗ trợ chuyển trạng thái thủ công sang 'InTransit' (Đang vận chuyển). Trạng thái 'Completed' sẽ tự động cập nhật sau khi chốt QR toàn bộ lô hàng."
            });
        }

        await using var tripLock = await _lockManager.TryAcquireLockAsync($"lock:trip:{tripId:N}", LockWaitMs);
        if (tripLock is null)
            return Conflict(new { Error = "Chuyến xe đang được cập nhật đồng thời. Vui lòng thử lại sau giây lát." });

        var trip = await LoadTripByIdAsync(tripId);
        if (trip is null)
            return NotFound(new { Error = "Không tìm thấy chuyến xe lạnh." });

        if (trip.LogisticsProviderId != currentUserId)
            return StatusCode(403, new { Error = "Bạn không có quyền thao tác trên chuyến xe của đơn vị vận chuyển khác." });

        if (string.Equals(trip.DispatchStatus, "InTransit", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { Error = "Chuyến xe này đã ở trạng thái Đang vận chuyển (InTransit)." });

        if (!string.Equals(trip.DispatchStatus, "Scheduled", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { Error = $"Không thể bắt đầu vận chuyển khi chuyến đang ở trạng thái '{trip.DispatchStatus}'." });

        var affected = await _dbContext.Database.ExecuteSqlRawAsync(@"
            UPDATE dbo.ColdChainDispatches
            SET DispatchStatus = 'InTransit'
            WHERE Id = {0}
              AND LogisticsProviderId = {1}
              AND DispatchStatus = 'Scheduled'",
            tripId,
            currentUserId);

        if (affected != 1)
            return Conflict(new { Error = "Trạng thái chuyến xe vừa thay đổi. Vui lòng làm mới trang." });

        var refreshed = trip with { DispatchStatus = "InTransit" };
        var linkedLots = await LoadLotsByDispatchIdAsync(tripId);
        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);
        return Ok(BuildTripResponseDto(refreshed, linkedLots, metaMap));
    }

    /// <summary>
    /// UC3.3: Tài xế ghi nhận nhiệt độ thùng lạnh thủ công tại điểm ghé.
    /// Bật cảnh báo nếu lệch &gt; 2.0°C so với TargetTempCelsius hoặc so với nhiệt độ chuẩn của bất kỳ lô nào trong chuyến.
    /// </summary>
    [HttpPatch("logistics-dispatch/trips/{tripId:guid}/temperature")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> RecordColdChainTemperature(
        Guid tripId,
        [FromBody] RecordColdChainTemperatureRequest request)
    {
        var currentUserId = User.GetUserId();
        if (currentUserId == Guid.Empty)
            return Unauthorized(new { Error = "Không xác định được tài khoản đơn vị vận chuyển." });

        await using var tripLock = await _lockManager.TryAcquireLockAsync($"lock:trip:{tripId:N}", LockWaitMs);
        if (tripLock is null)
            return Conflict(new { Error = "Chuyến xe đang được cập nhật đồng thời. Vui lòng thử lại sau giây lát." });

        var trip = await LoadTripByIdAsync(tripId);
        if (trip is null)
            return NotFound(new { Error = "Không tìm thấy chuyến xe lạnh." });

        if (trip.LogisticsProviderId != currentUserId)
            return StatusCode(403, new { Error = "Bạn không có quyền ghi nhận nhiệt độ cho chuyến xe của đơn vị vận chuyển khác." });

        if (string.Equals(trip.DispatchStatus, "Completed", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { Error = "Chuyến xe đã hoàn tất, không thể cập nhật thêm nhiệt độ thùng lạnh." });

        var lotTemps = await _dbContext.Database
            .SqlQueryRaw<ColdChainDecimalRow>(
                "SELECT RequiredColdTempCelsius AS Value FROM dbo.AuctionLots WHERE DispatchId = {0}",
                tripId)
            .Select(r => r.Value)
            .ToListAsync();

        var domainTrip = ColdChainDispatch.Rehydrate(
            trip.Id,
            trip.LogisticsProviderId,
            trip.VehiclePlateNumber,
            trip.TargetTempCelsius,
            trip.CurrentMeasuredTemp,
            trip.DispatchStatus,
            trip.OptimizedRouteGeoJson,
            lotTemps,
            totalWeightKg: 0m);

        ColdChainTempAlertResult eval;
        try
        {
            eval = domainTrip.RecordTemperatureReadingWithDetail(request.TemperatureCelsius);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { Error = ex.Message });
        }

        var recordedAtUtc = DateTime.UtcNow;
        var updatedGeoJson = ColdChainDispatchPlanner.AppendTemperatureLogToGeoJson(
            trip.OptimizedRouteGeoJson,
            eval,
            request.Note,
            recordedAtUtc);

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            UPDATE dbo.ColdChainDispatches
            SET CurrentMeasuredTemp = {0},
                OptimizedRouteGeoJson = {1}
            WHERE Id = {2}
              AND LogisticsProviderId = {3}",
            eval.RecordedTempCelsius,
            updatedGeoJson,
            tripId,
            currentUserId);

        var refreshed = trip with
        {
            CurrentMeasuredTemp = eval.RecordedTempCelsius,
            OptimizedRouteGeoJson = updatedGeoJson
        };
        var linkedLots = await LoadLotsByDispatchIdAsync(tripId);
        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);

        return Ok(new
        {
            Evaluation = eval,
            Trip = BuildTripResponseDto(refreshed, linkedLots, metaMap)
        });
    }

    /// <summary>
    /// Hủy chuyến xe lạnh khi chưa xuất phát (Scheduled) và chưa có bất kỳ lô nào được chốt QR.
    /// Toàn bộ lô hàng sẽ được trả về trạng thái chưa ghép (DispatchId = NULL).
    /// </summary>
    [HttpDelete("logistics-dispatch/trips/{tripId:guid}")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> DeleteColdChainTrip(Guid tripId)
    {
        var currentUserId = User.GetUserId();
        if (currentUserId == Guid.Empty)
            return Unauthorized(new { Error = "Không xác định được tài khoản đơn vị vận chuyển." });

        await using var tripLock = await _lockManager.TryAcquireLockAsync($"lock:trip:{tripId:N}", LockWaitMs);
        if (tripLock is null)
            return Conflict(new { Error = "Chuyến xe đang được cập nhật đồng thời. Vui lòng thử lại sau giây lát." });

        var trip = await LoadTripByIdAsync(tripId);
        if (trip is null)
            return NotFound(new { Error = "Không tìm thấy chuyến xe lạnh." });

        if (trip.LogisticsProviderId != currentUserId)
            return StatusCode(403, new { Error = "Bạn không có quyền hủy chuyến xe của đơn vị vận chuyển khác." });

        if (!string.Equals(trip.DispatchStatus, "Scheduled", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new
            {
                Error = "Chỉ được hủy chuyến xe khi đang ở trạng thái Chờ xuất phát (Scheduled)."
            });
        }

        await using var tx = await _dbContext.Database.BeginTransactionAsync();

        var settledCount = await _dbContext.Database
            .SqlQueryRaw<ColdChainIntRow>(@"
                SELECT COUNT(*) AS Value
                FROM dbo.AuctionLots l
                INNER JOIN dbo.AuctionSessions s ON s.LotId = l.Id
                LEFT JOIN dbo.HandoverQrCodes h ON h.SessionId = s.Id
                WHERE l.DispatchId = {0}
                  AND (s.Status IN ('Settled', 'Cancelled', 'Disputed') OR h.SettledAtUtc IS NOT NULL)",
                tripId)
            .FirstOrDefaultAsync();

        if ((settledCount?.Value ?? 0) > 0)
        {
            await tx.RollbackAsync();
            return BadRequest(new
            {
                Error = "Không thể hủy chuyến vì đã có ít nhất 1 lô hàng trong chuyến được đối soát QR."
            });
        }

        var releasedLots = await _dbContext.Database.ExecuteSqlRawAsync(
            "UPDATE dbo.AuctionLots SET DispatchId = NULL WHERE DispatchId = {0}",
            tripId);

        var deleted = await _dbContext.Database.ExecuteSqlRawAsync(@"
            DELETE FROM dbo.ColdChainDispatches
            WHERE Id = {0}
              AND LogisticsProviderId = {1}
              AND DispatchStatus = 'Scheduled'",
            tripId,
            currentUserId);

        if (deleted != 1)
        {
            await tx.RollbackAsync();
            return Conflict(new { Error = "Không thể hủy chuyến do trạng thái vừa thay đổi. Vui lòng làm mới trang." });
        }

        await tx.CommitAsync();

        return Ok(new
        {
            TripId = tripId,
            ReleasedLotCount = releasedLots,
            Message = $"Đã hủy chuyến xe {trip.VehiclePlateNumber} và trả {releasedLots} lô hàng về hàng chờ ghép tuyến."
        });
    }

    [HttpPost("{sessionId:guid}/settle-qr")]
    [Authorize(Roles = "Logistics")]
    public async Task<IActionResult> SettleSessionWithQr(Guid sessionId, [FromBody] HandoverQrRequestDto request)
    {
        try
        {
            var currentUserId = User.GetUserId();

            // Khóa đồng thời chống bấm đúp quyết toán QR giải ngân trùng
            await using var handoverLock = await _lockManager.TryAcquireLockAsync($"lock:handover:{sessionId}", LockWaitMs)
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

            var lotOwnership = await _dbContext.Database
                .SqlQueryRaw<LotDispatchOwnershipRow>(@"
                    SELECT
                        l.Id AS LotId,
                        l.FarmerId,
                        l.DispatchId,
                        d.LogisticsProviderId AS DispatchOwnerId,
                        d.DispatchStatus
                    FROM dbo.AuctionLots l
                    LEFT JOIN dbo.ColdChainDispatches d ON l.DispatchId = d.Id
                    WHERE l.Id = {0}",
                    sessionInfo.LotId)
                .FirstOrDefaultAsync();

            if (lotOwnership?.DispatchId.HasValue == true &&
                lotOwnership.DispatchOwnerId.HasValue &&
                lotOwnership.DispatchOwnerId.Value != currentUserId)
            {
                return StatusCode(403, new
                {
                    Error = "Lô hàng này đang thuộc chuyến xe lạnh của đơn vị vận chuyển khác. Bạn không thể đối soát QR."
                });
            }

            var farmerId = lotOwnership?.FarmerId ?? Guid.Empty;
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

            string? updatedDispatchStatus = null;
            if (lotOwnership?.DispatchId is Guid dispatchId)
            {
                updatedDispatchStatus = await SyncDispatchLifecycleAfterLotSettledAsync(dispatchId);
            }

            return Ok(new
            {
                result.SessionId,
                result.ScenarioApplied,
                result.RuleClassName,
                result.FinalPrice,
                result.DepositProcessed,
                result.FarmerWalletBalanceAfter,
                result.BuyerAvailableBalanceAfter,
                result.BuyerLockedBalanceAfter,
                result.QrContractHash,
                result.SummaryMessage,
                DispatchId = lotOwnership?.DispatchId,
                DispatchStatus = updatedDispatchStatus
            });
        }
        catch (Exception ex)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }

    private async Task<string?> SyncDispatchLifecycleAfterLotSettledAsync(Guid dispatchId)
    {
        await using var tripLock = await _lockManager.TryAcquireLockAsync($"lock:trip:{dispatchId:N}", LockWaitMs);

        // Chốt QR sớm 1 lô tự động chuyển Scheduled -> InTransit (khóa quyền hủy chuyến)
        await _dbContext.Database.ExecuteSqlRawAsync(@"
            UPDATE dbo.ColdChainDispatches
            SET DispatchStatus = 'InTransit'
            WHERE Id = {0} AND DispatchStatus = 'Scheduled'",
            dispatchId);

        // Khi toàn bộ lô trong chuyến đều đã chốt (kể cả ca vi phạm BUYER_DEFAULT / FARMER_BREACH), tự chuyển sang Completed
        var remaining = await _dbContext.Database
            .SqlQueryRaw<ColdChainIntRow>(@"
                SELECT COUNT(*) AS Value
                FROM dbo.AuctionLots l
                INNER JOIN dbo.AuctionSessions s ON s.LotId = l.Id
                LEFT JOIN dbo.HandoverQrCodes h ON h.SessionId = s.Id
                WHERE l.DispatchId = {0}
                  AND s.Status NOT IN ('Settled', 'Cancelled', 'Disputed')
                  AND h.SettledAtUtc IS NULL",
                dispatchId)
            .FirstOrDefaultAsync();

        if ((remaining?.Value ?? 0) == 0)
        {
            await _dbContext.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.ColdChainDispatches
                SET DispatchStatus = 'Completed'
                WHERE Id = {0} AND DispatchStatus IN ('Scheduled', 'InTransit')",
                dispatchId);
            return "Completed";
        }

        return "InTransit";
    }

    private static DepotInfo ResolveDepot(string? name, double? lat, double? lng)
    {
        if (!lat.HasValue && !lng.HasValue)
            return ColdChainDispatchPlanner.DefaultCanThoDepot;

        if (!lat.HasValue || !lng.HasValue)
            throw new ArgumentException("Vui lòng truyền đầy đủ cả vĩ độ (depotLat) và kinh độ (depotLng) của điểm xuất phát.");

        if (double.IsNaN(lat.Value) || double.IsInfinity(lat.Value) || lat.Value < -90 || lat.Value > 90 ||
            double.IsNaN(lng.Value) || double.IsInfinity(lng.Value) || lng.Value < -180 || lng.Value > 180)
            throw new ArgumentException("Tọa độ điểm xuất phát không hợp lệ.");

        var label = string.IsNullOrWhiteSpace(name)
            ? "Điểm xuất phát tùy chỉnh"
            : name.Trim()[..Math.Min(name.Trim().Length, 120)];

        return new DepotInfo(label, lat.Value, lng.Value);
    }

    private async Task<List<ColdChainLotCandidate>> LoadEligibleUnassignedCandidatesAsync()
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
                    h.SettlementScenario,
                    l.DispatchId,
                    CAST(NULL AS VARCHAR(30)) AS DispatchStatus,
                    CAST(NULL AS VARCHAR(20)) AS VehiclePlateNumber,
                    CAST(NULL AS UNIQUEIDENTIFIER) AS DispatchOwnerId
                FROM dbo.AuctionSessions s
                INNER JOIN dbo.AuctionLots l ON s.LotId = l.Id
                LEFT JOIN dbo.Users uf ON l.FarmerId = uf.Id
                LEFT JOIN dbo.Users ub ON s.CurrentLeaderBuyerId = ub.Id
                LEFT JOIN dbo.HandoverQrCodes h ON s.Id = h.SessionId
                WHERE s.CurrentLeaderBuyerId IS NOT NULL
                  AND s.Status = 'Completed'
                  AND l.DispatchId IS NULL
                  AND h.SettledAtUtc IS NULL
                ORDER BY s.EndTimeUtc ASC")
            .ToListAsync();

        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);
        return rows.Select(r => new ColdChainLotCandidate(
            SessionId: r.SessionId,
            LotId: r.LotId,
            CropName: r.CropName,
            EstimatedWeightKg: r.EstimatedWeightKg,
            RequiredColdTempCelsius: r.RequiredColdTempCelsius,
            HarvestLocationGeo: r.HarvestLocationGeo,
            Origin: metaMap.TryGetValue(r.LotId, out var m) && !string.IsNullOrWhiteSpace(m.CustomOrigin)
                ? m.CustomOrigin
                : "Đồng bằng sông Cửu Long",
            FarmerName: r.FarmerName,
            FarmerPhone: r.FarmerPhone,
            CurrentHighestBid: r.CurrentHighestBid,
            IsFarmerConfirmedHandover: r.IsFarmerConfirmedHandover,
            SessionStatus: r.SessionStatus,
            EndTimeUtc: r.EndTimeUtc)).ToList();
    }

    private async Task<List<LogisticsDispatchRowDto>> LoadLotsByIdsAsync(IReadOnlyList<Guid> lotIds)
    {
        var placeholders = string.Join(", ", lotIds.Select((_, idx) => $"{{{idx}}}"));
        var parameters = lotIds.Select(id => (object)id).ToArray();

        var sql = $@"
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
                h.SettlementScenario,
                l.DispatchId,
                d.DispatchStatus,
                d.VehiclePlateNumber,
                d.LogisticsProviderId AS DispatchOwnerId
            FROM dbo.AuctionLots l
            INNER JOIN dbo.AuctionSessions s ON s.LotId = l.Id
            LEFT JOIN dbo.Users uf ON l.FarmerId = uf.Id
            LEFT JOIN dbo.Users ub ON s.CurrentLeaderBuyerId = ub.Id
            LEFT JOIN dbo.HandoverQrCodes h ON s.Id = h.SessionId
            LEFT JOIN dbo.ColdChainDispatches d ON l.DispatchId = d.Id
            WHERE l.Id IN ({placeholders})
              AND s.CurrentLeaderBuyerId IS NOT NULL";

        return await _dbContext.Database
            .SqlQueryRaw<LogisticsDispatchRowDto>(sql, parameters)
            .ToListAsync();
    }

    private Task<List<LogisticsDispatchRowDto>> LoadLotsByDispatchOwnerAsync(Guid ownerId)
    {
        return _dbContext.Database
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
                    h.SettlementScenario,
                    l.DispatchId,
                    d.DispatchStatus,
                    d.VehiclePlateNumber,
                    d.LogisticsProviderId AS DispatchOwnerId
                FROM dbo.ColdChainDispatches d
                INNER JOIN dbo.AuctionLots l ON l.DispatchId = d.Id
                INNER JOIN dbo.AuctionSessions s ON s.LotId = l.Id
                LEFT JOIN dbo.Users uf ON l.FarmerId = uf.Id
                LEFT JOIN dbo.Users ub ON s.CurrentLeaderBuyerId = ub.Id
                LEFT JOIN dbo.HandoverQrCodes h ON s.Id = h.SessionId
                WHERE d.LogisticsProviderId = {0}",
                ownerId)
            .ToListAsync();
    }

    private Task<List<LogisticsDispatchRowDto>> LoadLotsByDispatchIdAsync(Guid tripId)
    {
        return _dbContext.Database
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
                    h.SettlementScenario,
                    l.DispatchId,
                    d.DispatchStatus,
                    d.VehiclePlateNumber,
                    d.LogisticsProviderId AS DispatchOwnerId
                FROM dbo.ColdChainDispatches d
                INNER JOIN dbo.AuctionLots l ON l.DispatchId = d.Id
                INNER JOIN dbo.AuctionSessions s ON s.LotId = l.Id
                LEFT JOIN dbo.Users uf ON l.FarmerId = uf.Id
                LEFT JOIN dbo.Users ub ON s.CurrentLeaderBuyerId = ub.Id
                LEFT JOIN dbo.HandoverQrCodes h ON s.Id = h.SessionId
                WHERE d.Id = {0}",
                tripId)
            .ToListAsync();
    }

    private Task<ColdChainDispatchDbRow?> LoadTripByIdAsync(Guid tripId)
    {
        return _dbContext.Database
            .SqlQueryRaw<ColdChainDispatchDbRow>(@"
                SELECT
                    Id,
                    LogisticsProviderId,
                    VehiclePlateNumber,
                    TargetTempCelsius,
                    CurrentMeasuredTemp,
                    OptimizedRouteGeoJson,
                    DispatchStatus,
                    CreatedAtUtc
                FROM dbo.ColdChainDispatches
                WHERE Id = {0}",
                tripId)
            .FirstOrDefaultAsync();
    }

    private static object BuildTripResponseDto(
        ColdChainDispatchDbRow trip,
        List<LogisticsDispatchRowDto> linkedLots,
        Dictionary<Guid, LotCustomMetadataDto> metaMap)
    {
        JsonObject? props = null;
        try
        {
            if (!string.IsNullOrWhiteSpace(trip.OptimizedRouteGeoJson))
            {
                props = JsonNode.Parse(trip.OptimizedRouteGeoJson)?["properties"] as JsonObject;
            }
        }
        catch
        {
            props = null;
        }

        var stopOrderMap = new Dictionary<Guid, (int Order, double LegKm)>();
        if (props?["stops"] is JsonArray stopArr)
        {
            foreach (var node in stopArr)
            {
                if (node is JsonObject obj &&
                    Guid.TryParse(obj["lotId"]?.GetValue<string>(), out var lid))
                {
                    var order = obj["stopOrder"]?.GetValue<int>() ?? int.MaxValue;
                    var legKm = obj["legDistanceKm"]?.GetValue<double>() ?? 0.0;
                    stopOrderMap[lid] = (order, legKm);
                }
            }
        }

        var orderedLots = linkedLots
            .OrderBy(l => stopOrderMap.TryGetValue(l.LotId, out var info) ? info.Order : int.MaxValue)
            .ThenBy(l => l.EndTimeUtc)
            .Select((l, idx) =>
            {
                GeoCoordinate.TryParse(l.HarvestLocationGeo, out var coord);
                var legKm = stopOrderMap.TryGetValue(l.LotId, out var info) ? info.LegKm : 0.0;
                var origin = metaMap.TryGetValue(l.LotId, out var m) && !string.IsNullOrWhiteSpace(m.CustomOrigin)
                    ? m.CustomOrigin
                    : "Đồng bằng sông Cửu Long";
                var isSettled = l.SettledAtUtc.HasValue ||
                                string.Equals(l.SessionStatus, "Settled", StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(l.SessionStatus, "Cancelled", StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(l.SessionStatus, "Disputed", StringComparison.OrdinalIgnoreCase);

                return new
                {
                    StopOrder = idx + 1,
                    l.SessionId,
                    l.LotId,
                    l.CropName,
                    Origin = origin,
                    l.FarmerName,
                    l.FarmerPhone,
                    l.EstimatedWeightKg,
                    l.RequiredColdTempCelsius,
                    l.CurrentHighestBid,
                    l.SessionStatus,
                    l.IsFarmerConfirmedHandover,
                    l.SettledAtUtc,
                    l.SettlementScenario,
                    IsSettled = isSettled,
                    Lat = Math.Round(coord.Lat, 6),
                    Lng = Math.Round(coord.Lng, 6),
                    LegDistanceKm = legKm
                };
            })
            .ToList();

        var totalWeightKg = linkedLots.Sum(l => l.EstimatedWeightKg);
        var minTemp = linkedLots.Count > 0 ? linkedLots.Min(l => l.RequiredColdTempCelsius) : trip.TargetTempCelsius;
        var maxTemp = linkedLots.Count > 0 ? linkedLots.Max(l => l.RequiredColdTempCelsius) : trip.TargetTempCelsius;
        var settledCount = orderedLots.Count(s => s.IsSettled);
        var readyQrCount = orderedLots.Count(s => !s.IsSettled && s.IsFarmerConfirmedHandover);

        var tempLogs = new List<object>();
        if (props?["tempLogs"] is JsonArray logsArr)
        {
            foreach (var item in logsArr)
            {
                if (item is JsonObject lo)
                {
                    tempLogs.Add(new
                    {
                        TempCelsius = lo["tempCelsius"]?.GetValue<decimal>() ?? trip.CurrentMeasuredTemp,
                        RecordedAtUtc = lo["recordedAtUtc"]?.GetValue<DateTime>() ?? trip.CreatedAtUtc,
                        IsAlert = lo["isAlert"]?.GetValue<bool>() ?? false,
                        Note = lo["note"]?.GetValue<string>()
                    });
                }
            }
        }

        // Tính lại trạng thái cảnh báo trực tiếp theo các lô hiện tại để luôn trung thực với DB
        var domainCheck = ColdChainDispatch.Rehydrate(
            trip.Id,
            trip.LogisticsProviderId,
            trip.VehiclePlateNumber,
            trip.TargetTempCelsius,
            trip.CurrentMeasuredTemp,
            trip.DispatchStatus,
            null,
            linkedLots.Select(l => l.RequiredColdTempCelsius),
            totalWeightKg);
        var liveTempEval = domainCheck.RecordTemperatureReadingWithDetail(trip.CurrentMeasuredTemp);

        var routeSource = props?["routeSource"]?.GetValue<string>() ?? ColdChainDispatchPlanner.RouteSourceHaversine;
        var fallbackReason = props?["fallbackReason"]?.GetValue<string>();
        var totalDistanceKm = ReadNullableDouble(props?["totalDistanceKm"]) ?? 0.0;
        var haversineDistanceKm = ReadNullableDouble(props?["haversineDistanceKm"]) ?? totalDistanceKm;
        var estimatedDurationMinutes = ReadNullableDouble(props?["estimatedDurationMinutes"]);
        var maxCapacityKg = ReadNullableDecimal(props?["maxCapacityKg"]) ?? ColdChainDispatch.DefaultMaxCapacityKg;
        var lastTempRecordedAtUtc = ReadNullableDateTime(props?["lastTempRecordedAtUtc"]);

        DepotInfo depot = ColdChainDispatchPlanner.DefaultCanThoDepot;
        if (props?["depot"] is JsonObject depotObj)
        {
            var dLat = ReadNullableDouble(depotObj["lat"]);
            var dLng = ReadNullableDouble(depotObj["lng"]);
            var dName = depotObj["name"]?.GetValue<string>();
            if (dLat.HasValue && dLng.HasValue)
                depot = new DepotInfo(string.IsNullOrWhiteSpace(dName) ? depot.Name : dName, dLat.Value, dLng.Value);
        }

        var googleMapsUrl = props?["googleMapsUrl"]?.GetValue<string>();
        if (string.IsNullOrWhiteSpace(googleMapsUrl))
        {
            var stopCoords = orderedLots
                .Where(s => s.Lat != 0 || s.Lng != 0)
                .Select(s => new GeoCoordinate(s.Lat, s.Lng))
                .ToList();
            googleMapsUrl = ColdChainDispatchPlanner.BuildGoogleMapsUrl(depot.ToCoordinate(), stopCoords);
        }

        return new
        {
            trip.Id,
            trip.LogisticsProviderId,
            trip.VehiclePlateNumber,
            trip.TargetTempCelsius,
            trip.CurrentMeasuredTemp,
            trip.DispatchStatus,
            trip.CreatedAtUtc,
            RouteSource = routeSource,
            FallbackReason = fallbackReason,
            Depot = depot,
            TotalDistanceKm = totalDistanceKm,
            HaversineDistanceKm = haversineDistanceKm,
            EstimatedDurationMinutes = estimatedDurationMinutes,
            MaxCapacityKg = maxCapacityKg,
            TotalWeightKg = totalWeightKg,
            MinRequiredTempCelsius = minTemp,
            MaxRequiredTempCelsius = maxTemp,
            TempSpreadCelsius = Math.Round(maxTemp - minTemp, 2, MidpointRounding.AwayFromZero),
            GoogleMapsUrl = googleMapsUrl,
            TempAlert = liveTempEval.IsAlert,
            TempAlertMessage = liveTempEval.WarningMessage,
            LastTempRecordedAtUtc = lastTempRecordedAtUtc,
            TempLogs = tempLogs.AsEnumerable().Reverse().ToList(),
            TotalLotCount = orderedLots.Count,
            SettledLotCount = settledCount,
            ReadyQrLotCount = readyQrCount,
            CanCancel = string.Equals(trip.DispatchStatus, "Scheduled", StringComparison.OrdinalIgnoreCase) && settledCount == 0,
            CanStartTransit = string.Equals(trip.DispatchStatus, "Scheduled", StringComparison.OrdinalIgnoreCase),
            Stops = orderedLots,
            trip.OptimizedRouteGeoJson
        };
    }

    private static double? ReadNullableDouble(JsonNode? node)
    {
        if (node is null) return null;
        try { return node.GetValue<double>(); } catch { return null; }
    }

    private static decimal? ReadNullableDecimal(JsonNode? node)
    {
        if (node is null) return null;
        try { return node.GetValue<decimal>(); } catch { return null; }
    }

    private static DateTime? ReadNullableDateTime(JsonNode? node)
    {
        if (node is null) return null;
        try { return node.GetValue<DateTime>(); } catch { return null; }
    }
}
