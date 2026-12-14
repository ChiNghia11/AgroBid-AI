namespace AgroBid.Domain.Entities;

/// <summary>
/// Thực thể Transactional Outbox Pattern phục vụ phát sự kiện bất đồng bộ qua RabbitMQ
/// </summary>
public class OutboxMessage
{
    public Guid Id { get; private set; }
    public string EventType { get; private set; } = string.Empty;
    public string PayloadJson { get; private set; } = string.Empty;
    public DateTime OccurredOnUtc { get; private set; }
    public DateTime? ProcessedOnUtc { get; private set; }
    public int RetryCount { get; private set; }
    public string? LastError { get; private set; }

    private OutboxMessage() { }

    public OutboxMessage(string eventType, string payloadJson)
    {
        if (string.IsNullOrWhiteSpace(eventType))
            throw new ArgumentException("EventType không được để trống.", nameof(eventType));

        Id = Guid.NewGuid();
        EventType = eventType.Trim();
        PayloadJson = payloadJson;
        OccurredOnUtc = DateTime.UtcNow;
        RetryCount = 0;
    }

    public void MarkProcessed(DateTime processedUtc)
    {
        ProcessedOnUtc = processedUtc;
        LastError = null;
    }

    public void MarkFailed(string error)
    {
        RetryCount++;
        LastError = error.Length > 480 ? error[..480] : error;
    }
}
