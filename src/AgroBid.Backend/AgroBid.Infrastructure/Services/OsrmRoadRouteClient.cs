using System.Text.Json;
using AgroBid.Application.Interfaces;
using AgroBid.Application.Services;
using Microsoft.Extensions.Logging;

namespace AgroBid.Infrastructure.Services;

/// <summary>
/// Adapter gọi OSRM public driving API (typed HttpClient do IHttpClientFactory quản lý, timeout cứng 2,5 giây)
/// để lấy quãng đường/thời gian đường bộ thật và hình học LineString.
/// Mọi lỗi mạng, HTTP hoặc timeout đều được chặn an toàn và trả <c>null</c> để Fallback về Haversine + 2-Opt.
/// </summary>
public sealed class OsrmRoadRouteClient : IRoadRouteClient
{
    public const string DefaultBaseUrl = "https://router.project-osrm.org/";
    public static readonly TimeSpan HardTimeout = TimeSpan.FromMilliseconds(2500);

    private readonly HttpClient _httpClient;
    private readonly ILogger<OsrmRoadRouteClient> _logger;

    public OsrmRoadRouteClient(HttpClient httpClient, ILogger<OsrmRoadRouteClient> logger)
    {
        _httpClient = httpClient;
        _logger = logger;
    }

    public async Task<RoadRouteResult?> TryGetDrivingRouteAsync(
        IReadOnlyList<GeoCoordinate> orderedWaypoints,
        CancellationToken cancellationToken = default)
    {
        if (orderedWaypoints.Count < 2)
            return null;

        // OSRM yêu cầu định dạng tọa độ lng,lat (ngược với lat,lng lưu trong SQL Server)
        var coordsSegment = string.Join(";", orderedWaypoints.Select(w => w.ToLngLatString()));
        var requestUri = $"route/v1/driving/{coordsSegment}?overview=full&geometries=geojson&steps=false";

        using var linkedCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        linkedCts.CancelAfter(HardTimeout);

        try
        {
            using var response = await _httpClient.GetAsync(requestUri, HttpCompletionOption.ResponseHeadersRead, linkedCts.Token);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("OSRM routing returned HTTP {StatusCode}. Falling back to Haversine.", (int)response.StatusCode);
                return null;
            }

            await using var stream = await response.Content.ReadAsStreamAsync(linkedCts.Token);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: linkedCts.Token);

            var root = doc.RootElement;
            if (!root.TryGetProperty("code", out var codeEl) ||
                !string.Equals(codeEl.GetString(), "Ok", StringComparison.OrdinalIgnoreCase))
            {
                _logger.LogWarning("OSRM routing returned non-Ok payload code. Falling back to Haversine.");
                return null;
            }

            if (!root.TryGetProperty("routes", out var routesEl) ||
                routesEl.ValueKind != JsonValueKind.Array ||
                routesEl.GetArrayLength() == 0)
            {
                return null;
            }

            var route = routesEl[0];
            if (!route.TryGetProperty("distance", out var distEl) ||
                !route.TryGetProperty("duration", out var durEl) ||
                !route.TryGetProperty("geometry", out var geomEl) ||
                !geomEl.TryGetProperty("coordinates", out var coordsEl) ||
                coordsEl.ValueKind != JsonValueKind.Array)
            {
                return null;
            }

            var lineCoords = new List<double[]>(coordsEl.GetArrayLength());
            foreach (var pair in coordsEl.EnumerateArray())
            {
                if (pair.ValueKind == JsonValueKind.Array && pair.GetArrayLength() >= 2)
                {
                    var lng = pair[0].GetDouble();
                    var lat = pair[1].GetDouble();
                    lineCoords.Add([Math.Round(lng, 6), Math.Round(lat, 6)]);
                }
            }

            if (lineCoords.Count < 2)
                return null;

            return new RoadRouteResult(
                DistanceKm: distEl.GetDouble() / 1000.0,
                DurationMinutes: durEl.GetDouble() / 60.0,
                GeoJsonLineCoordinates: lineCoords,
                Source: ColdChainDispatchPlanner.RouteSourceOsrm);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning("OSRM routing exceeded {TimeoutMs}ms timeout. Falling back to Haversine.", HardTimeout.TotalMilliseconds);
            return null;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "OSRM routing call failed. Falling back to Haversine.");
            return null;
        }
    }
}
