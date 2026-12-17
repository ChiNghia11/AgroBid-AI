using AgroBid.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace AgroBid.Presentation.Controllers;

/// <summary>
/// SignalR Hub cho phép kết nối ẩn danh (Khách vãng lai xem giá trực tiếp - Spectator Mode)
/// đồng thời hỗ trợ nhận JWT qua ?access_token=... khi người dùng đã đăng nhập.
/// Quyền đặt giá được khóa cứng ở API POST /api/v1/sessions/{sessionId}/bids.
/// </summary>
[AllowAnonymous]
public class BiddingHub : Hub
{
    public async Task JoinAuctionRoom(string sessionId)
    {
        if (!Guid.TryParse(sessionId, out var parsed))
            throw new HubException("Mã phiên đấu giá không hợp lệ.");

        await Groups.AddToGroupAsync(Context.ConnectionId, parsed.ToString());
    }

    [Authorize(Roles = "Admin")]
    public async Task JoinAdminSupportGroup() =>
        await Groups.AddToGroupAsync(Context.ConnectionId, "support:admins");

    [Authorize(Roles = "Admin")]
    public async Task LeaveAdminSupportGroup() =>
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, "support:admins");
}

public class SignalRAuctionNotifier(IHubContext<BiddingHub> hubContext) : IRealtimeAuctionNotifier
{
    public async Task BroadcastNewBidPlacedAsync(
        Guid sessionId,
        decimal newHighestBid,
        Guid leaderBuyerId,
        DateTime endTimeUtc,
        bool triggeredSoftClose)
    {
        await hubContext.Clients.Group(sessionId.ToString()).SendAsync("BidPlacedEvent", new
        {
            SessionId = sessionId,
            NewHighestBid = newHighestBid,
            LeaderBuyerId = leaderBuyerId,
            EndTimeUtc = endTimeUtc,
            TriggeredSoftClose = triggeredSoftClose
        });
    }

    public async Task BroadcastSessionEmergencyClosedAsync(
        Guid sessionId,
        string adminName,
        string reason)
    {
        await hubContext.Clients.All.SendAsync("SessionEmergencyClosedEvent", new
        {
            SessionId = sessionId,
            Status = "Cancelled",
            AdminName = adminName,
            Reason = reason,
            ClosedAtUtc = DateTime.UtcNow
        });
    }

    public async Task BroadcastSessionEmergencyClosedAsync(
        Guid sessionId,
        string reason = "Phiên đấu giá đã bị Admin đóng khẩn cấp.",
        Guid? refundedBuyerId = null,
        decimal refundedAmount = 0m)
    {
        await hubContext.Clients.All.SendAsync("SessionEmergencyClosedEvent", new
        {
            SessionId = sessionId,
            Status = "Cancelled",
            Reason = reason,
            RefundedBuyerId = refundedBuyerId,
            RefundedAmount = refundedAmount,
            ClosedAtUtc = DateTime.UtcNow
        });
    }
}
