using AgroBid.Application.Services;

namespace AgroBid.Application.Interfaces;

public sealed record RoadRouteResult(
    double DistanceKm,
    double DurationMinutes,
    IReadOnlyList<double[]> GeoJsonLineCoordinates,
    string Source = "OSRM");

/// <summary>
/// Cổng truy vấn tuyến đường bộ thực tế (OSRM / OpenStreetMap) tách qua Interface theo DIP.
/// Khi dịch vụ ngoài lỗi hoặc vượt quá timeout 2.5s, trả về <c>null</c> để tầng ứng dụng fallback êm về Haversine + 2-Opt.
/// </summary>
public interface IRoadRouteClient
{
    Task<RoadRouteResult?> TryGetDrivingRouteAsync(
        IReadOnlyList<GeoCoordinate> orderedWaypoints,
        CancellationToken cancellationToken = default);
}
