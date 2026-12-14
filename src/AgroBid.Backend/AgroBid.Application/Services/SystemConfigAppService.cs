using System.Globalization;
using AgroBid.Application.Interfaces;
using AgroBid.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace AgroBid.Application.Services;

/// <summary>
/// Dịch vụ quản lý cấu hình động hệ thống với cơ chế đệm RAM (IMemoryCache) kết hợp DB (IAgroBidDbContext)
/// </summary>
public class SystemConfigAppService : ISystemConfigAppService
{
    private static readonly TimeSpan CacheDuration = TimeSpan.FromHours(1);

    private readonly IMemoryCache _cache;
    private readonly IAgroBidDbContext _dbContext;

    public SystemConfigAppService(IMemoryCache cache, IAgroBidDbContext dbContext)
    {
        _cache = cache;
        _dbContext = dbContext;
    }

    private static string BuildCacheKey(string configKey) =>
        $"SystemConfig:{configKey.Trim()}";

    /// <summary>
    /// Lấy giá trị cấu hình theo kiểu T: ưu tiên đọc từ RAM Cache, nếu chưa có thì truy vấn DB, parse sang T và lưu Cache 1 tiếng
    /// </summary>
    public async Task<T> GetConfigValueAsync<T>(string configKey, T defaultValue = default!)
    {
        if (string.IsNullOrWhiteSpace(configKey))
            throw new ArgumentException("ConfigKey không được để trống.", nameof(configKey));

        var normalizedKey = configKey.Trim();
        var cacheKey = BuildCacheKey(normalizedKey);

        // 1. Nếu đã có sẵn trong RAM Cache thì trả về ngay
        if (_cache.TryGetValue(cacheKey, out object? cachedObj) && cachedObj is T cachedValue)
        {
            return cachedValue;
        }

        // 2. Chưa có trong RAM -> truy vấn DB
        var config = await _dbContext.SystemConfigurations
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.ConfigKey == normalizedKey);

        if (config is null)
        {
            return defaultValue;
        }

        // 3. Parse chuỗi cấu hình sang đúng kiểu T (dùng InvariantCulture để tránh lệch dấu thập phân theo hệ điều hành)
        var parsedValue = ParseConfigValue<T>(config.ConfigValue, normalizedKey);

        // 4. Lưu vào RAM Cache trong 1 tiếng
        _cache.Set(cacheKey, parsedValue!, CacheDuration);

        return parsedValue;
    }

    /// <summary>
    /// Cập nhật giá trị cấu hình trong DB và xóa ngay bản ghi cũ trong RAM Cache
    /// </summary>
    public async Task<SystemConfiguration> UpdateConfigAsync(string configKey, string newValue, string? description = null)
    {
        if (string.IsNullOrWhiteSpace(configKey))
            throw new ArgumentException("ConfigKey không được để trống.", nameof(configKey));

        if (string.IsNullOrWhiteSpace(newValue))
            throw new ArgumentException("ConfigValue không được để trống.", nameof(newValue));

        var normalizedKey = configKey.Trim();
        var existing = await _dbContext.SystemConfigurations
            .FirstOrDefaultAsync(c => c.ConfigKey == normalizedKey);

        if (existing is null)
        {
            existing = new SystemConfiguration(normalizedKey, newValue, description ?? string.Empty);
            await _dbContext.SystemConfigurations.AddAsync(existing);
        }
        else
        {
            existing.UpdateValue(newValue, description);
        }

        await _dbContext.SaveChangesAsync();

        // Xóa cache cũ khỏi RAM để lần gọi tiếp theo đọc lại giá trị mới nhất từ DB
        _cache.Remove(BuildCacheKey(normalizedKey));

        return existing;
    }

    /// <summary>
    /// Lấy toàn bộ danh sách cấu hình động để hiển thị trên màn hình Admin Panel
    /// </summary>
    public Task<List<SystemConfiguration>> GetAllConfigsAsync() =>
        _dbContext.SystemConfigurations
            .AsNoTracking()
            .OrderBy(c => c.ConfigKey)
            .ToListAsync();

    private static T ParseConfigValue<T>(string rawValue, string configKey)
    {
        var targetType = Nullable.GetUnderlyingType(typeof(T)) ?? typeof(T);

        try
        {
            if (targetType == typeof(string))
            {
                return (T)(object)rawValue;
            }

            if (targetType.IsEnum)
            {
                return (T)Enum.Parse(targetType, rawValue, ignoreCase: true);
            }

            return (T)Convert.ChangeType(rawValue, targetType, CultureInfo.InvariantCulture);
        }
        catch (Exception ex)
        {
            throw new FormatException(
                $"Không thể chuyển đổi giá trị '{rawValue}' của cấu hình '{configKey}' sang kiểu {targetType.Name}.",
                ex);
        }
    }
}
