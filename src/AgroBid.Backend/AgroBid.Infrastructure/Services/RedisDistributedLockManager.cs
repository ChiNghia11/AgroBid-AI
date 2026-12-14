using System.Diagnostics;
using AgroBid.Application.Interfaces;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using StackExchange.Redis;

namespace AgroBid.Infrastructure.Services;

/// <summary>
/// Khóa phân tán Redis Redlock chống Race Condition tại giây cuối đấu giá (BID-06, BID-07).
/// Hỗ trợ nhiều node Redis theo chuẩn quorum (N/2 + 1) và Lua atomic unlock;
/// tự động fallback an toàn sang LocalDistributedLockManager nếu Redis chưa chạy ở môi trường dev.
/// </summary>
public sealed class RedisDistributedLockManager : IDistributedLockManager, IDisposable
{
    private const string UnlockLuaScript = @"
        if redis.call('get', KEYS[1]) == ARGV[1] then
            return redis.call('del', KEYS[1])
        else
            return 0
        end";

    private readonly List<IConnectionMultiplexer> _redisNodes = new();
    private readonly LocalDistributedLockManager _localFallback = new();
    private readonly ILogger<RedisDistributedLockManager> _logger;
    private readonly bool _redisEnabled;

    public bool IsRedisActive => _redisEnabled && _redisNodes.Any(n => n.IsConnected);
    public string ActiveMode => IsRedisActive ? $"Redis Redlock ({_redisNodes.Count(n => n.IsConnected)}/{_redisNodes.Count} nodes)" : "Local SemaphoreSlim (Redis Fallback)";

    public RedisDistributedLockManager(IConfiguration configuration, ILogger<RedisDistributedLockManager> logger)
    {
        _logger = logger;

        var enabled = bool.TryParse(configuration["Redis:Enabled"], out var parsedEnabled) && parsedEnabled;
        var endpointsRaw = configuration["Redis:Endpoints"]
            ?? configuration["Redis:ConnectionString"]
            ?? string.Empty;

        if (!enabled || string.IsNullOrWhiteSpace(endpointsRaw))
        {
            _redisEnabled = false;
            _logger.LogInformation("Redis Redlock chưa bật trong cấu hình — đang dùng LocalDistributedLockManager.");
            return;
        }

        var endpoints = endpointsRaw
            .Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

        foreach (var ep in endpoints)
        {
            try
            {
                var options = ConfigurationOptions.Parse(ep);
                options.AbortOnConnectFail = false;
                options.ConnectTimeout = 1000;
                options.SyncTimeout = 1000;
                options.ConnectRetry = 1;

                var mux = ConnectionMultiplexer.Connect(options);
                _redisNodes.Add(mux);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Không kết nối được Redis node '{Endpoint}', sẽ fallback sang Local lock nếu không đạt quorum.", ep);
            }
        }

        _redisEnabled = _redisNodes.Count > 0;
    }

    public async Task<IAsyncDisposable?> TryAcquireLockAsync(string resourceKey, int ttlMilliseconds = 2000)
    {
        var connectedNodes = _redisNodes.Where(n => n.IsConnected).ToList();
        if (!_redisEnabled || connectedNodes.Count == 0)
        {
            return await _localFallback.TryAcquireLockAsync(resourceKey, ttlMilliseconds);
        }

        var quorum = (connectedNodes.Count / 2) + 1;
        var lockToken = Guid.NewGuid().ToString("N");
        var lockTtl = TimeSpan.FromMilliseconds(Math.Max(ttlMilliseconds, 2500));
        var deadline = Stopwatch.StartNew();

        while (deadline.ElapsedMilliseconds < ttlMilliseconds)
        {
            var attemptStart = Stopwatch.StartNew();
            var acquiredNodes = new List<IDatabase>();

            foreach (var node in connectedNodes)
            {
                try
                {
                    var db = node.GetDatabase();
                    var ok = await db.StringSetAsync(resourceKey, lockToken, lockTtl, When.NotExists);
                    if (ok)
                    {
                        acquiredNodes.Add(db);
                    }
                }
                catch
                {
                    // Bỏ qua node lỗi tạm thời trong chu kỳ Redlock
                }
            }

            var driftMs = (ttlMilliseconds * 0.01) + 2;
            var validityMs = lockTtl.TotalMilliseconds - attemptStart.ElapsedMilliseconds - driftMs;

            if (acquiredNodes.Count >= quorum && validityMs > 0)
            {
                return new RedlockHandle(acquiredNodes, resourceKey, lockToken);
            }

            // Không đủ quorum: giải phóng ngay tất cả node đã giữ
            await ReleaseNodesAsync(acquiredNodes, resourceKey, lockToken);
            await Task.Delay(Random.Shared.Next(25, 70));
        }

        return null;
    }

    private static async Task ReleaseNodesAsync(List<IDatabase> nodes, string resourceKey, string lockToken)
    {
        foreach (var db in nodes)
        {
            try
            {
                await db.ScriptEvaluateAsync(
                    UnlockLuaScript,
                    new RedisKey[] { resourceKey },
                    new RedisValue[] { lockToken });
            }
            catch
            {
                // Ignore unlock errors on disconnected nodes; TTL will auto-expire
            }
        }
    }

    public void Dispose()
    {
        foreach (var node in _redisNodes)
        {
            node.Dispose();
        }
    }

    private sealed class RedlockHandle(List<IDatabase> nodes, string resourceKey, string lockToken) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            await ReleaseNodesAsync(nodes, resourceKey, lockToken);
        }
    }
}
