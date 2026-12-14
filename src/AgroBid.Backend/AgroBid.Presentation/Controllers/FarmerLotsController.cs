using System.Security.Cryptography;
using System.Text.Json;
using AgroBid.Application.Interfaces;
using AgroBid.Domain.Common;
using AgroBid.Domain.Entities;
using AgroBid.Infrastructure.Persistence;
using AgroBid.Presentation.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Controllers;

/// <summary>
/// Quản lý vòng đời Lô nông sản: Kiểm định ảnh AI, Đăng lô 3 chạm (Nhà vườn),
/// Hàng đợi hậu kiểm duyệt/từ chối (Quản trị viên) và xác nhận cấp mã QR bàn giao Bước 1 (Nhà vườn).
/// </summary>
[ApiController]
[Route("api/v1/sessions")]
public class FarmerLotsController : ControllerBase
{
    private static readonly SemaphoreSlim AiInspectionConcurrencyGate = new(3, 3);
    private const int MaxBatchImages = 5;
    private const int MaxImageSizeBytes = 2 * 1024 * 1024; // 2 MB sau khi nén từ client

    private readonly AgroBidDbContext _dbContext;
    private readonly IAuctionBiddingRepository _repository;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IOutboxEventWriter _outboxWriter;

    public FarmerLotsController(
        AgroBidDbContext dbContext,
        IAuctionBiddingRepository repository,
        IHttpClientFactory httpClientFactory,
        IOutboxEventWriter outboxWriter)
    {
        _dbContext = dbContext;
        _repository = repository;
        _httpClientFactory = httpClientFactory;
        _outboxWriter = outboxWriter;
    }

    [HttpPost("inspect-batch")]
    [Authorize(Roles = "Farmer")]
    [EnableRateLimiting("ai-inspect-policy")]
    public async Task<IActionResult> InspectBatchOnServer([FromBody] BatchInspectRequest request)
    {
        var farmerId = User.GetUserId();
        if (farmerId == Guid.Empty)
            return Unauthorized(new { Error = "Phiên đăng nhập không hợp lệ." });

        if (request.Images is null || request.Images.Count == 0)
            return BadRequest(new { Error = "Vui lòng gửi ít nhất 1 bức ảnh để hệ thống kiểm định." });

        if (request.Images.Count > MaxBatchImages)
            return BadRequest(new { Error = $"Mỗi lần kiểm định chỉ hỗ trợ tối đa {MaxBatchImages} ảnh." });

        // AI-05: Chặn tệp vượt dung lượng và tệp giả dạng ảnh theo Magic Bytes (JPEG/PNG/WebP)
        foreach (var img in request.Images)
        {
            if (!SessionSharedHelpers.ValidateImageBase64AndMagicBytes(img.Base64DataUrl, MaxImageSizeBytes, out var imgErr))
                return BadRequest(new { Error = $"Ảnh '{img.FileName}': {imgErr}" });
        }

        // AI-03: Giới hạn đồng thời lượt gọi mô hình AI tránh nghẽn CPU kéo treo API .NET
        if (!await AiInspectionConcurrencyGate.WaitAsync(TimeSpan.FromSeconds(2)))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                Error = "Hệ thống AI kiểm định đang xử lý nhiều lô hàng cùng lúc. Vui lòng thử lại sau 10 giây (dữ liệu bạn nhập vẫn được giữ nguyên)."
            });
        }

        try
        {
            var apiKey = !string.IsNullOrWhiteSpace(request.GeminiApiKey)
                ? request.GeminiApiKey.Trim()
                : Environment.GetEnvironmentVariable("GEMINI_API_KEY");

            var reports = new List<SingleImageAiReportDto>();
            string engineName = "AgroBid Fruit-Body Masking & Enclosed Lesion Engine (.NET 9 Fallback)";
            BatchInspectResponseDto? summary = null;

            // Ưu tiên 1: Nếu có Gemini API Key -> Multimodal Vision
            if (!string.IsNullOrWhiteSpace(apiKey))
            {
                try
                {
                    var geminiReports = await VisionInspectionFallbackHelper.TryInspectWithGeminiVisionServerAsync(request.Images, apiKey);
                    if (geminiReports is not null && geminiReports.Count == request.Images.Count)
                    {
                        reports = geminiReports;
                        engineName = "Google Gemini 2.5 Flash Multimodal Vision (.NET 9 Server Integration)";
                    }
                }
                catch { }
            }

            // Ưu tiên 2 (Mặc định chính): Gọi Microservice AI Python (YOLOv11n + OpenCLIP ViT-B-32 + OpenCV)
            if (reports.Count == 0)
            {
                try
                {
                    summary = await VisionInspectionFallbackHelper.TryInspectWithPythonAiMicroserviceAsync(_httpClientFactory, request.Images);
                }
                catch (TaskCanceledException)
                {
                    return StatusCode(StatusCodes.Status503ServiceUnavailable, new
                    {
                        Error = "Dịch vụ AI kiểm định phản hồi quá thời gian cho phép (20 giây). Vui lòng thử lại sau giây lát."
                    });
                }
                catch { }
            }

            // Ưu tiên 3 (Fallback khi Python AI Service chưa khởi chạy)
            if (summary is null)
            {
                if (reports.Count == 0)
                {
                    for (int i = 0; i < request.Images.Count; i++)
                    {
                        reports.Add(VisionInspectionFallbackHelper.AnalyzeByFruitBodyIsolationEngine(request.Images[i], i + 1));
                    }
                }

                summary = VisionInspectionFallbackHelper.SynthesizeBatchOnServer(reports, engineName);
            }

            var responseWithTicket = await IssueInspectionTicketIfEligibleAsync(farmerId, summary);
            return Ok(responseWithTicket);
        }
        finally
        {
            AiInspectionConcurrencyGate.Release();
        }
    }

    private async Task<BatchInspectResponseDto> IssueInspectionTicketIfEligibleAsync(
        Guid farmerId,
        BatchInspectResponseDto summary)
    {
        var isEligible = !string.Equals(summary.RoutingStatus, "REJECTED", StringComparison.OrdinalIgnoreCase)
            && summary.ConfidenceScore >= 50m
            && !string.IsNullOrWhiteSpace(summary.DetectedCropFullName);

        if (!isEligible)
        {
            return summary with
            {
                InspectionTicketId = null,
                InspectionTicketExpiresAtUtc = null
            };
        }

        var ticketId = Guid.NewGuid();
        var expiresAtUtc = DateTime.UtcNow.AddMinutes(15);
        var cropKey = string.IsNullOrWhiteSpace(summary.DominantCropKey) ? "unknown" : summary.DominantCropKey.Trim();
        var cropFullName = summary.DetectedCropFullName.Trim();
        var unitPriceFloor = summary.UnitPriceFloor > 0m
            ? summary.UnitPriceFloor
            : ResolveUnitPriceFloorFromCropName(cropFullName);

        var bboxUrl = !string.IsNullOrWhiteSpace(summary.PrimaryBoundingBoxImageUrl)
            ? summary.PrimaryBoundingBoxImageUrl.Trim()
            : summary.ImageReports
                .FirstOrDefault(r => !string.IsNullOrWhiteSpace(r.BoundingBoxImageUrl))
                ?.BoundingBoxImageUrl?.Trim()
              ?? string.Empty;

        var explanation = string.IsNullOrWhiteSpace(summary.Explanation)
            ? $"Kết quả kiểm định AI: {cropFullName} ({summary.ConfidenceScore:F1}%)."
            : (summary.Explanation.Length > 980 ? summary.Explanation[..980] : summary.Explanation);

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            INSERT INTO dbo.AiInspectionTickets
                (TicketId, FarmerId, DetectedCropKey, DetectedCropFullName, ConfidenceScore, UniformityRatio, DefectRate, UnitPriceFloor, BoundingBoxImageUrl, Explanation, CreatedAtUtc, ExpiresAtUtc, IsConsumed)
            VALUES
                ({0}, {1}, {2}, {3}, {4}, {5}, {6}, {7}, {8}, {9}, SYSUTCDATETIME(), {10}, 0);",
            ticketId,
            farmerId,
            cropKey,
            cropFullName,
            Math.Round(summary.ConfidenceScore, 2),
            Math.Round(summary.UniformityRatio, 2),
            Math.Round(summary.DefectRate, 2),
            unitPriceFloor,
            bboxUrl,
            explanation,
            expiresAtUtc);

        return summary with
        {
            InspectionTicketId = ticketId,
            InspectionTicketExpiresAtUtc = expiresAtUtc
        };
    }

    private static decimal ResolveUnitPriceFloorFromCropName(string cropName) =>
        cropName.Contains("Sầu riêng", StringComparison.OrdinalIgnoreCase) ? 65000m
        : cropName.Contains("Xoài", StringComparison.OrdinalIgnoreCase) ? 32000m
        : cropName.Contains("Bưởi", StringComparison.OrdinalIgnoreCase) ? 28000m
        : cropName.Contains("Cam", StringComparison.OrdinalIgnoreCase) ? 14000m
        : 12000m;

    [HttpPost("create-with-ai")]
    [Authorize(Roles = "Farmer")]
    public async Task<IActionResult> CreateLotWithAiInspection([FromBody] CreateLotThreeTouchRequest request)
    {
        try
        {
            // 1. Chống IDOR: luôn lấy FarmerId trực tiếp từ JWT claim
            var farmerId = User.GetUserId();
            if (farmerId == Guid.Empty)
                return Unauthorized(new { Error = "Phiên đăng nhập không hợp lệ." });

            // 2. Kiểm tra hợp lệ toàn bộ trường nhập tay TRƯỚC KHI tiêu thụ phiếu AI để tránh làm mất vé khi người dùng nhập sai
            if (request.EstimatedWeightKg <= 0m || request.EstimatedWeightKg > 500_000m)
                return BadRequest(new { Error = "Sản lượng ước tính phải lớn hơn 0 kg và không vượt quá 500.000 kg." });

            if (request.RequiredColdTempCelsius < -10m || request.RequiredColdTempCelsius > 30m)
                return BadRequest(new { Error = "Nhiệt độ bảo quản lạnh phải nằm trong khoảng từ -10°C đến 30°C." });

            if (request.AuctionDurationMinutes <= 0 || request.AuctionDurationMinutes > 10080)
                return BadRequest(new { Error = "Thời lượng phiên đấu giá không hợp lệ." });

            if (!request.InspectionTicketId.HasValue || request.InspectionTicketId.Value == Guid.Empty)
                return BadRequest(new { Error = "Thiếu mã phiếu kiểm định AI (InspectionTicketId). Vui lòng tải ảnh để hệ thống kiểm định trước khi đăng lô." });

            if (request.UploadedImages is not null && request.UploadedImages.Count > 0)
            {
                if (request.UploadedImages.Count > MaxBatchImages)
                    return BadRequest(new { Error = $"Chỉ cho phép lưu tối đa {MaxBatchImages} ảnh cho mỗi lô nông sản." });

                foreach (var imgData in request.UploadedImages)
                {
                    if (!SessionSharedHelpers.ValidateImageBase64AndMagicBytes(imgData, MaxImageSizeBytes, out var imgErr))
                        return BadRequest(new { Error = $"Ảnh đính kèm lô hàng không hợp lệ: {imgErr}" });
                }
            }

            // 3. Tra cứu và xác thực phiếu kiểm định AI do server cấp phát (TTL 15 phút, gắn chặt FarmerId, dùng 1 lần)
            var ticketId = request.InspectionTicketId.Value;
            var ticket = await _dbContext.Database
                .SqlQueryRaw<AiInspectionTicketRowDto>(@"
                    SELECT TOP 1
                        TicketId,
                        FarmerId,
                        DetectedCropKey,
                        DetectedCropFullName,
                        ConfidenceScore,
                        UniformityRatio,
                        DefectRate,
                        UnitPriceFloor,
                        BoundingBoxImageUrl,
                        Explanation,
                        ExpiresAtUtc,
                        IsConsumed
                    FROM dbo.AiInspectionTickets
                    WHERE TicketId = {0}",
                    ticketId)
                .FirstOrDefaultAsync();

            if (ticket is null)
                return BadRequest(new { Error = "Mã phiếu kiểm định AI không tồn tại trên hệ thống." });

            if (ticket.FarmerId != farmerId)
                return BadRequest(new { Error = "Mã phiếu kiểm định AI không thuộc tài khoản Nhà vườn hiện tại." });

            if (ticket.IsConsumed)
                return BadRequest(new { Error = "Mã phiếu kiểm định AI này đã được sử dụng (mỗi phiếu chỉ có hiệu lực 1 lần)." });

            if (ticket.ExpiresAtUtc <= DateTime.UtcNow)
                return BadRequest(new { Error = "Mã phiếu kiểm định AI đã hết hạn (quá 15 phút). Vui lòng kiểm định lại hình ảnh." });

            if (ticket.ConfidenceScore < 50m)
                return BadRequest(new { Error = "Phiếu kiểm định AI có điểm tin cậy dưới 50%, không đủ điều kiện đăng lô." });

            await SessionSharedHelpers.EnsureWalletExistsInDbAsync(_dbContext, farmerId, 0m);

            // 4. Đọc 100% thông tin nông sản, đơn giá sàn và chỉ số AI từ phiếu trên server (bỏ qua hoàn toàn dữ liệu AI/tên quả từ client)
            var trustedCropName = ticket.DetectedCropFullName.Trim();
            var basePricePerKg = ticket.UnitPriceFloor > 0m
                ? ticket.UnitPriceFloor
                : ResolveUnitPriceFloorFromCropName(trustedCropName);

            var floor = SessionSharedHelpers.RoundToNearestTenThousand(basePricePerKg * request.EstimatedWeightKg);
            var step = Math.Max(200000m, SessionSharedHelpers.RoundToNearestTenThousand(floor * 0.01m));

            var conf = Math.Round(ticket.ConfidenceScore, 1);
            var unif = Math.Round(ticket.UniformityRatio, 1);
            var defect = Math.Round(ticket.DefectRate, 1);
            var grade = conf >= 80m ? "GradeA_Premium" : conf >= 50m ? "GradeB_Standard" : "Unverified";

            if (grade == "GradeB_Standard")
                floor = SessionSharedHelpers.RoundToNearestTenThousand(floor * 0.88m);

            var resolvedBboxUrl = !string.IsNullOrWhiteSpace(ticket.BoundingBoxImageUrl)
                ? ticket.BoundingBoxImageUrl.Trim()
                : "/uploads/ai-passports/" + (string.IsNullOrWhiteSpace(request.ImageFileName) ? "verified.jpg" : request.ImageFileName.Trim());

            var trustedExplanation = !string.IsNullOrWhiteSpace(ticket.Explanation)
                ? ticket.Explanation
                : $"Độ tin cậy kiểm định {conf}% ({grade}), chuyển hàng đợi hậu kiểm.";

            var aiResult = new AiVisionGradingResultDto(
                grade, conf, unif, defect,
                resolvedBboxUrl,
                floor, step,
                conf >= 50m ? "ADMIN_REVIEW_REQUIRED" : "REJECTED_RETAKE_PHOTO",
                trustedExplanation);

            var parsedGrade = Enum.TryParse<LotQualityGrade>(aiResult.AssignedGrade, out var g)
                ? g
                : LotQualityGrade.Unverified;

            var originForGeo = (request.CustomOrigin ?? trustedCropName).ToLowerInvariant();
            var resolvedGeo =
                originForGeo.Contains("cai lậy") || originForGeo.Contains("tiền giang") || originForGeo.Contains("sầu")
                    ? "10.4055,106.1189"
                : originForGeo.Contains("cao lãnh") || originForGeo.Contains("đồng tháp") || originForGeo.Contains("xoài")
                    ? "10.4578,105.6325"
                : originForGeo.Contains("chợ lách") || originForGeo.Contains("bến tre") || originForGeo.Contains("bưởi")
                    ? "10.2564,106.1322"
                : originForGeo.Contains("trà ôn") || originForGeo.Contains("vĩnh long") || originForGeo.Contains("cam")
                    ? "9.9675,105.9206"
                : originForGeo.Contains("long mỹ") || originForGeo.Contains("hậu giang") || originForGeo.Contains("dưa")
                    ? "9.6714,105.5656"
                : "10.0452,105.7469";

            // 5. Bọc chung thao tác tiêu thụ phiếu nguyên tử + tạo Lô/Hộ chiếu trong 1 Transaction duy nhất
            await using var tx = await _dbContext.Database.BeginTransactionAsync();

            var consumedRows = await _dbContext.Database.ExecuteSqlRawAsync(@"
                UPDATE dbo.AiInspectionTickets
                SET IsConsumed = 1, ConsumedAtUtc = SYSUTCDATETIME()
                WHERE TicketId = {0}
                  AND FarmerId = {1}
                  AND IsConsumed = 0
                  AND ExpiresAtUtc > SYSUTCDATETIME()
                  AND ConfidenceScore >= 50;",
                ticketId, farmerId);

            if (consumedRows == 0)
            {
                await tx.RollbackAsync();
                return BadRequest(new { Error = "Mã phiếu kiểm định AI không còn hợp lệ hoặc đã được sử dụng trước đó." });
            }

            var lot = new AuctionLot(
                farmerId,
                trustedCropName,
                request.EstimatedWeightKg,
                resolvedGeo,
                request.RequiredColdTempCelsius,
                DateTime.UtcNow.AddHours(-1),
                72);

            var passport = new AiQualityPassport(
                lot.Id,
                parsedGrade,
                aiResult.ConfidenceScore,
                aiResult.UniformityRatio,
                aiResult.DefectRate,
                aiResult.BoundingBoxImageUrl,
                aiResult.SuggestedFloorPrice);

            lot.AttachAiPassportAndEvaluateGate(passport);

            await _repository.AddLotAndSessionAsync(lot, passport, null);
            await _dbContext.SaveChangesAsync();

            await _dbContext.Database.ExecuteSqlRawAsync(
                "UPDATE dbo.AuctionLots SET Status = 'PendingAdminReview' WHERE Id = {0}",
                lot.Id);

            string? imagesJson = null;
            if (request.UploadedImages is not null && request.UploadedImages.Count > 0)
            {
                imagesJson = JsonSerializer.Serialize(request.UploadedImages);
            }

            string? cleanOrigin = !string.IsNullOrWhiteSpace(request.CustomOrigin)
                ? request.CustomOrigin.Trim()
                : null;

            await _dbContext.Database.ExecuteSqlRawAsync(@"
                IF EXISTS (SELECT 1 FROM dbo.LotCustomMetadata WHERE LotId = {0})
                    UPDATE dbo.LotCustomMetadata SET CustomOrigin = {1}, ImagesJson = {2}, UpdatedAtUtc = SYSUTCDATETIME() WHERE LotId = {0};
                ELSE
                    INSERT INTO dbo.LotCustomMetadata (LotId, CustomOrigin, ImagesJson, BidCount, UpdatedAtUtc)
                    VALUES ({0}, {1}, {2}, 1, SYSUTCDATETIME());",
                lot.Id, cleanOrigin ?? "", imagesJson ?? "");

            await tx.CommitAsync();

            if (request.UploadedImages is not null && request.UploadedImages.Count > 0)
                SessionSharedHelpers.LotImagesStore[lot.Id] = request.UploadedImages;
            if (!string.IsNullOrWhiteSpace(cleanOrigin))
                SessionSharedHelpers.LotOriginStore[lot.Id] = cleanOrigin;

            return Ok(new
            {
                LotId = lot.Id,
                SessionId = (Guid?)null,
                LotStatus = "PendingAdminReview",
                CropName = trustedCropName,
                InspectionTicketId = ticketId,
                AiPassport = aiResult
            });
        }
        catch (Exception ex)
        {
            return BadRequest(new { Error = ex.Message });
        }
    }

    [HttpGet("my-lots")]
    [Authorize(Roles = "Farmer")]
    public async Task<IActionResult> GetFarmerOwnLots()
    {
        var farmerId = User.GetUserId();

        var lots = await _dbContext.Database
            .SqlQueryRaw<FarmerLotRowDto>(@"
                SELECT
                    l.Id AS LotId,
                    l.CropName,
                    l.EstimatedWeightKg,
                    l.RequiredColdTempCelsius,
                    l.Status AS LotStatus,
                    ISNULL(p.AssignedGrade, 'Unverified') AS AssignedGrade,
                    ISNULL(p.ConfidenceScore, 0) AS ConfidenceScore,
                    ISNULL(p.UniformityRatio, 0) AS UniformityRatio,
                    ISNULL(p.DefectRate, 0) AS DefectRate,
                    ISNULL(p.SuggestedFloorPrice, 0) AS SuggestedFloorPrice,
                    ISNULL(p.BoundingBoxImageUrl, N'') AS BoundingBoxImageUrl,
                    l.CreatedAtUtc,
                    s.Id AS SessionId,
                    s.CurrentHighestBid,
                    s.Status AS SessionStatus,
                    s.EndTimeUtc,
                    s.CurrentLeaderBuyerId AS LeaderBuyerId,
                    h.QrCode AS HandoverQrCode,
                    ISNULL(h.IsFarmerConfirmed, CAST(0 AS BIT)) AS IsFarmerConfirmedHandover,
                    h.ExpiresAtUtc AS HandoverQrExpiresAtUtc,
                    h.SettledAtUtc AS HandoverSettledAtUtc
                FROM dbo.AuctionLots l
                LEFT JOIN dbo.AiQualityPassports p ON l.Id = p.LotId
                LEFT JOIN dbo.AuctionSessions s ON l.Id = s.LotId
                LEFT JOIN dbo.HandoverQrCodes h ON s.Id = h.SessionId
                WHERE l.FarmerId = {0}
                ORDER BY l.CreatedAtUtc DESC",
                farmerId)
            .ToListAsync();

        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);
        var result = lots.Select(item =>
        {
            List<string> imgs = new();
            string? origin = null;
            if (metaMap.TryGetValue(item.LotId, out var m))
            {
                origin = m.CustomOrigin;
                if (!string.IsNullOrWhiteSpace(m.ImagesJson))
                {
                    try { imgs = JsonSerializer.Deserialize<List<string>>(m.ImagesJson) ?? new(); } catch { }
                }
            }
            return new
            {
                item.LotId,
                item.CropName,
                item.EstimatedWeightKg,
                item.RequiredColdTempCelsius,
                item.LotStatus,
                item.AssignedGrade,
                item.ConfidenceScore,
                item.UniformityRatio,
                item.DefectRate,
                item.SuggestedFloorPrice,
                item.BoundingBoxImageUrl,
                item.CreatedAtUtc,
                item.SessionId,
                item.CurrentHighestBid,
                item.SessionStatus,
                item.EndTimeUtc,
                item.LeaderBuyerId,
                item.HandoverQrCode,
                item.IsFarmerConfirmedHandover,
                item.HandoverQrExpiresAtUtc,
                item.HandoverSettledAtUtc,
                UploadedImages = imgs,
                CustomOrigin = origin
            };
        });

        return Ok(result);
    }

    [HttpGet("pending-review")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> GetPendingReviewLots()
    {
        var pendingList = await _dbContext.Database
            .SqlQueryRaw<PendingReviewLotDto>(@"
                SELECT
                    l.Id AS LotId,
                    l.CropName,
                    l.EstimatedWeightKg,
                    l.RequiredColdTempCelsius,
                    p.AssignedGrade,
                    p.ConfidenceScore,
                    p.UniformityRatio,
                    p.DefectRate,
                    ISNULL(p.BoundingBoxImageUrl, N'') AS BoundingBoxImageUrl,
                    p.SuggestedFloorPrice,
                    l.CreatedAtUtc
                FROM dbo.AuctionLots l
                INNER JOIN dbo.AiQualityPassports p ON l.Id = p.LotId
                WHERE l.Status = 'PendingAdminReview'
                ORDER BY l.CreatedAtUtc DESC")
            .ToListAsync();

        var metaMap = await SessionSharedHelpers.LoadAllLotMetadataMapAsync(_dbContext);

        var enriched = pendingList.Select(p =>
        {
            List<string> resolvedImages = new();
            string? resolvedOrigin = null;

            if (metaMap.TryGetValue(p.LotId, out var dbMeta))
            {
                resolvedOrigin = dbMeta.CustomOrigin;
                if (!string.IsNullOrWhiteSpace(dbMeta.ImagesJson))
                {
                    try { resolvedImages = JsonSerializer.Deserialize<List<string>>(dbMeta.ImagesJson) ?? new List<string>(); }
                    catch { }
                }
            }

            if (resolvedImages.Count == 0 && SessionSharedHelpers.LotImagesStore.TryGetValue(p.LotId, out var lImgs))
                resolvedImages = lImgs;
            if (string.IsNullOrWhiteSpace(resolvedOrigin) && SessionSharedHelpers.LotOriginStore.TryGetValue(p.LotId, out var lOrig))
                resolvedOrigin = lOrig;

            return new
            {
                p.LotId,
                p.CropName,
                p.EstimatedWeightKg,
                p.RequiredColdTempCelsius,
                p.AssignedGrade,
                p.ConfidenceScore,
                p.UniformityRatio,
                p.DefectRate,
                p.BoundingBoxImageUrl,
                p.SuggestedFloorPrice,
                p.CreatedAtUtc,
                UploadedImages = resolvedImages,
                CustomOrigin = resolvedOrigin
            };
        });

        return Ok(enriched);
    }

    [HttpPost("approve-review/{lotId:guid}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> ApprovePendingLot(Guid lotId)
    {
        try
        {
            var lot = await _repository.GetLotByIdAsync(lotId);
            if (lot is null)
                return NotFound(new { Error = "Không tìm thấy lô nông sản cần duyệt." });

            var passport = await _dbContext.AiQualityPassports.FirstOrDefaultAsync(p => p.LotId == lotId);
            var floorPrice = passport?.SuggestedFloorPrice ?? (lot.EstimatedWeightKg * 30000m);
            var stepPrice = Math.Max(200000m, SessionSharedHelpers.RoundToNearestTenThousand(floorPrice * 0.01m));

            await _dbContext.Database.ExecuteSqlRawAsync(
                "UPDATE dbo.AuctionLots SET Status = 'ApprovedReady' WHERE Id = {0}",
                lotId);

            var newSession = new AuctionSession(
                lot.Id,
                floorPrice,
                stepPrice,
                DateTime.UtcNow,
                DateTime.UtcNow.AddMinutes(45),
                lot.GetFreshnessWindow());

            await _dbContext.AuctionSessions.AddAsync(newSession);
            await _outboxWriter.EnqueueAsync("LotApprovedIntegrationEvent", new
            {
                LotId = lot.Id,
                SessionId = newSession.Id,
                CropName = lot.CropName,
                FloorPrice = floorPrice,
                MinStepPrice = stepPrice,
                ApprovedAtUtc = DateTime.UtcNow
            });
            await _dbContext.SaveChangesAsync();

            if (SessionSharedHelpers.LotImagesStore.TryGetValue(lot.Id, out var imgs))
                SessionSharedHelpers.SessionImagesStore[newSession.Id] = imgs;
            if (SessionSharedHelpers.LotOriginStore.TryGetValue(lot.Id, out var orig))
                SessionSharedHelpers.SessionOriginStore[newSession.Id] = orig;

            return Ok(new
            {
                LotId = lot.Id,
                SessionId = newSession.Id,
                Message = $"Đã hậu kiểm và chính thức mở phiên đấu giá cho lô '{lot.CropName}' trên Chợ nông sản!"
            });
        }
        catch (Exception ex)
        {
            return BadRequest(new { Error = "Lỗi duyệt lô hàng: " + ex.Message });
        }
    }

    [HttpPost("reject-review/{lotId:guid}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> RejectPendingLot(Guid lotId)
    {
        SessionSharedHelpers.LotImagesStore.TryRemove(lotId, out _);
        SessionSharedHelpers.LotOriginStore.TryRemove(lotId, out _);

        await _dbContext.Database.ExecuteSqlRawAsync(@"
            DELETE FROM dbo.LotCustomMetadata WHERE LotId = {0};
            DELETE FROM dbo.AiQualityPassports WHERE LotId = {0};
            DELETE FROM dbo.AuctionLots WHERE Id = {0};
        ", lotId);

        return Ok(new { Message = "Đã từ chối và gỡ bỏ hồ sơ lô hàng khỏi hàng đợi hậu kiểm." });
    }

    /// <summary>
    /// Bàn giao QR 2 phía (Bước 1 - Nhà vườn): Chỉ chủ lô hàng xác nhận sau khi phiên ĐÃ CHỐT (Completed).
    /// OPS-01: Mã QR sinh bằng CSPRNG (RandomNumberGenerator, không đoán được theo SessionId) kèm thời hạn hiệu lực 24 giờ.
    /// </summary>
    [HttpPost("{sessionId:guid}/farmer-confirm-handover")]
    [Authorize(Roles = "Farmer")]
    public async Task<IActionResult> FarmerConfirmHandover(Guid sessionId)
    {
        var farmerId = User.GetUserId();
        var session = await _repository.GetSessionByIdAsync(sessionId);
        if (session is null)
            return NotFound(new { Error = "Không tìm thấy phiên đấu giá." });

        var lot = await _repository.GetLotByIdAsync(session.LotId);
        if (lot is null)
            return NotFound(new { Error = "Không tìm thấy lô nông sản." });

        if (lot.FarmerId != farmerId)
            return Forbid();

        if (!session.CurrentLeaderBuyerId.HasValue)
            return BadRequest(new { Error = "Phiên đấu giá chưa có thương lái đặt giá, chưa thể tạo mã bàn giao." });

        if (session.Status == AuctionSessionStatus.Settled)
            return BadRequest(new { Error = "Phiên đấu giá này đã hoàn tất bàn giao QR và giải ngân trước đó." });

        if (session.Status == AuctionSessionStatus.Cancelled)
            return BadRequest(new { Error = "Phiên đấu giá đã bị hủy, không thể tạo mã bàn giao." });

        if (session.Status != AuctionSessionStatus.Completed)
            return BadRequest(new { Error = "Phiên đấu giá chưa kết thúc. Chỉ có thể xác nhận bàn giao và cấp mã QR sau khi phiên đã chốt người thắng (Completed)." });

        var existingQr = await _dbContext.Database
            .SqlQueryRaw<HandoverQrRowDto>(
                @"SELECT SessionId, LotId, FarmerId, QrCode, IsFarmerConfirmed, ConfirmedAtUtc, ExpiresAtUtc, SettledAtUtc, SettlementScenario
                  FROM dbo.HandoverQrCodes WHERE SessionId = {0}",
                sessionId)
            .FirstOrDefaultAsync();

        if (existingQr is not null && existingQr.SettledAtUtc.HasValue)
            return BadRequest(new { Error = "Mã QR của phiên này đã được tất toán trước đó." });

        // Nếu mã QR đã cấp vẫn còn hạn -> trả lại nguyên mã cũ; nếu chưa có hoặc đã quá hạn 24h -> cấp mã CSPRNG mới
        string qrCode;
        DateTime expiresAtUtc;
        if (existingQr is not null && existingQr.IsFarmerConfirmed && existingQr.ExpiresAtUtc.HasValue && existingQr.ExpiresAtUtc.Value > DateTime.UtcNow)
        {
            qrCode = existingQr.QrCode;
            expiresAtUtc = existingQr.ExpiresAtUtc.Value;
        }
        else
        {
            qrCode = "AGRO-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(6));
            expiresAtUtc = DateTime.UtcNow.AddHours(24);

            await _dbContext.Database.ExecuteSqlRawAsync(@"
                IF EXISTS (SELECT 1 FROM dbo.HandoverQrCodes WHERE SessionId = {0})
                    UPDATE dbo.HandoverQrCodes
                    SET QrCode = {3}, IsFarmerConfirmed = 1, ConfirmedAtUtc = SYSUTCDATETIME(), ExpiresAtUtc = {4}
                    WHERE SessionId = {0} AND SettledAtUtc IS NULL;
                ELSE
                    INSERT INTO dbo.HandoverQrCodes (SessionId, LotId, FarmerId, QrCode, IsFarmerConfirmed, ConfirmedAtUtc, ExpiresAtUtc)
                    VALUES ({0}, {1}, {2}, {3}, 1, SYSUTCDATETIME(), {4});",
                sessionId, lot.Id, farmerId, qrCode, expiresAtUtc);
        }

        return Ok(new
        {
            SessionId = sessionId,
            LotId = lot.Id,
            QrCode = qrCode,
            IsFarmerConfirmed = true,
            ConfirmedAtUtc = DateTime.UtcNow,
            ExpiresAtUtc = expiresAtUtc,
            Message = "Đã xác nhận sẵn sàng bàn giao. Mã QR có hiệu lực trong 24 giờ — chỉ cung cấp trực tiếp cho tài xế vận chuyển tại vườn."
        });
    }
}
