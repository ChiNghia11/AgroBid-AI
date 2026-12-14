namespace AgroBid.Domain.ValueObjects;

/// <summary>
/// Value Object kiểm soát thời hạn độ tươi sau thu hoạch (Quy tắc BR-05)
/// </summary>
public sealed class HarvestFreshnessWindow
{
    public DateTime HarvestedAtUtc { get; }
    public int MaxShelfLifeHours { get; }
    public DateTime SafeExpirationUtc { get; }

    public HarvestFreshnessWindow(DateTime harvestedAtUtc, int maxShelfLifeHours)
    {
        if (maxShelfLifeHours <= 2)
            throw new ArgumentException("Thời gian bảo quản tối đa sau thu hoạch phải lớn hơn 2 giờ.");

        HarvestedAtUtc = harvestedAtUtc;
        MaxShelfLifeHours = maxShelfLifeHours;
        SafeExpirationUtc = harvestedAtUtc.AddHours(maxShelfLifeHours - 2);
    }

    public bool IsWithinSafeWindow(DateTime proposedEndTimeUtc)
    {
        return proposedEndTimeUtc <= SafeExpirationUtc;
    }

    public double GetRemainingFreshnessHours(DateTime currentUtc)
    {
        var remaining = (SafeExpirationUtc - currentUtc).TotalHours;
        return remaining > 0 ? Math.Round(remaining, 2) : 0;
    }
}