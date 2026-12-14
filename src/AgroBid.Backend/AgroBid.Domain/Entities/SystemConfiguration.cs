namespace AgroBid.Domain.Entities;

/// <summary>
/// Thực thể Cấu hình Động hệ thống (lưu các tham số vận hành như bước giá, Soft-Close, hạn mức rút tự động)
/// </summary>
public class SystemConfiguration
{
    public string ConfigKey { get; private set; } = string.Empty;
    public string ConfigValue { get; private set; } = string.Empty;
    public string Description { get; private set; } = string.Empty;
    public DateTime LastUpdatedUtc { get; private set; }

    // Constructor mặc định dành cho EF Core
    private SystemConfiguration() { }

    public SystemConfiguration(
        string configKey,
        string configValue,
        string description,
        DateTime? lastUpdatedUtc = null)
    {
        if (string.IsNullOrWhiteSpace(configKey))
            throw new ArgumentException("Khóa cấu hình (ConfigKey) không được để trống.", nameof(configKey));

        if (string.IsNullOrWhiteSpace(configValue))
            throw new ArgumentException("Giá trị cấu hình (ConfigValue) không được để trống.", nameof(configValue));

        ConfigKey = configKey.Trim();
        ConfigValue = configValue.Trim();
        Description = description?.Trim() ?? string.Empty;
        LastUpdatedUtc = lastUpdatedUtc ?? DateTime.UtcNow;
    }

    /// <summary>
    /// Cập nhật giá trị cấu hình mới và ghi nhận thời điểm thay đổi
    /// </summary>
    public void UpdateValue(string newValue, string? description = null)
    {
        if (string.IsNullOrWhiteSpace(newValue))
            throw new ArgumentException("Giá trị cấu hình mới không được để trống.", nameof(newValue));

        ConfigValue = newValue.Trim();
        if (!string.IsNullOrWhiteSpace(description))
        {
            Description = description.Trim();
        }

        LastUpdatedUtc = DateTime.UtcNow;
    }
}
