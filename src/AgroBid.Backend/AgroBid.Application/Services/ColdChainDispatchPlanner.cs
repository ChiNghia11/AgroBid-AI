using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using AgroBid.Application.Interfaces;
using AgroBid.Domain.Entities;

namespace AgroBid.Application.Services;

public readonly record struct GeoCoordinate(double Lat, double Lng)
{
    public static bool TryParse(string? raw, out GeoCoordinate coordinate)
    {
        coordinate = default;
        if (string.IsNullOrWhiteSpace(raw))
            return false;

        var parts = raw.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length != 2)
            return false;

        if (!double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out var lat) ||
            !double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var lng))
            return false;

        if (double.IsNaN(lat) || double.IsInfinity(lat) || double.IsNaN(lng) || double.IsInfinity(lng))
            return false;

        if (lat < -90 || lat > 90 || lng < -180 || lng > 180)
            return false;

        coordinate = new GeoCoordinate(lat, lng);
        return true;
    }

    public string ToLatLngString() =>
        string.Create(CultureInfo.InvariantCulture, $"{Lat:0.######},{Lng:0.######}");

    public string ToLngLatString() =>
        string.Create(CultureInfo.InvariantCulture, $"{Lng:0.######},{Lat:0.######}");

    public double[] ToGeoJsonPair() =>
        [Math.Round(Lng, 6), Math.Round(Lat, 6)];
}

public sealed record DepotInfo(string Name, double Lat, double Lng)
{
    public GeoCoordinate ToCoordinate() => new(Lat, Lng);
}

public sealed record ColdChainLotCandidate(
    Guid SessionId,
    Guid LotId,
    string CropName,
    decimal EstimatedWeightKg,
    decimal RequiredColdTempCelsius,
    string HarvestLocationGeo,
    string Origin,
    string FarmerName,
    string FarmerPhone,
    decimal CurrentHighestBid,
    bool IsFarmerConfirmedHandover,
    string SessionStatus,
    DateTime EndTimeUtc);

public sealed record PlannedRouteStop(
    int StopOrder,
    Guid SessionId,
    Guid LotId,
    string CropName,
    string Origin,
    string FarmerName,
    string FarmerPhone,
    decimal EstimatedWeightKg,
    decimal RequiredColdTempCelsius,
    double Lat,
    double Lng,
    double LegDistanceKm,
    bool IsFarmerConfirmedHandover);

public sealed record ColdChainClusterSuggestion(
    int ClusterIndex,
    bool IsConsolidated,
    int LotCount,
    decimal TotalWeightKg,
    decimal MinRequiredTempCelsius,
    decimal MaxRequiredTempCelsius,
    decimal TargetTempCelsius,
    decimal TempSpreadCelsius,
    double EstimatedHaversineKm,
    string RouteSource,
    string GoogleMapsUrl,
    IReadOnlyList<PlannedRouteStop> Stops);

public sealed record ColdChainSuggestionPlan(
    DepotInfo Depot,
    decimal MaxWeightKg,
    decimal MaxTemperatureSpreadCelsius,
    string RouteSource,
    int TotalEligibleLots,
    IReadOnlyList<ColdChainClusterSuggestion> Suggestions,
    IReadOnlyList<ColdChainLotCandidate> OversizedLots);

public sealed record ColdChainTemperatureLogEntry(
    decimal TempCelsius,
    DateTime RecordedAtUtc,
    bool IsAlert,
    string? Note);

public sealed record BuiltDispatchRoute(
    string RouteSource,
    string? FallbackReason,
    double TotalDistanceKm,
    double HaversineDistanceKm,
    double? EstimatedDurationMinutes,
    decimal TotalWeightKg,
    decimal MinRequiredTempCelsius,
    decimal MaxRequiredTempCelsius,
    decimal TargetTempCelsius,
    string GoogleMapsUrl,
    bool TempAlert,
    string? TempAlertMessage,
    string OptimizedRouteGeoJson,
    IReadOnlyList<PlannedRouteStop> Stops);

/// <summary>
/// Bộ lập kế hoạch gom cụm và tối ưu thứ tự ghé vườn cho xe lạnh chuỗi cung ứng ĐBSCL:
/// - Gom cụm theo ngưỡng nhiệt độ OPS-04 (&lt;= 2.0°C), tải trọng tối đa xe và độ gần địa lý.
/// - Sắp xếp đường mở (Open-Path) xuất phát từ điểm neo (mặc định Cần Thơ) bằng Nearest-Neighbor + 2-Opt.
/// - Truy vấn hình học đường bộ OSRM (timeout 2.5s) và fallback êm về Haversine + 2-Opt.
/// </summary>
public sealed class ColdChainDispatchPlanner
{
    public const string RouteSourceOsrm = "OSRM";
    public const string RouteSourceHaversine = "HaversineFallback";
    private const double EarthRadiusKm = 6371.0088;

    public static readonly DepotInfo DefaultCanThoDepot = new(
        "Trung tâm điều phối Cần Thơ",
        10.0452,
        105.7469);

    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
        WriteIndented = false
    };

    private readonly IRoadRouteClient _roadRouteClient;

    public ColdChainDispatchPlanner(IRoadRouteClient roadRouteClient)
    {
        _roadRouteClient = roadRouteClient;
    }

    public static double CalculateHaversineKm(GeoCoordinate a, GeoCoordinate b)
    {
        var dLat = DegreesToRadians(b.Lat - a.Lat);
        var dLng = DegreesToRadians(b.Lng - a.Lng);
        var lat1 = DegreesToRadians(a.Lat);
        var lat2 = DegreesToRadians(b.Lat);

        var sinHalfLat = Math.Sin(dLat / 2.0);
        var sinHalfLng = Math.Sin(dLng / 2.0);

        var h = sinHalfLat * sinHalfLat +
                Math.Cos(lat1) * Math.Cos(lat2) * sinHalfLng * sinHalfLng;
        var c = 2.0 * Math.Atan2(Math.Sqrt(h), Math.Sqrt(Math.Max(0.0, 1.0 - h)));
        return EarthRadiusKm * c;
    }

    private static double DegreesToRadians(double deg) => deg * (Math.PI / 180.0);

    public static double ComputeOpenPathDistanceKm(GeoCoordinate depot, IReadOnlyList<GeoCoordinate> orderedStops)
    {
        if (orderedStops.Count == 0)
            return 0.0;

        var total = 0.0;
        var prev = depot;
        foreach (var stop in orderedStops)
        {
            total += CalculateHaversineKm(prev, stop);
            prev = stop;
        }

        return total;
    }

    /// <summary>
    /// Sắp xếp đường mở (Open-Path) từ <paramref name="depot"/> bằng Nearest-Neighbor rồi khử giao cắt bằng 2-Opt.
    /// </summary>
    public static List<T> OrderStopsNearestNeighborTwoOpt<T>(
        GeoCoordinate depot,
        IReadOnlyList<T> items,
        Func<T, GeoCoordinate> coordSelector)
    {
        if (items.Count <= 1)
            return [.. items];

        var remaining = items.Select(item => (Item: item, Coord: coordSelector(item))).ToList();
        var ordered = new List<(T Item, GeoCoordinate Coord)>(items.Count);
        var current = depot;

        while (remaining.Count > 0)
        {
            var bestIdx = 0;
            var bestDist = double.MaxValue;
            for (var i = 0; i < remaining.Count; i++)
            {
                var d = CalculateHaversineKm(current, remaining[i].Coord);
                if (d < bestDist)
                {
                    bestDist = d;
                    bestIdx = i;
                }
            }

            ordered.Add(remaining[bestIdx]);
            current = remaining[bestIdx].Coord;
            remaining.RemoveAt(bestIdx);
        }

        return OptimizeOpenPathWithTwoOpt(depot, ordered.Select(x => x.Item).ToList(), coordSelector);
    }

    /// <summary>
    /// Cải tiến 2-Opt cho đường mở (giữ cố định điểm xuất phát <paramref name="depot"/> tại chỉ số 0).
    /// </summary>
    public static List<T> OptimizeOpenPathWithTwoOpt<T>(
        GeoCoordinate depot,
        IReadOnlyList<T> initialOrder,
        Func<T, GeoCoordinate> coordSelector)
    {
        var route = new List<T>(initialOrder);
        var n = route.Count;
        if (n < 2)
            return route;

        var pts = new GeoCoordinate[n + 1];
        pts[0] = depot;
        for (var k = 0; k < n; k++)
            pts[k + 1] = coordSelector(route[k]);

        var improved = true;
        var iterations = 0;
        const int maxIterations = 500;

        while (improved && iterations < maxIterations)
        {
            improved = false;
            iterations++;

            for (var i = 1; i <= n - 1; i++)
            {
                for (var j = i + 1; j <= n; j++)
                {
                    var oldCost = CalculateHaversineKm(pts[i - 1], pts[i])
                                  + (j < n ? CalculateHaversineKm(pts[j], pts[j + 1]) : 0.0);
                    var newCost = CalculateHaversineKm(pts[i - 1], pts[j])
                                  + (j < n ? CalculateHaversineKm(pts[i], pts[j + 1]) : 0.0);

                    if (newCost + 1e-6 < oldCost)
                    {
                        var left = i;
                        var right = j;
                        while (left < right)
                        {
                            (pts[left], pts[right]) = (pts[right], pts[left]);
                            (route[left - 1], route[right - 1]) = (route[right - 1], route[left - 1]);
                            left++;
                            right--;
                        }

                        improved = true;
                    }
                }
            }
        }

        return route;
    }

    /// <summary>
    /// Tạo link chỉ đường Google Maps đa điểm dừng (đảm bảo KHÔNG sinh tham số <c>waypoints=</c> rỗng khi chỉ có 1 lô).
    /// </summary>
    public static string BuildGoogleMapsUrl(GeoCoordinate depot, IReadOnlyList<GeoCoordinate> orderedStops)
    {
        if (orderedStops.Count == 0)
        {
            return $"https://www.google.com/maps/search/?api=1&query={Uri.EscapeDataString(depot.ToLatLngString())}";
        }

        var origin = Uri.EscapeDataString(depot.ToLatLngString());
        var destination = Uri.EscapeDataString(orderedStops[^1].ToLatLngString());

        if (orderedStops.Count == 1)
        {
            return $"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={destination}&travelmode=driving";
        }

        var waypointsRaw = string.Join("|", orderedStops.Take(orderedStops.Count - 1).Select(s => s.ToLatLngString()));
        var waypoints = Uri.EscapeDataString(waypointsRaw);
        return $"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={destination}&waypoints={waypoints}&travelmode=driving";
    }

    /// <summary>
    /// Gợi ý cụm ghép đơn bằng thuần Haversine + 2-Opt (phản hồi nhanh &lt; 50ms, không gọi OSRM tuần tự).
    /// </summary>
    public ColdChainSuggestionPlan SuggestClusters(
        IReadOnlyList<ColdChainLotCandidate> candidates,
        decimal maxWeightKg = ColdChainDispatch.DefaultMaxCapacityKg,
        DepotInfo? depot = null)
    {
        var anchor = depot ?? DefaultCanThoDepot;
        var depotCoord = anchor.ToCoordinate();

        if (maxWeightKg < ColdChainDispatch.MinCapacityKg || maxWeightKg > ColdChainDispatch.MaxCapacityLimitKg)
        {
            throw new ArgumentOutOfRangeException(
                nameof(maxWeightKg),
                $"Tải trọng xe phải nằm trong khoảng {ColdChainDispatch.MinCapacityKg:N0} – {ColdChainDispatch.MaxCapacityLimitKg:N0} kg.");
        }

        var oversized = new List<ColdChainLotCandidate>();
        var pool = new List<(ColdChainLotCandidate Lot, GeoCoordinate Coord)>();

        foreach (var lot in candidates)
        {
            if (lot.EstimatedWeightKg > maxWeightKg)
            {
                oversized.Add(lot);
                continue;
            }

            if (!GeoCoordinate.TryParse(lot.HarvestLocationGeo, out var coord))
                continue;

            pool.Add((lot, coord));
        }

        var remaining = pool
            .OrderBy(x => x.Lot.RequiredColdTempCelsius)
            .ThenBy(x => CalculateHaversineKm(depotCoord, x.Coord))
            .ThenBy(x => x.Lot.EndTimeUtc)
            .ToList();

        var rawClusters = new List<List<(ColdChainLotCandidate Lot, GeoCoordinate Coord)>>();

        while (remaining.Count > 0)
        {
            var seed = remaining[0];
            remaining.RemoveAt(0);

            var cluster = new List<(ColdChainLotCandidate Lot, GeoCoordinate Coord)> { seed };
            var minTemp = seed.Lot.RequiredColdTempCelsius;
            var maxTemp = seed.Lot.RequiredColdTempCelsius;
            var weight = seed.Lot.EstimatedWeightKg;

            while (true)
            {
                var centroidLat = cluster.Average(c => c.Coord.Lat);
                var centroidLng = cluster.Average(c => c.Coord.Lng);
                var centroid = new GeoCoordinate(centroidLat, centroidLng);

                var bestIdx = -1;
                var bestDist = double.MaxValue;

                for (var i = 0; i < remaining.Count; i++)
                {
                    var item = remaining[i];
                    if (weight + item.Lot.EstimatedWeightKg > maxWeightKg)
                        continue;

                    var nextMin = Math.Min(minTemp, item.Lot.RequiredColdTempCelsius);
                    var nextMax = Math.Max(maxTemp, item.Lot.RequiredColdTempCelsius);
                    if (nextMax - nextMin > ColdChainDispatch.MaxTemperatureSpreadCelsius)
                        continue;

                    var d = CalculateHaversineKm(centroid, item.Coord);
                    if (d < bestDist)
                    {
                        bestDist = d;
                        bestIdx = i;
                    }
                }

                if (bestIdx < 0)
                    break;

                var chosen = remaining[bestIdx];
                remaining.RemoveAt(bestIdx);
                cluster.Add(chosen);
                minTemp = Math.Min(minTemp, chosen.Lot.RequiredColdTempCelsius);
                maxTemp = Math.Max(maxTemp, chosen.Lot.RequiredColdTempCelsius);
                weight += chosen.Lot.EstimatedWeightKg;
            }

            rawClusters.Add(cluster);
        }

        var suggestions = rawClusters
            .OrderByDescending(c => c.Count)
            .ThenBy(c => c.Min(x => x.Lot.RequiredColdTempCelsius))
            .Select((cluster, idx) =>
            {
                var ordered = OrderStopsNearestNeighborTwoOpt(depotCoord, cluster, x => x.Coord);
                var stops = BuildPlannedStops(depotCoord, ordered);
                var orderedCoords = ordered.Select(x => x.Coord).ToList();
                var totalKm = Math.Round(ComputeOpenPathDistanceKm(depotCoord, orderedCoords), 2);
                var minT = cluster.Min(x => x.Lot.RequiredColdTempCelsius);
                var maxT = cluster.Max(x => x.Lot.RequiredColdTempCelsius);
                var targetT = Math.Round((minT + maxT) / 2m, 2, MidpointRounding.AwayFromZero);

                return new ColdChainClusterSuggestion(
                    ClusterIndex: idx + 1,
                    IsConsolidated: cluster.Count >= 2,
                    LotCount: cluster.Count,
                    TotalWeightKg: cluster.Sum(x => x.Lot.EstimatedWeightKg),
                    MinRequiredTempCelsius: minT,
                    MaxRequiredTempCelsius: maxT,
                    TargetTempCelsius: targetT,
                    TempSpreadCelsius: Math.Round(maxT - minT, 2, MidpointRounding.AwayFromZero),
                    EstimatedHaversineKm: totalKm,
                    RouteSource: RouteSourceHaversine,
                    GoogleMapsUrl: BuildGoogleMapsUrl(depotCoord, orderedCoords),
                    Stops: stops);
            })
            .ToList();

        return new ColdChainSuggestionPlan(
            Depot: anchor,
            MaxWeightKg: maxWeightKg,
            MaxTemperatureSpreadCelsius: ColdChainDispatch.MaxTemperatureSpreadCelsius,
            RouteSource: RouteSourceHaversine,
            TotalEligibleLots: candidates.Count,
            Suggestions: suggestions,
            OversizedLots: oversized);
    }

    /// <summary>
    /// Xây dựng lộ trình tối ưu (Nearest-Neighbor + 2-Opt + OSRM đường bộ timeout 2.5s / fallback Haversine)
    /// và đóng gói GeoJSON FeatureCollection hợp lệ.
    /// Lưu ý: Phải gọi hàm này TRƯỚC khi lấy khóa phân tán và mở SQL Transaction.
    /// </summary>
    public async Task<BuiltDispatchRoute> BuildOptimizedRouteAsync(
        ColdChainDispatch validatedDispatch,
        IReadOnlyList<ColdChainLotCandidate> lots,
        DepotInfo? depot = null,
        decimal? initialTempCelsius = null,
        CancellationToken cancellationToken = default)
    {
        if (lots.Count == 0)
            throw new ArgumentException("Danh sách lô hàng ghép chuyến không được rỗng.", nameof(lots));

        var anchor = depot ?? DefaultCanThoDepot;
        var depotCoord = anchor.ToCoordinate();

        var parsed = new List<(ColdChainLotCandidate Lot, GeoCoordinate Coord)>(lots.Count);
        foreach (var lot in lots)
        {
            if (!GeoCoordinate.TryParse(lot.HarvestLocationGeo, out var coord))
            {
                throw new InvalidOperationException(
                    $"Lô '{lot.CropName}' có tọa độ GPS không hợp lệ ('{lot.HarvestLocationGeo}').");
            }

            parsed.Add((lot, coord));
        }

        var ordered = OrderStopsNearestNeighborTwoOpt(depotCoord, parsed, x => x.Coord);
        var orderedCoords = ordered.Select(x => x.Coord).ToList();
        var stops = BuildPlannedStops(depotCoord, ordered);

        var haversineKm = Math.Round(ComputeOpenPathDistanceKm(depotCoord, orderedCoords), 2);
        var fullWaypoints = new List<GeoCoordinate>(orderedCoords.Count + 1) { depotCoord };
        fullWaypoints.AddRange(orderedCoords);

        RoadRouteResult? osrmRoute = null;
        string? fallbackReason = null;
        try
        {
            osrmRoute = await _roadRouteClient.TryGetDrivingRouteAsync(fullWaypoints, cancellationToken);
            if (osrmRoute is null || osrmRoute.GeoJsonLineCoordinates.Count < 2)
            {
                osrmRoute = null;
                fallbackReason = "OSRM không phản hồi hoặc quá thời gian chờ 2,5 giây; đã tự động dùng tuyến dự phòng Haversine + 2-Opt.";
            }
        }
        catch (Exception)
        {
            osrmRoute = null;
            fallbackReason = "Không thể kết nối OSRM; đã tự động dùng tuyến dự phòng Haversine + 2-Opt.";
        }

        var routeSource = osrmRoute is not null ? RouteSourceOsrm : RouteSourceHaversine;
        var totalDistanceKm = osrmRoute is not null ? Math.Round(osrmRoute.DistanceKm, 2) : haversineKm;
        double? estimatedDurationMin = osrmRoute is not null ? Math.Round(osrmRoute.DurationMinutes, 1) : null;
        var lineCoords = osrmRoute is not null
            ? osrmRoute.GeoJsonLineCoordinates
            : fullWaypoints.Select(w => w.ToGeoJsonPair()).ToList();

        var googleMapsUrl = BuildGoogleMapsUrl(depotCoord, orderedCoords);
        var minT = lots.Min(l => l.RequiredColdTempCelsius);
        var maxT = lots.Max(l => l.RequiredColdTempCelsius);
        var targetT = validatedDispatch.TargetTempCelsius;

        var tempLogs = new List<ColdChainTemperatureLogEntry>();
        bool tempAlert = false;
        string? tempAlertMessage = null;
        DateTime? lastTempAtUtc = null;

        if (initialTempCelsius.HasValue)
        {
            var eval = validatedDispatch.RecordTemperatureReadingWithDetail(initialTempCelsius.Value);
            tempAlert = eval.IsAlert;
            tempAlertMessage = eval.WarningMessage;
            lastTempAtUtc = DateTime.UtcNow;
            tempLogs.Add(new ColdChainTemperatureLogEntry(
                eval.RecordedTempCelsius,
                lastTempAtUtc.Value,
                eval.IsAlert,
                "Ghi nhận nhiệt độ ban đầu khi lập chuyến (thủ công)"));
        }

        var features = new List<object>(stops.Count + 2)
        {
            new
            {
                type = "Feature",
                properties = new
                {
                    kind = "route",
                    routeSource,
                    totalDistanceKm,
                    estimatedDurationMinutes = estimatedDurationMin
                },
                geometry = new
                {
                    type = "LineString",
                    coordinates = lineCoords
                }
            },
            new
            {
                type = "Feature",
                properties = new
                {
                    kind = "depot",
                    stopOrder = 0,
                    label = anchor.Name
                },
                geometry = new
                {
                    type = "Point",
                    coordinates = depotCoord.ToGeoJsonPair()
                }
            }
        };

        foreach (var stop in stops)
        {
            features.Add(new
            {
                type = "Feature",
                properties = new
                {
                    kind = "stop",
                    stopOrder = stop.StopOrder,
                    sessionId = stop.SessionId,
                    lotId = stop.LotId,
                    cropName = stop.CropName,
                    origin = stop.Origin,
                    farmerName = stop.FarmerName,
                    requiredColdTempCelsius = stop.RequiredColdTempCelsius,
                    estimatedWeightKg = stop.EstimatedWeightKg,
                    legDistanceKm = stop.LegDistanceKm
                },
                geometry = new
                {
                    type = "Point",
                    coordinates = new[] { Math.Round(stop.Lng, 6), Math.Round(stop.Lat, 6) }
                }
            });
        }

        var geoJsonPayload = new
        {
            type = "FeatureCollection",
            properties = new
            {
                schemaVersion = 2,
                routeSource,
                fallbackReason,
                depot = anchor,
                totalDistanceKm,
                haversineDistanceKm = haversineKm,
                estimatedDurationMinutes = estimatedDurationMin,
                maxCapacityKg = validatedDispatch.MaxCapacityKg,
                totalWeightKg = validatedDispatch.TotalWeightKg,
                minRequiredTempCelsius = minT,
                maxRequiredTempCelsius = maxT,
                targetTempCelsius = targetT,
                googleMapsUrl,
                tempAlert,
                tempAlertMessage,
                lastTempRecordedAtUtc = lastTempAtUtc,
                tempLogs,
                stops
            },
            features
        };

        var geoJson = JsonSerializer.Serialize(geoJsonPayload, JsonOptions);
        validatedDispatch.SetOptimizedRouteGeoJson(geoJson);

        return new BuiltDispatchRoute(
            RouteSource: routeSource,
            FallbackReason: fallbackReason,
            TotalDistanceKm: totalDistanceKm,
            HaversineDistanceKm: haversineKm,
            EstimatedDurationMinutes: estimatedDurationMin,
            TotalWeightKg: validatedDispatch.TotalWeightKg,
            MinRequiredTempCelsius: minT,
            MaxRequiredTempCelsius: maxT,
            TargetTempCelsius: targetT,
            GoogleMapsUrl: googleMapsUrl,
            TempAlert: tempAlert,
            TempAlertMessage: tempAlertMessage,
            OptimizedRouteGeoJson: geoJson,
            Stops: stops);
    }

    public static string AppendTemperatureLogToGeoJson(
        string? existingGeoJson,
        ColdChainTempAlertResult eval,
        string? note,
        DateTime recordedAtUtc)
    {
        JsonObject root;
        try
        {
            root = !string.IsNullOrWhiteSpace(existingGeoJson)
                ? JsonNode.Parse(existingGeoJson)?.AsObject() ?? new JsonObject { ["type"] = "FeatureCollection", ["features"] = new JsonArray() }
                : new JsonObject { ["type"] = "FeatureCollection", ["features"] = new JsonArray() };
        }
        catch
        {
            root = new JsonObject { ["type"] = "FeatureCollection", ["features"] = new JsonArray() };
        }

        var props = root["properties"] as JsonObject ?? new JsonObject();
        root["properties"] = props;

        props["tempAlert"] = eval.IsAlert;
        props["tempAlertMessage"] = eval.WarningMessage is null ? null : JsonValue.Create(eval.WarningMessage);
        props["lastTempRecordedAtUtc"] = recordedAtUtc;

        var logs = props["tempLogs"] as JsonArray ?? new JsonArray();
        props["tempLogs"] = logs;

        logs.Add(new JsonObject
        {
            ["tempCelsius"] = eval.RecordedTempCelsius,
            ["recordedAtUtc"] = recordedAtUtc,
            ["isAlert"] = eval.IsAlert,
            ["note"] = string.IsNullOrWhiteSpace(note) ? null : JsonValue.Create(note.Trim()[..Math.Min(note.Trim().Length, 250)])
        });

        while (logs.Count > 50)
            logs.RemoveAt(0);

        return root.ToJsonString(JsonOptions);
    }

    private static List<PlannedRouteStop> BuildPlannedStops(
        GeoCoordinate depotCoord,
        List<(ColdChainLotCandidate Lot, GeoCoordinate Coord)> ordered)
    {
        var stops = new List<PlannedRouteStop>(ordered.Count);
        var prev = depotCoord;
        for (var i = 0; i < ordered.Count; i++)
        {
            var (lot, coord) = ordered[i];
            var legKm = Math.Round(CalculateHaversineKm(prev, coord), 2);
            stops.Add(new PlannedRouteStop(
                StopOrder: i + 1,
                SessionId: lot.SessionId,
                LotId: lot.LotId,
                CropName: lot.CropName,
                Origin: lot.Origin,
                FarmerName: lot.FarmerName,
                FarmerPhone: lot.FarmerPhone,
                EstimatedWeightKg: lot.EstimatedWeightKg,
                RequiredColdTempCelsius: lot.RequiredColdTempCelsius,
                Lat: Math.Round(coord.Lat, 6),
                Lng: Math.Round(coord.Lng, 6),
                LegDistanceKm: legKm,
                IsFarmerConfirmedHandover: lot.IsFarmerConfirmedHandover));
            prev = coord;
        }

        return stops;
    }
}
