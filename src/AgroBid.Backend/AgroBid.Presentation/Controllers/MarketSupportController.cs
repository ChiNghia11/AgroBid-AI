using System.Security.Cryptography;
using System.Text;
using AgroBid.Infrastructure.Persistence;
using AgroBid.Presentation.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Controllers;

public record CropReferencePriceDto(
    int Id,
    string CropCode,
    string CropName,
    string GrowingRegion,
    string QualitySpec,
    decimal MinPricePerKg,
    decimal MaxPricePerKg,
    decimal RequiredColdTempCelsius,
    string HarvestSeasonInfo,
    string CooperativeSource,
    string ImageUrl,
    string UpdatedByAdmin,
    DateTime UpdatedAtUtc);

public record UpdateReferencePriceRequest(
    string AdminPhone,
    string QualitySpec,
    decimal MinPricePerKg,
    decimal MaxPricePerKg,
    decimal RequiredColdTempCelsius,
    string HarvestSeasonInfo,
    string CooperativeSource,
    string? ImageUrl = null);

public record ChatbotAutoAskRequest(string QuestionText, string? SelectedPresetKey = null);

public record DirectSupportMessageRequest(
    string ThreadId,
    string CustomerName,
    string CustomerPhone,
    string SenderRole,
    string MessageText,
    string? ThreadToken = null);

internal record SupportThreadTokenRow(
    string ThreadId,
    string AccessTokenHash,
    Guid? OwnerUserId);

public record SupportMessageDto(
    Guid Id,
    string ThreadId,
    string CustomerName,
    string CustomerPhone,
    string SenderRole,
    string MessageText,
    DateTime CreatedAtUtc);

public record SupportThreadSummaryDto(
    string ThreadId,
    string CustomerName,
    string CustomerPhone,
    string LastMessage,
    DateTime LastUpdatedAtUtc,
    int TotalMessages);

[ApiController]
[Route("api/v1/market-support")]
public class MarketSupportController : ControllerBase
{
    private readonly AgroBidDbContext _dbContext;
    private readonly IHubContext<BiddingHub> _hubContext;

    public MarketSupportController(
        AgroBidDbContext dbContext,
        IHubContext<BiddingHub> hubContext)
    {
        _dbContext = dbContext;
        _hubContext = hubContext;
    }

    private async Task EnsureSupportTablesAndSeedAsync()
    {
        await _dbContext.Database.ExecuteSqlRawAsync(@"
            IF OBJECT_ID('dbo.CropReferencePrices', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.CropReferencePrices (
                    Id INT IDENTITY(1,1) PRIMARY KEY,
                    CropCode NVARCHAR(50) NOT NULL UNIQUE,
                    CropName NVARCHAR(150) NOT NULL,
                    GrowingRegion NVARCHAR(150) NOT NULL,
                    QualitySpec NVARCHAR(200) NOT NULL,
                    MinPricePerKg DECIMAL(18,2) NOT NULL,
                    MaxPricePerKg DECIMAL(18,2) NOT NULL,
                    RequiredColdTempCelsius DECIMAL(5,1) NOT NULL,
                    HarvestSeasonInfo NVARCHAR(250) NOT NULL,
                    CooperativeSource NVARCHAR(200) NOT NULL,
                    ImageUrl NVARCHAR(MAX) NOT NULL,
                    UpdatedByAdmin NVARCHAR(150) NOT NULL DEFAULT N'Nguyễn Chí Nghĩa',
                    UpdatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
                );

                INSERT INTO dbo.CropReferencePrices
                    (CropCode, CropName, GrowingRegion, QualitySpec, MinPricePerKg, MaxPricePerKg, RequiredColdTempCelsius, HarvestSeasonInfo, CooperativeSource, ImageUrl)
                VALUES
                    ('SAU_RIENG_RI6', N'Sầu riêng Ri6', N'Cai Lậy, Tiền Giang', N'Loại A (2–4 kg/trái, cơm vàng hạt lép)', 60000, 70000, 13.5, N'Rộ vụ chính T4–T6, vụ nghịch T10–T12', N'HTX Cai Lậy & Phong Điền cập nhật', './images/saurieng.jpg'),
                    ('XOAI_HOA_LOC', N'Xoài cát Hòa Lộc', N'Cao Lãnh, Đồng Tháp', N'Loại A (350–500 g/trái, Brix ≥ 16%)', 28000, 35000, 12.5, N'Chính vụ T2–T5, vụ thu đông T10–T12', N'HTX Cao Lãnh cập nhật', './images/xoaiA.jpg'),
                    ('BUOI_DA_XANH', N'Bưởi da xanh', N'Chợ Lách, Bến Tre', N'Loại A (1,2–1,6 kg/trái, ruột hồng đỏ)', 25000, 32000, 14.0, N'Thu hoạch quanh năm (Rộ nhất T8–T1)', N'HTX Chợ Lách cập nhật', './images/buoi.jpg'),
                    ('CAM_SANH_TRA_ON', N'Cam sành Trà Ôn', N'Trà Ôn, Vĩnh Long', N'Loại 1 (4–5 trái/kg, vỏ bóng mọng nước)', 12000, 16000, 11.5, N'Đang vào mùa (T3–T4 & T9–T11)', N'Liên hiệp HTX Trà Ôn cập nhật', './images/cam.jpg'),
                    ('DUA_HAU_KHONG_HAT', N'Dưa hấu không hạt', N'Long Mỹ, Hậu Giang', N'Loại 1 (2,5–4 kg/trái, ruột đỏ son)', 10000, 14000, 12.0, N'Đang vào mùa (T10–T3 năm sau)', N'HTX Long Mỹ cập nhật', './images/duahau.jpg');
            END
            ELSE
            BEGIN
                -- Mở rộng cột ImageUrl lên NVARCHAR(MAX) để lưu được cả ảnh thực tế tải lên từ máy tính (Base64) lẫn đường dẫn ./images/
                ALTER TABLE dbo.CropReferencePrices ALTER COLUMN ImageUrl NVARCHAR(MAX) NOT NULL;
            END

            IF OBJECT_ID('dbo.SupportMessages', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.SupportMessages (
                    Id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
                    ThreadId NVARCHAR(100) NOT NULL,
                    CustomerName NVARCHAR(150) NOT NULL,
                    CustomerPhone NVARCHAR(50) NOT NULL,
                    SenderRole NVARCHAR(30) NOT NULL,
                    MessageText NVARCHAR(1000) NOT NULL,
                    CreatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
                );
            END

            IF OBJECT_ID('dbo.SupportThreadTokens', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.SupportThreadTokens (
                    ThreadId NVARCHAR(100) PRIMARY KEY,
                    AccessTokenHash NVARCHAR(128) NOT NULL,
                    OwnerUserId UNIQUEIDENTIFIER NULL,
                    CreatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
                );
            END
        ");
    }

    [HttpGet("reference-prices")]
    [AllowAnonymous]
    public async Task<IActionResult> GetReferencePrices()
    {
        await EnsureSupportTablesAndSeedAsync();
        var list = await _dbContext.Database
            .SqlQueryRaw<CropReferencePriceDto>(
                @"SELECT Id, CropCode, CropName, GrowingRegion, QualitySpec,
                         MinPricePerKg, MaxPricePerKg, RequiredColdTempCelsius,
                         HarvestSeasonInfo, CooperativeSource, ImageUrl,
                         UpdatedByAdmin, UpdatedAtUtc
                  FROM dbo.CropReferencePrices
                  ORDER BY Id ASC")
            .ToListAsync();

        return Ok(list);
    }

    [HttpPut("reference-prices/{id:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> UpdateReferencePrice(int id, [FromBody] UpdateReferencePriceRequest req)
    {
        await EnsureSupportTablesAndSeedAsync();

        if (req.MinPricePerKg <= 0 || req.MaxPricePerKg < req.MinPricePerKg)
            return BadRequest(new { Error = "Khoảng giá tham khảo không hợp lệ (Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu)." });

        var adminDisplay = $"{User.GetFullName()} (Admin)";

        if (!string.IsNullOrWhiteSpace(req.ImageUrl))
        {
            await _dbContext.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.CropReferencePrices
                SET QualitySpec = {0},
                    MinPricePerKg = {1},
                    MaxPricePerKg = {2},
                    RequiredColdTempCelsius = {3},
                    HarvestSeasonInfo = {4},
                    CooperativeSource = {5},
                    ImageUrl = {6},
                    UpdatedByAdmin = {7},
                    UpdatedAtUtc = SYSUTCDATETIME()
                WHERE Id = {8}",
                req.QualitySpec.Trim(),
                req.MinPricePerKg,
                req.MaxPricePerKg,
                req.RequiredColdTempCelsius,
                req.HarvestSeasonInfo.Trim(),
                req.CooperativeSource.Trim(),
                req.ImageUrl.Trim(),
                adminDisplay,
                id);
        }
        else
        {
            await _dbContext.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.CropReferencePrices
                SET QualitySpec = {0},
                    MinPricePerKg = {1},
                    MaxPricePerKg = {2},
                    RequiredColdTempCelsius = {3},
                    HarvestSeasonInfo = {4},
                    CooperativeSource = {5},
                    UpdatedByAdmin = {6},
                    UpdatedAtUtc = SYSUTCDATETIME()
                WHERE Id = {7}",
                req.QualitySpec.Trim(),
                req.MinPricePerKg,
                req.MaxPricePerKg,
                req.RequiredColdTempCelsius,
                req.HarvestSeasonInfo.Trim(),
                req.CooperativeSource.Trim(),
                adminDisplay,
                id);
        }

        return Ok(new { Message = "Đã cập nhật bảng giá tham khảo thành công." });
    }

    [HttpPost("chat/auto-ask")]
    public async Task<IActionResult> AskChatbotAuto([FromBody] ChatbotAutoAskRequest req)
    {
        await EnsureSupportTablesAndSeedAsync();
        var prices = await _dbContext.Database
            .SqlQueryRaw<CropReferencePriceDto>(
                @"SELECT Id, CropCode, CropName, GrowingRegion, QualitySpec,
                         MinPricePerKg, MaxPricePerKg, RequiredColdTempCelsius,
                         HarvestSeasonInfo, CooperativeSource, ImageUrl,
                         UpdatedByAdmin, UpdatedAtUtc
                  FROM dbo.CropReferencePrices ORDER BY Id ASC")
            .ToListAsync();

        string q = (req.QuestionText ?? "").Trim().ToLowerInvariant();
        string preset = (req.SelectedPresetKey ?? "").Trim().ToUpperInvariant();
        string replyHtml;

        bool mentionsSpecificCrop = q.Contains("sầu") || q.Contains("xoài") || q.Contains("bưởi") || q.Contains("cam") || q.Contains("dưa");
        bool mentionsOutOfDomain = q.Contains("cổ phiếu") || q.Contains("chứng khoán") || q.Contains("vàng") || q.Contains("bitcoin") || q.Contains("xăng") || q.Contains("thời tiết") || q.Contains("bóng đá") || q.Contains("sao hỏa");
        bool asksAgriPriceOverview = !mentionsOutOfDomain && !mentionsSpecificCrop && (
            q.Contains("bảng giá") ||
            (q.Contains("giá") && (q.Contains("nông sản") || q.Contains("trái cây") || q.Contains("tham khảo") || q.Contains("quả") || q.Contains("đbscl") || q.Contains("mặt hàng") || q.Trim() == "giá"))
        );

        if (preset == "PRICE_ALL" || asksAgriPriceOverview)
        {
            var lines = prices.Select(p =>
                $"• <b>{p.CropName}</b> ({p.GrowingRegion}): <b>{p.MinPricePerKg:N0} – {p.MaxPricePerKg:N0} đ/kg</b>");
            replyHtml = "📊 <b>Bảng giá nông sản tham khảo tại ĐBSCL hôm nay (từ CSDL):</b><br/>" +
                        string.Join("<br/>", lines) +
                        "<br/><span class='text-[11px] text-stone-500'>💡 Giá trên là giá tham khảo độc lập tại HTX để thương lái và nhà vườn đối chiếu trước khi đấu giá.</span>";
        }
        else if (preset == "COLD_TEMP" || q.Contains("nhiệt độ") || q.Contains("bảo quản") || q.Contains("lạnh"))
        {
            var lines = prices.Select(p =>
                $"• <b>{p.CropName}:</b> Chuẩn lạnh <b>{p.RequiredColdTempCelsius:0.0}°C</b> ({p.QualitySpec})");
            replyHtml = "❄️ <b>Nhiệt độ bảo quản chuỗi cung ứng lạnh tiêu chuẩn (BR-05):</b><br/>" +
                        string.Join("<br/>", lines) +
                        "<br/><span class='text-[11px] text-stone-500'>🚛 Toàn bộ xe tải lạnh VRP trên AgroBid AI đều duy trì đúng dải nhiệt độ này từ vườn tới kho.</span>";
        }
        else if (preset == "SEASON_INFO" || q.Contains("mùa vụ") || q.Contains("thu hoạch") || q.Contains("tháng mấy"))
        {
            var lines = prices.Select(p =>
                $"• <b>{p.CropName}</b> ({p.GrowingRegion}): {p.HarvestSeasonInfo}");
            replyHtml = "🌾 <b>Lịch mùa vụ thu hoạch 5 nông sản chủ lực ĐBSCL:</b><br/>" +
                        string.Join("<br/>", lines);
        }
        else if (preset == "ESCROW_RULE" || q.Contains("cọc") || q.Contains("escrow") || q.Contains("thanh toán") || q.Contains("hoàn tiền"))
        {
            replyHtml = "🔒 <b>Quy định Tiền cọc 10% Ví Escrow (Quy tắc BR-02 & BR-03):</b><br/>" +
                        "1. Khi thương lái đặt giá, hệ thống tạm khóa <b>10% giá trị lô hàng</b> trong Ví Escrow.<br/>" +
                        "2. Nếu có người khác trả giá cao hơn, <b>10% tiền cọc được hoàn trả tự động ngay lập tức</b> (< 100ms).<br/>" +
                        "3. Khi nhận hàng tại vườn và quét mã QR (BR-06): Hàng đúng chuẩn Hộ chiếu AI sẽ giải ngân cho Nhà vườn; nếu sai lệch chất lượng, thương lái được hoàn 100% cọc.";
        }
        else if (preset == "SOFT_CLOSE" || q.Contains("đấu giá") || q.Contains("gia hạn") || q.Contains("15 giây") || q.Contains("luật"))
        {
            replyHtml = "⏱️ <b>Cơ chế Đấu giá Thời gian thực & Chống cướp giá (BR-04):</b><br/>" +
                        "• Thương lái trả giá theo đơn vị <b>đ/kg</b> (bước giá tối thiểu từ 200.000đ/lô).<br/>" +
                        "• Nếu có lượt đặt giá hợp lệ trong <b>15 giây cuối cùng</b>, đồng hồ tự động cộng thêm <b>+30 giây (Soft-Close)</b> để đảm bảo công bằng tuyệt đối.";
        }
        else if (preset == "CONTACT_ADMIN" || q.Contains("liên hệ") || q.Contains("admin") || q.Contains("số điện thoại") || q.Contains("hỗ trợ"))
        {
            replyHtml = "👨‍💻 <b>Thông tin Liên hệ Trực tiếp Quản trị viên Sàn AgroBid AI:</b><br/>" +
                        "• <b>Họ tên Admin:</b> Nguyễn Chí Nghĩa<br/>" +
                        "• <b>Hotline / Zalo:</b> <a href='tel:0917776313' class='text-[#1F6A43] font-bold underline'>0917776313</a><br/>" +
                        "• <b>Email:</b> <a href='mailto:nghia1111646@gmail.com' class='text-[#1F6A43] font-bold underline'>nghia1111646@gmail.com</a><br/>" +
                        "👉 Bạn cũng có thể bấm tab <b>'Chat trực tiếp Admin'</b> ngay phía trên để nhắn tin trực tiếp cho Admin Nguyễn Chí Nghĩa!";
        }
        else
        {
            var matchedCrop = prices.FirstOrDefault(p =>
                (q.Contains("sầu") && p.CropCode.Contains("SAU_RIENG")) ||
                (q.Contains("xoài") && p.CropCode.Contains("XOAI")) ||
                (q.Contains("bưởi") && p.CropCode.Contains("BUOI")) ||
                (q.Contains("cam") && p.CropCode.Contains("CAM")) ||
                (q.Contains("dưa") && p.CropCode.Contains("DUA")));

            if (matchedCrop is not null)
            {
                replyHtml = $"🍃 <b>Thông tin chuẩn CSDL về {matchedCrop.CropName}:</b><br/>" +
                            $"• <b>Vùng chuyên canh:</b> {matchedCrop.GrowingRegion}<br/>" +
                            $"• <b>Quy cách chuẩn:</b> {matchedCrop.QualitySpec}<br/>" +
                            $"• <b>Giá tham khảo:</b> <b class='text-[#1F6A43]'>{matchedCrop.MinPricePerKg:N0} – {matchedCrop.MaxPricePerKg:N0} đ/kg</b><br/>" +
                            $"• <b>Nhiệt độ bảo quản lạnh:</b> <b>{matchedCrop.RequiredColdTempCelsius:0.0}°C</b><br/>" +
                            $"• <b>Mùa vụ:</b> {matchedCrop.HarvestSeasonInfo}";
            }
            else
            {
                replyHtml = "🤖 <b>Trợ lý AI AgroBid:</b> Tôi có thể trả lời ngay lập tức về <b>Giá tham khảo</b>, <b>Nhiệt độ bảo quản lạnh</b>, <b>Mùa vụ 5 loại quả</b> hoặc <b>Quy định cọc 10% Escrow</b>.<br/>" +
                            "👉 Nếu bạn có thắc mắc chuyên sâu cần giải đáp riêng, hãy bấm nút <b>'💬 Chuyển sang Chat trực tiếp với Admin'</b> bên dưới hoặc gọi trực tiếp số <b>0917776313 (Admin Nguyễn Chí Nghĩa)</b> nhé!";
            }
        }

        return Ok(new { ReplyHtml = replyHtml, Timestamp = DateTime.UtcNow });
    }

    private static string ComputeTokenHash(string rawToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawToken));
        return Convert.ToHexString(bytes);
    }

    private static bool VerifyTokenHash(string? providedToken, string storedHash)
    {
        if (string.IsNullOrWhiteSpace(providedToken) || string.IsNullOrWhiteSpace(storedHash))
            return false;
        var providedHashBytes = Encoding.UTF8.GetBytes(ComputeTokenHash(providedToken.Trim()));
        var storedHashBytes = Encoding.UTF8.GetBytes(storedHash.Trim());
        return providedHashBytes.Length == storedHashBytes.Length &&
               CryptographicOperations.FixedTimeEquals(providedHashBytes, storedHashBytes);
    }

    private string? ReadProvidedThreadToken(string? bodyToken = null)
    {
        var headerToken = Request.Headers["X-Support-Thread-Token"].ToString().Trim();
        if (!string.IsNullOrWhiteSpace(headerToken))
            return headerToken;
        return string.IsNullOrWhiteSpace(bodyToken) ? null : bodyToken.Trim();
    }

    private Task<SupportThreadTokenRow?> LoadThreadTokenRowAsync(string threadId) =>
        _dbContext.Database
            .SqlQueryRaw<SupportThreadTokenRow>(
                "SELECT ThreadId, AccessTokenHash, OwnerUserId FROM dbo.SupportThreadTokens WHERE ThreadId = {0}",
                threadId)
            .FirstOrDefaultAsync();

    [HttpPost("chat/send")]
    [AllowAnonymous]
    public async Task<IActionResult> SendDirectMessage([FromBody] DirectSupportMessageRequest req)
    {
        await EnsureSupportTablesAndSeedAsync();

        if (string.IsNullOrWhiteSpace(req.MessageText))
            return BadRequest(new { Error = "Nội dung tin nhắn không được để trống." });

        var isAdmin = User.IsInRole("Admin");
        var currentUserId = User.GetUserId();
        var isAuthenticated = currentUserId != Guid.Empty;

        // Chặn người dùng thường giả mạo tin nhắn với vai trò Admin
        var role = string.Equals(req.SenderRole, "Admin", StringComparison.OrdinalIgnoreCase) && isAdmin
            ? "Admin"
            : "Customer";

        var threadId = string.IsNullOrWhiteSpace(req.ThreadId)
            ? $"guest-{Convert.ToHexString(RandomNumberGenerator.GetBytes(12)).ToLowerInvariant()}"
            : req.ThreadId.Trim();
        if (threadId.Length > 100)
            threadId = threadId[..100];

        var providedToken = ReadProvidedThreadToken(req.ThreadToken);
        string? issuedToken = null;

        if (!isAdmin)
        {
            if (threadId.StartsWith("user-", StringComparison.OrdinalIgnoreCase))
            {
                if (!isAuthenticated)
                {
                    return Unauthorized(new { Error = "Hội thoại gắn tài khoản thành viên yêu cầu đăng nhập." });
                }

                var userPhone = User.FindFirst("phone")?.Value?.Trim();
                if (string.IsNullOrWhiteSpace(userPhone) ||
                    !string.Equals(threadId, $"user-{userPhone}", StringComparison.OrdinalIgnoreCase))
                {
                    return StatusCode(403, new { Error = "Bạn không có quyền gửi tin vào hội thoại của tài khoản khác." });
                }
            }

            var existingToken = await LoadThreadTokenRowAsync(threadId);
            if (existingToken is null)
            {
                // Hội thoại cũ tồn tại trước khi có bảng token: chỉ Admin mới được tiếp tục để tránh chiếm quyền
                var legacyCount = await _dbContext.Database
                    .SqlQueryRaw<int>("SELECT COUNT(*) AS Value FROM dbo.SupportMessages WHERE ThreadId = {0}", threadId)
                    .FirstOrDefaultAsync();
                if (legacyCount > 0)
                {
                    return StatusCode(403, new { Error = "Hội thoại này đã tồn tại. Vui lòng khởi tạo phiên hỗ trợ mới." });
                }

                issuedToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
                var tokenHash = ComputeTokenHash(issuedToken);
                if (isAuthenticated)
                {
                    await _dbContext.Database.ExecuteSqlRawAsync(@"
                        INSERT INTO dbo.SupportThreadTokens (ThreadId, AccessTokenHash, OwnerUserId, CreatedAtUtc)
                        VALUES ({0}, {1}, {2}, SYSUTCDATETIME())",
                        threadId, tokenHash, currentUserId);
                }
                else
                {
                    await _dbContext.Database.ExecuteSqlRawAsync(@"
                        INSERT INTO dbo.SupportThreadTokens (ThreadId, AccessTokenHash, OwnerUserId, CreatedAtUtc)
                        VALUES ({0}, {1}, NULL, SYSUTCDATETIME())",
                        threadId, tokenHash);
                }
            }
            else
            {
                var isOwner = isAuthenticated && existingToken.OwnerUserId.HasValue && existingToken.OwnerUserId.Value == currentUserId;
                var hasValidToken = VerifyTokenHash(providedToken, existingToken.AccessTokenHash);
                if (!isOwner && !hasValidToken)
                {
                    return StatusCode(403, new { Error = "Bạn không có quyền gửi tin vào hội thoại hỗ trợ này." });
                }
            }
        }

        var msgId = Guid.NewGuid();
        var name = string.IsNullOrWhiteSpace(req.CustomerName) ? "Khách hàng ĐBSCL" : req.CustomerName.Trim();
        var phone = string.IsNullOrWhiteSpace(req.CustomerPhone) ? "Chưa cung cấp SĐT" : req.CustomerPhone.Trim();

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            INSERT INTO dbo.SupportMessages (Id, ThreadId, CustomerName, CustomerPhone, SenderRole, MessageText, CreatedAtUtc)
            VALUES ({0}, {1}, {2}, {3}, {4}, {5}, SYSUTCDATETIME())",
            msgId, threadId, name, phone, role, req.MessageText.Trim());

        var eventPayload = new
        {
            Id = msgId,
            ThreadId = threadId,
            CustomerName = name,
            CustomerPhone = phone,
            SenderRole = role,
            MessageText = req.MessageText.Trim(),
            CreatedAtUtc = DateTime.UtcNow
        };

        // M4-09: Chỉ gửi tới group riêng của hội thoại và group Admin, tuyệt đối không phát Clients.All lộ SĐT
        await _hubContext.Clients.Group($"support:{threadId}").SendAsync("SupportMessageEvent", eventPayload);
        await _hubContext.Clients.Group("support:admins").SendAsync("SupportMessageEvent", eventPayload);

        return Ok(new
        {
            eventPayload.Id,
            eventPayload.ThreadId,
            eventPayload.CustomerName,
            eventPayload.CustomerPhone,
            eventPayload.SenderRole,
            eventPayload.MessageText,
            eventPayload.CreatedAtUtc,
            ThreadToken = issuedToken
        });
    }

    [HttpGet("chat/messages/{threadId}")]
    [AllowAnonymous]
    public async Task<IActionResult> GetThreadMessages(string threadId)
    {
        await EnsureSupportTablesAndSeedAsync();

        var normalizedThread = (threadId ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(normalizedThread))
            return BadRequest(new { Error = "Thiếu mã hội thoại hỗ trợ." });

        var isAdmin = User.IsInRole("Admin");
        var currentUserId = User.GetUserId();
        var isAuthenticated = currentUserId != Guid.Empty;
        var providedToken = ReadProvidedThreadToken();

        if (!isAdmin)
        {
            var tokenRow = await LoadThreadTokenRowAsync(normalizedThread);
            if (tokenRow is null)
            {
                if (!isAuthenticated)
                    return Unauthorized(new { Error = "Vui lòng gửi tin nhắn hoặc đăng nhập để truy cập hội thoại hỗ trợ." });

                // Người dùng đã đăng nhập mở tab chat trước khi gửi tin đầu tiên -> trả rỗng cho chính thread chưa tồn tại
                var hasAnyLegacy = await _dbContext.Database
                    .SqlQueryRaw<int>("SELECT COUNT(*) AS Value FROM dbo.SupportMessages WHERE ThreadId = {0}", normalizedThread)
                    .FirstOrDefaultAsync();
                if (hasAnyLegacy > 0)
                    return StatusCode(403, new { Error = "Bạn không có quyền xem hội thoại hỗ trợ này." });

                return Ok(Array.Empty<SupportMessageDto>());
            }

            var isOwner = isAuthenticated && tokenRow.OwnerUserId.HasValue && tokenRow.OwnerUserId.Value == currentUserId;
            var hasValidToken = VerifyTokenHash(providedToken, tokenRow.AccessTokenHash);
            if (!isOwner && !hasValidToken)
            {
                return isAuthenticated
                    ? StatusCode(403, new { Error = "Bạn không có quyền xem hội thoại hỗ trợ này." })
                    : Unauthorized(new { Error = "Thiếu hoặc sai mã xác thực hội thoại hỗ trợ." });
            }
        }

        var msgs = await _dbContext.Database
            .SqlQueryRaw<SupportMessageDto>(
                @"SELECT Id, ThreadId, CustomerName, CustomerPhone, SenderRole, MessageText, CreatedAtUtc
                  FROM dbo.SupportMessages
                  WHERE ThreadId = {0}
                  ORDER BY CreatedAtUtc ASC",
                normalizedThread)
            .ToListAsync();

        return Ok(msgs);
    }

    [HttpGet("chat/threads")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> GetAllSupportThreads()
    {
        await EnsureSupportTablesAndSeedAsync();
        var threads = await _dbContext.Database
            .SqlQueryRaw<SupportThreadSummaryDto>(@"
                SELECT
                    m.ThreadId,
                    MAX(m.CustomerName) AS CustomerName,
                    MAX(m.CustomerPhone) AS CustomerPhone,
                    (SELECT TOP 1 s.MessageText FROM dbo.SupportMessages s WHERE s.ThreadId = m.ThreadId ORDER BY s.CreatedAtUtc DESC) AS LastMessage,
                    MAX(m.CreatedAtUtc) AS LastUpdatedAtUtc,
                    COUNT(*) AS TotalMessages
                FROM dbo.SupportMessages m
                GROUP BY m.ThreadId
                ORDER BY MAX(m.CreatedAtUtc) DESC")
            .ToListAsync();

        return Ok(threads);
    }
}