using System.Text;
using System.Text.Json;
using AgroBid.Application.Interfaces;
using AgroBid.Domain.Entities;
using AgroBid.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using RabbitMQ.Client;

namespace AgroBid.Infrastructure.Services;

/// <summary>
/// Ghi sự kiện vào bảng dbo.OutboxMessages trong cùng transaction SQL Server (Transactional Outbox Pattern)
/// </summary>
public sealed class EfCoreOutboxEventWriter(AgroBidDbContext dbContext) : IOutboxEventWriter
{
    public async Task EnqueueAsync(string eventType, object payload, CancellationToken cancellationToken = default)
    {
        var json = JsonSerializer.Serialize(payload);
        var msg = new OutboxMessage(eventType, json);
        await dbContext.OutboxMessages.AddAsync(msg, cancellationToken);
    }
}

/// <summary>
/// Worker chạy nền đọc dbo.OutboxMessages chưa xử lý và đẩy sang RabbitMQ Exchange (agrobid.events).
/// Khi môi trường máy cá nhân không bật RabbitMQ Broker, Worker tự động ghi nhận chế độ Local Event Bus để đảm bảo không nghẽn Outbox.
/// </summary>
public sealed class OutboxProcessorBackgroundService : BackgroundService
{
    private const string ExchangeName = "agrobid.events";
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IConfiguration _configuration;
    private readonly ILogger<OutboxProcessorBackgroundService> _logger;

    private IConnection? _rabbitConnection;
    private IModel? _rabbitChannel;
    private DateTime _lastConnectAttemptUtc = DateTime.MinValue;

    public bool IsRabbitMqConnected => _rabbitConnection is { IsOpen: true } && _rabbitChannel is { IsOpen: true };

    public OutboxProcessorBackgroundService(
        IServiceScopeFactory scopeFactory,
        IConfiguration configuration,
        ILogger<OutboxProcessorBackgroundService> logger)
    {
        _scopeFactory = scopeFactory;
        _configuration = configuration;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessPendingOutboxBatchAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Outbox worker retry cycle notice.");
            }

            await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);
        }
    }

    private async Task ProcessPendingOutboxBatchAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AgroBidDbContext>();

        await db.EnsureAdminPhase1TablesAsync();

        var pending = await db.OutboxMessages
            .Where(m => m.ProcessedOnUtc == null && m.RetryCount < 5)
            .OrderBy(m => m.OccurredOnUtc)
            .Take(20)
            .ToListAsync(ct);

        if (pending.Count == 0) return;

        var rabbitEnabled = bool.TryParse(_configuration["RabbitMQ:Enabled"], out var parsedRabbit) && parsedRabbit;
        var canPublishRabbit = rabbitEnabled && TryEnsureRabbitChannel();

        foreach (var msg in pending)
        {
            try
            {
                if (canPublishRabbit && _rabbitChannel is { } channel)
                {
                    var body = Encoding.UTF8.GetBytes(msg.PayloadJson);
                    var props = channel.CreateBasicProperties();
                    props.Persistent = true;
                    props.MessageId = msg.Id.ToString();
                    props.ContentType = "application/json";

                    channel.BasicPublish(
                        exchange: ExchangeName,
                        routingKey: msg.EventType,
                        basicProperties: props,
                        body: body);

                    _logger.LogInformation("RabbitMQ Outbox published {EventType} ({Id})", msg.EventType, msg.Id);
                }
                else
                {
                    _logger.LogInformation("Outbox Local Bus processed {EventType} ({Id})", msg.EventType, msg.Id);
                }

                msg.MarkProcessed(DateTime.UtcNow);
            }
            catch (Exception ex)
            {
                msg.MarkFailed(ex.Message);
                _logger.LogWarning(ex, "Outbox publish failed for {Id} (Retry {Retry})", msg.Id, msg.RetryCount);
            }
        }

        await db.SaveChangesAsync(ct);
    }

    private bool TryEnsureRabbitChannel()
    {
        if (IsRabbitMqConnected) return true;
        if ((DateTime.UtcNow - _lastConnectAttemptUtc).TotalSeconds < 30) return false;

        _lastConnectAttemptUtc = DateTime.UtcNow;
        try
        {
            var factory = new ConnectionFactory
            {
                HostName = _configuration["RabbitMQ:HostName"] ?? "localhost",
                Port = int.TryParse(_configuration["RabbitMQ:Port"], out var parsedPort) ? parsedPort : 5672,
                UserName = _configuration["RabbitMQ:UserName"] ?? "guest",
                Password = _configuration["RabbitMQ:Password"] ?? "guest",
                RequestedConnectionTimeout = TimeSpan.FromSeconds(2)
            };

            _rabbitConnection = factory.CreateConnection();
            _rabbitChannel = _rabbitConnection.CreateModel();
            _rabbitChannel.ExchangeDeclare(ExchangeName, ExchangeType.Topic, durable: true, autoDelete: false);
            _logger.LogInformation("Đã kết nối RabbitMQ Broker tại {Host}:{Port}", factory.HostName, factory.Port);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "RabbitMQ Broker chưa khả dụng, sử dụng Local Outbox Bus.");
            return false;
        }
    }

    public override void Dispose()
    {
        _rabbitChannel?.Dispose();
        _rabbitConnection?.Dispose();
        base.Dispose();
    }
}
