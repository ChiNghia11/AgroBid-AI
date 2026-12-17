using System.Globalization;
using System.Text.RegularExpressions;
using AgroBid.Domain.Common;

namespace AgroBid.Domain.Entities;

public sealed record ColdChainTempAlertResult(
    decimal RecordedTempCelsius,
    decimal TargetTempCelsius,
    bool IsAlert,
    decimal MaxDeviationFromLotCelsius,
    decimal? OffendingLotTempCelsius,
    string? WarningMessage);

/// <summary>
/// Thực thể Điều phối Chuyến xe lạnh ghép đơn (khớp Class Diagram AgroBid_Class_1_Domain_Layer &amp; bảng dbo.ColdChainDispatches).
/// Áp dụng quy tắc tương thích chuỗi lạnh OPS-04: chênh lệch nhiệt độ giữa các lô trong cùng chuyến &lt;= 2.0°C.
/// </summary>
public class ColdChainDispatch : BaseEntity
{
    public const decimal MaxTemperatureSpreadCelsius = 2.0m;
    public const decimal MaxTemperatureDeviationCelsius = 2.0m;
    public const decimal DefaultMaxCapacityKg = 5000m;
    public const decimal MinCapacityKg = 100m;
    public const decimal MaxCapacityLimitKg = 50000m;
    public const decimal MinValidTempCelsius = -30m;
    public const decimal MaxValidTempCelsius = 50m;

    private static readonly Regex WhitespaceRegex = new(@"\s+", RegexOptions.Compiled);
    private static readonly Regex AllowedPlateRegex = new(@"^[A-Z0-9\-\.\s]{4,20}$", RegexOptions.Compiled);

    private readonly List<decimal> _lotRequiredTemperatures = [];
    private decimal _totalWeightKg;
    private bool _hasExplicitInitialTemp;

    public Guid LogisticsProviderId { get; private set; }
    public string VehiclePlateNumber { get; private set; } = string.Empty;
    public decimal TargetTempCelsius { get; private set; }
    public decimal CurrentMeasuredTemp { get; private set; }
    public string? OptimizedRouteGeoJson { get; private set; }
    public string DispatchStatus { get; private set; } = "Scheduled";
    public decimal MaxCapacityKg { get; private set; }

    public IReadOnlyList<decimal> LotRequiredTemperatures => _lotRequiredTemperatures;
    public decimal TotalWeightKg => _totalWeightKg;
    public int LotCount => _lotRequiredTemperatures.Count;

    private ColdChainDispatch() { }

    public ColdChainDispatch(
        Guid logisticsProviderId,
        string vehiclePlateNumber,
        decimal maxCapacityKg = DefaultMaxCapacityKg,
        decimal? initialTempCelsius = null,
        Guid? id = null)
    {
        if (logisticsProviderId == Guid.Empty)
            throw new ArgumentException("Thiếu mã đơn vị vận chuyển hợp lệ.", nameof(logisticsProviderId));

        var normalizedPlate = NormalizePlateNumber(vehiclePlateNumber);

        if (maxCapacityKg < MinCapacityKg || maxCapacityKg > MaxCapacityLimitKg)
            throw new ArgumentOutOfRangeException(
                nameof(maxCapacityKg),
                $"Tải trọng xe lạnh phải nằm trong khoảng {MinCapacityKg:N0} – {MaxCapacityLimitKg:N0} kg.");

        if (initialTempCelsius.HasValue)
        {
            ValidateTemperatureValue(initialTempCelsius.Value);
            CurrentMeasuredTemp = Math.Round(initialTempCelsius.Value, 2, MidpointRounding.AwayFromZero);
            _hasExplicitInitialTemp = true;
        }

        if (id.HasValue && id.Value != Guid.Empty)
            Id = id.Value;

        LogisticsProviderId = logisticsProviderId;
        VehiclePlateNumber = normalizedPlate;
        MaxCapacityKg = Math.Round(maxCapacityKg, 2, MidpointRounding.AwayFromZero);
        DispatchStatus = "Scheduled";
    }

    public static ColdChainDispatch Rehydrate(
        Guid id,
        Guid logisticsProviderId,
        string vehiclePlateNumber,
        decimal targetTempCelsius,
        decimal currentMeasuredTemp,
        string dispatchStatus,
        string? optimizedRouteGeoJson,
        IEnumerable<decimal> lotRequiredTemperatures,
        decimal totalWeightKg,
        decimal maxCapacityKg = DefaultMaxCapacityKg)
    {
        var dispatch = new ColdChainDispatch
        {
            Id = id,
            LogisticsProviderId = logisticsProviderId,
            VehiclePlateNumber = vehiclePlateNumber,
            TargetTempCelsius = targetTempCelsius,
            CurrentMeasuredTemp = currentMeasuredTemp,
            DispatchStatus = string.IsNullOrWhiteSpace(dispatchStatus) ? "Scheduled" : dispatchStatus,
            OptimizedRouteGeoJson = optimizedRouteGeoJson,
            MaxCapacityKg = maxCapacityKg > 0 ? maxCapacityKg : DefaultMaxCapacityKg,
            _totalWeightKg = Math.Max(0m, totalWeightKg),
            _hasExplicitInitialTemp = true
        };

        foreach (var temp in lotRequiredTemperatures)
        {
            dispatch._lotRequiredTemperatures.Add(temp);
        }

        return dispatch;
    }

    public static string NormalizePlateNumber(string? raw)
    {
        var cleaned = WhitespaceRegex.Replace((raw ?? string.Empty).Trim().ToUpperInvariant(), " ");
        if (string.IsNullOrWhiteSpace(cleaned) || !AllowedPlateRegex.IsMatch(cleaned))
        {
            throw new ArgumentException(
                "Biển số xe lạnh không hợp lệ (4–20 ký tự, chỉ gồm chữ, số, dấu gạch ngang, dấu chấm hoặc khoảng trắng).",
                nameof(raw));
        }

        return cleaned;
    }

    public static void ValidateTemperatureValue(decimal tempCelsius)
    {
        if (tempCelsius < MinValidTempCelsius || tempCelsius > MaxValidTempCelsius)
        {
            throw new ArgumentOutOfRangeException(
                nameof(tempCelsius),
                $"Nhiệt độ phải nằm trong khoảng hợp lệ từ {MinValidTempCelsius.ToString("0.#", CultureInfo.InvariantCulture)}°C đến {MaxValidTempCelsius.ToString("0.#", CultureInfo.InvariantCulture)}°C.");
        }
    }

    /// <summary>
    /// Kiểm tra tương thích nhiệt độ và tải trọng khi thêm một lô nông sản vào chuyến (khớp UML Class Diagram).
    /// </summary>
    public void AddCompatibleLot(AuctionLot lot)
    {
        ArgumentNullException.ThrowIfNull(lot);
        AddCompatibleLotSpec(lot.RequiredColdTempCelsius, lot.EstimatedWeightKg, lot.CropName);
    }

    public void AddCompatibleLotSpec(decimal requiredColdTempCelsius, decimal estimatedWeightKg, string lotLabel = "lô hàng")
    {
        if (!string.Equals(DispatchStatus, "Scheduled", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Chỉ có thể thêm lô hàng khi chuyến xe đang ở trạng thái Chờ xuất phát (Scheduled).");
        }

        ValidateTemperatureValue(requiredColdTempCelsius);

        if (estimatedWeightKg <= 0m)
        {
            throw new ArgumentOutOfRangeException(nameof(estimatedWeightKg), $"Trọng lượng của {lotLabel} phải lớn hơn 0 kg.");
        }

        if (_totalWeightKg + estimatedWeightKg > MaxCapacityKg)
        {
            throw new InvalidOperationException(
                $"OPS-04: Tổng trọng lượng ({(_totalWeightKg + estimatedWeightKg):N0} kg) vượt quá tải trọng tối đa của xe ({MaxCapacityKg:N0} kg) khi thêm {lotLabel}.");
        }

        var currentMin = _lotRequiredTemperatures.Count == 0
            ? requiredColdTempCelsius
            : Math.Min(_lotRequiredTemperatures.Min(), requiredColdTempCelsius);
        var currentMax = _lotRequiredTemperatures.Count == 0
            ? requiredColdTempCelsius
            : Math.Max(_lotRequiredTemperatures.Max(), requiredColdTempCelsius);
        var spread = currentMax - currentMin;

        if (spread > MaxTemperatureSpreadCelsius)
        {
            throw new InvalidOperationException(
                string.Format(
                    CultureInfo.InvariantCulture,
                    "OPS-04: Không thể ghép {0} ({1:0.#}°C). Chênh lệch nhiệt độ trong chuyến là {2:0.#}°C ({3:0.#}°C – {4:0.#}°C), vượt quá ngưỡng cho phép {5:0.#}°C.",
                    lotLabel,
                    requiredColdTempCelsius,
                    spread,
                    currentMin,
                    currentMax,
                    MaxTemperatureSpreadCelsius));
        }

        _lotRequiredTemperatures.Add(requiredColdTempCelsius);
        _totalWeightKg += estimatedWeightKg;
        TargetTempCelsius = Math.Round((currentMin + currentMax) / 2m, 2, MidpointRounding.AwayFromZero);

        if (!_hasExplicitInitialTemp)
        {
            CurrentMeasuredTemp = TargetTempCelsius;
        }

        MarkUpdated();
    }

    /// <summary>
    /// Ghi nhận nhiệt độ thùng lạnh do tài xế đo thủ công (khớp UML Class Diagram).
    /// Trả về <c>true</c> nếu nhiệt độ nằm trong ngưỡng an toàn, <c>false</c> nếu phát sinh cảnh báo lệch nhiệt &gt; 2.0°C.
    /// </summary>
    public bool RecordTemperatureReading(decimal tempCelsius)
    {
        return !RecordTemperatureReadingWithDetail(tempCelsius).IsAlert;
    }

    public ColdChainTempAlertResult RecordTemperatureReadingWithDetail(decimal tempCelsius)
    {
        ValidateTemperatureValue(tempCelsius);

        var rounded = Math.Round(tempCelsius, 2, MidpointRounding.AwayFromZero);
        CurrentMeasuredTemp = rounded;

        var deviationFromTarget = Math.Abs(rounded - TargetTempCelsius);
        var maxLotDeviation = 0m;
        decimal? offendingLotTemp = null;

        foreach (var lotTemp in _lotRequiredTemperatures)
        {
            var diff = Math.Abs(rounded - lotTemp);
            if (diff > maxLotDeviation)
            {
                maxLotDeviation = diff;
                offendingLotTemp = lotTemp;
            }
        }

        var exceedsTarget = deviationFromTarget > MaxTemperatureDeviationCelsius;
        var exceedsAnyLot = _lotRequiredTemperatures.Count > 0 && maxLotDeviation > MaxTemperatureDeviationCelsius;
        var isAlert = exceedsTarget || exceedsAnyLot;

        string? warning = null;
        if (exceedsAnyLot && offendingLotTemp.HasValue)
        {
            warning = string.Format(
                CultureInfo.InvariantCulture,
                "Cảnh báo chuỗi lạnh: Nhiệt độ thực đo {0:0.#}°C lệch {1:0.##}°C so với chuẩn bảo quản {2:0.#}°C của một lô trong chuyến (ngưỡng tối đa {3:0.#}°C).",
                rounded,
                maxLotDeviation,
                offendingLotTemp.Value,
                MaxTemperatureDeviationCelsius);
        }
        else if (exceedsTarget)
        {
            warning = string.Format(
                CultureInfo.InvariantCulture,
                "Cảnh báo chuỗi lạnh: Nhiệt độ thực đo {0:0.#}°C lệch {1:0.##}°C so với nhiệt độ mục tiêu {2:0.##}°C của chuyến (ngưỡng tối đa {3:0.#}°C).",
                rounded,
                deviationFromTarget,
                TargetTempCelsius,
                MaxTemperatureDeviationCelsius);
        }

        MarkUpdated();

        return new ColdChainTempAlertResult(
            RecordedTempCelsius: rounded,
            TargetTempCelsius: TargetTempCelsius,
            IsAlert: isAlert,
            MaxDeviationFromLotCelsius: Math.Round(maxLotDeviation, 2, MidpointRounding.AwayFromZero),
            OffendingLotTempCelsius: offendingLotTemp,
            WarningMessage: warning);
    }

    public void SetOptimizedRouteGeoJson(string geoJson)
    {
        OptimizedRouteGeoJson = geoJson;
        MarkUpdated();
    }

    public void StartTransit()
    {
        if (!string.Equals(DispatchStatus, "Scheduled", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Chỉ có thể bắt đầu vận chuyển khi chuyến đang ở trạng thái Chờ xuất phát (Scheduled).");
        }

        DispatchStatus = "InTransit";
        MarkUpdated();
    }

    public void MarkCompleted()
    {
        if (string.Equals(DispatchStatus, "Completed", StringComparison.OrdinalIgnoreCase))
            return;

        DispatchStatus = "Completed";
        MarkUpdated();
    }
}
