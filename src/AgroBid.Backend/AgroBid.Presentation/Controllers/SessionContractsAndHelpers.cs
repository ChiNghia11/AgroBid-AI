using System.Collections.Concurrent;
using AgroBid.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Controllers;

public record RegisterUserRequest(
    string FullName,
    string PhoneNumber,
    string Email,
    string Password,
    string Role);

public record LoginUserRequest(string PhoneNumber, string Password);

public record WalletTxRequest(decimal Amount);

public record ImageHybridInspectionPayload(
    string FileName,
    string Resolution,
    string Base64DataUrl,
    string RgbGrid64Base64);

public record BatchInspectRequest(
    List<ImageHybridInspectionPayload> Images,
    string? GeminiApiKey = null);

public record SingleImageAiReportDto(
    int Index,
    string FileName,
    string Resolution,
    bool IsNonAgricultural,
    bool IsDamagedFruit,
    string DetectedCropKey,
    string DetectedCropName,
    string QualityStatusLabel,
    decimal ConfidenceScore,
    decimal UniformityRatio,
    decimal DefectRate,
    decimal HealthyScore,
    decimal MinorBlemishScore,
    decimal SevereDamageScore,
    Dictionary<string, decimal> Probabilities,
    List<string> ExtractedSigns,
    string? BoundingBoxImageUrl = null,
    string? AnnotatedImageDataUrl = null,
    int DetectedFruitCount = 0,
    decimal SharpnessScore = 100m);

public record BatchInspectResponseDto(
    string EngineUsed,
    int TotalImages,
    int DamagedCount,
    string DominantCropKey,
    string DetectedCropFullName,
    string SuggestedOrigin,
    decimal SuggestedColdTemp,
    decimal UnitPriceFloor,
    decimal ConfidenceScore,
    decimal UniformityRatio,
    decimal DefectRate,
    string AssignedGrade,
    string RoutingStatus,
    string RoutingBadge,
    string Explanation,
    List<SingleImageAiReportDto> ImageReports,
    string? PrimaryBoundingBoxImageUrl = null,
    string? PrimaryAnnotatedImageDataUrl = null,
    Guid? InspectionTicketId = null,
    DateTime? InspectionTicketExpiresAtUtc = null);

public record CreateLotThreeTouchRequest(
    Guid? FarmerId,
    string? CropName,
    decimal EstimatedWeightKg,
    string? ImageFileName = null,
    decimal RequiredColdTempCelsius = 12.5m,
    int AuctionDurationMinutes = 45,
    Guid? InspectionTicketId = null,
    decimal? MeasuredConfidence = null,
    decimal? MeasuredUniformity = null,
    decimal? MeasuredDefectRate = null,
    string? MeasuredExplanation = null,
    List<string>? UploadedImages = null,
    string? CustomOrigin = null,
    string? BoundingBoxImageUrl = null);

public record AiInspectionTicketRowDto(
    Guid TicketId,
    Guid FarmerId,
    string DetectedCropKey,
    string DetectedCropFullName,
    decimal ConfidenceScore,
    decimal UniformityRatio,
    decimal DefectRate,
    decimal UnitPriceFloor,
    string? BoundingBoxImageUrl,
    string? Explanation,
    DateTime ExpiresAtUtc,
    bool IsConsumed);

public record UserDto(
    Guid Id,
    string FullName,
    string PhoneNumber,
    string Email,
    string Role,
    int ReputationScore);

public record UserLoginCheckDto(
    Guid Id,
    string FullName,
    string PhoneNumber,
    string Email,
    string PasswordHash,
    string Role,
    int ReputationScore);

public record WalletRowDto(
    Guid Id,
    Guid OwnerId,
    decimal AvailableBalance,
    decimal LockedBalance);

public record PendingReviewLotDto(
    Guid LotId,
    string CropName,
    decimal EstimatedWeightKg,
    decimal RequiredColdTempCelsius,
    string AssignedGrade,
    decimal ConfidenceScore,
    decimal UniformityRatio,
    decimal DefectRate,
    string BoundingBoxImageUrl,
    decimal SuggestedFloorPrice,
    DateTime CreatedAtUtc);

public record BidHistoryRowDto(
    Guid Id,
    Guid SessionId,
    Guid BuyerId,
    string BuyerName,
    decimal BidAmount,
    decimal LockedDepositAmount,
    bool TriggeredSoftClose,
    DateTime PlacedAtUtc);

public record AdminUserRowDto(
    Guid Id,
    string FullName,
    string PhoneNumber,
    string Email,
    string Role,
    bool IsKycVerified,
    int ReputationScore,
    DateTime CreatedAtUtc);

public record HandoverQrRowDto(
    Guid SessionId,
    Guid LotId,
    Guid FarmerId,
    string QrCode,
    bool IsFarmerConfirmed,
    DateTime? ConfirmedAtUtc,
    DateTime? ExpiresAtUtc,
    DateTime? SettledAtUtc,
    string? SettlementScenario);

public record FarmerLotRowDto(
    Guid LotId,
    string CropName,
    decimal EstimatedWeightKg,
    decimal RequiredColdTempCelsius,
    string LotStatus,
    string AssignedGrade,
    decimal ConfidenceScore,
    decimal UniformityRatio,
    decimal DefectRate,
    decimal SuggestedFloorPrice,
    string BoundingBoxImageUrl,
    DateTime CreatedAtUtc,
    Guid? SessionId,
    decimal? CurrentHighestBid,
    string? SessionStatus,
    DateTime? EndTimeUtc,
    Guid? LeaderBuyerId,
    string? HandoverQrCode,
    bool IsFarmerConfirmedHandover,
    DateTime? HandoverQrExpiresAtUtc,
    DateTime? HandoverSettledAtUtc);

public record BuyerBidSummaryRowDto(
    Guid SessionId,
    Guid LotId,
    string CropName,
    decimal EstimatedWeightKg,
    decimal FloorPrice,
    decimal CurrentHighestBid,
    Guid? CurrentLeaderBuyerId,
    decimal MyHighestBid,
    int MyBidCount,
    string Status,
    DateTime EndTimeUtc,
    DateTime LastBidAtUtc);

public record LogisticsDispatchRowDto(
    Guid SessionId,
    Guid LotId,
    string CropName,
    decimal EstimatedWeightKg,
    string HarvestLocationGeo,
    decimal RequiredColdTempCelsius,
    decimal CurrentHighestBid,
    string SessionStatus,
    DateTime EndTimeUtc,
    string FarmerName,
    string FarmerPhone,
    string BuyerName,
    string BuyerPhone,
    bool IsFarmerConfirmedHandover,
    DateTime? ConfirmedAtUtc,
    DateTime? SettledAtUtc,
    string? SettlementScenario,
    Guid? DispatchId,
    string? DispatchStatus,
    string? VehiclePlateNumber,
    Guid? DispatchOwnerId);

public record LotCustomMetadataDto(
    Guid LotId,
    string? CustomOrigin,
    string? ImagesJson,
    int BidCount);

internal static class SessionSharedHelpers
{
    public static readonly ConcurrentDictionary<Guid, List<string>> LotImagesStore = new();
    public static readonly ConcurrentDictionary<Guid, List<string>> SessionImagesStore = new();
    public static readonly ConcurrentDictionary<Guid, string> LotOriginStore = new();
    public static readonly ConcurrentDictionary<Guid, string> SessionOriginStore = new();

    public static readonly Dictionary<string, (string FullName, string Origin, decimal ColdTemp, decimal FloorPricePerKg, string HealthyRule, string PathologyRule)> CropCatalog = new()
    {
        ["sầu riêng"] = ("Sầu riêng Ri6", "Cai Lậy, Tiền Giang", 13.5m, 65000m,
            "Trái nguyên gai nở đều xanh nâu tự nhiên HOẶC bổ múi lộ cơm vàng nghệ béo ráo tay, cùi trắng sạch",
            "Kiểm tra nấm Phytophthora thối đen nhũn vỏ, mốc trắng/xám ăn vào hộc múi hoặc cơm bị thối nhão/sượng non"),
        ["xoài"] = ("Xoài cát Hòa Lộc", "Cao Lãnh, Đồng Tháp", 12.5m, 32000m,
            "Quả thuôn dài vỏ vàng tươi hoặc xanh phấn mịn, không có đốm đen thán thư",
            "Kiểm tra đốm đen loang lổ bệnh thán thư (Anthracnose), thối nhũn đầu cuống & dập chảy nước"),
        ["bưởi"] = ("Bưởi da xanh", "Chợ Lách, Bến Tre", 14.0m, 28000m,
            "Quả cầu tròn da xanh căng bóng HOẶC bóc vỏ lộ tép bưởi tôm hồng tươi mọng",
            "Kiểm tra vết thối nhũn vàng nâu do ruồi đục quả, loét sẹo sâu hoặc mốc xanh phủ vỏ"),
        ["cam"] = ("Cam sành Trà Ôn", "Trà Ôn, Vĩnh Long", 11.5m, 14000m,
            "Quả tròn vỏ xanh sần bóng hoặc vàng cam tươi trên cành lá; ruột vàng cam mọng nước",
            "Kiểm tra nấm mốc xanh/trắng (Penicillium) phủ vỏ, dập ủng nước mềm nhũn"),
        ["dưa hấu"] = ("Dưa hấu không hạt", "Long Mỹ, Hậu Giang", 12.0m, 12000m,
            "Quả vỏ xanh sọc đậm cứng cáp HOẶC bổ miếng lộ ruột đỏ tươi giòn đặc ruột",
            "Kiểm tra nứt toác vỡ nát chảy bọt chua, ruột úng nhũn nhớt màu tím sậm")
    };

    public static decimal RoundToNearestTenThousand(decimal value) =>
        Math.Round(value / 10000m, 0, MidpointRounding.AwayFromZero) * 10000m;

    /// <summary>
    /// Ẩn danh thương lái từ tầng Backend (BID-04) để chống lộ danh tính & thông đồng dìm giá ngoài luồng.
    /// </summary>
    public static string MaskBuyerAlias(Guid buyerId)
    {
        var hex = buyerId.ToString("N").ToUpperInvariant();
        return $"TL-***{hex[^4..]}";
    }

    /// <summary>
    /// Kiểm tra kích thước (tối đa maxBytes) và Magic Bytes (JPEG / PNG / WebP) chống tệp độc hại đổi đuôi ảnh.
    /// </summary>
    public static bool ValidateImageBase64AndMagicBytes(string? dataUrlOrBase64, int maxBytes, out string error)
    {
        error = string.Empty;
        if (string.IsNullOrWhiteSpace(dataUrlOrBase64))
        {
            error = "Dữ liệu hình ảnh bị trống.";
            return false;
        }

        var raw = dataUrlOrBase64.Trim();
        var commaIdx = raw.IndexOf(',');
        var base64Part = commaIdx >= 0 ? raw[(commaIdx + 1)..].Trim() : raw;

        // Ước lượng nhanh trước khi giải mã để chặn payload quá khổ gây tốn RAM
        var approxBytes = (base64Part.Length * 3) / 4;
        if (approxBytes > maxBytes + 64)
        {
            error = $"Dung lượng ảnh vượt quá giới hạn cho phép ({maxBytes / (1024 * 1024)} MB). Vui lòng nén hoặc chọn ảnh nhẹ hơn.";
            return false;
        }

        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(base64Part);
        }
        catch
        {
            error = "Dữ liệu hình ảnh không phải chuỗi Base64 hợp lệ.";
            return false;
        }

        if (bytes.Length < 12)
        {
            error = "Tệp hình ảnh bị lỗi hoặc quá nhỏ.";
            return false;
        }

        if (bytes.Length > maxBytes)
        {
            error = $"Dung lượng ảnh ({bytes.Length / 1024} KB) vượt quá giới hạn cho phép ({maxBytes / (1024 * 1024)} MB).";
            return false;
        }

        // Magic Bytes: JPEG (FF D8 FF), PNG (89 50 4E 47 0D 0A 1A 0A), WebP (RIFF .... WEBP)
        var isJpeg = bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF;
        var isPng = bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
                    && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A;
        var isWebp = bytes[0] == 0x52 && bytes[1] == 0x49 && bytes[2] == 0x46 && bytes[3] == 0x46
                     && bytes[8] == 0x57 && bytes[9] == 0x45 && bytes[10] == 0x42 && bytes[11] == 0x50;

        if (!isJpeg && !isPng && !isWebp)
        {
            error = "Tệp tải lên không đúng định dạng ảnh hợp lệ (chỉ chấp nhận JPEG, PNG hoặc WebP theo Magic Bytes).";
            return false;
        }

        return true;
    }

    public static void ClearInMemoryCaches()
    {
        LotImagesStore.Clear();
        SessionImagesStore.Clear();
        LotOriginStore.Clear();
        SessionOriginStore.Clear();
    }

    public static async Task EnsureWalletExistsInDbAsync(AgroBidDbContext dbContext, Guid ownerId, decimal initialBalance = 0m)
    {
        await dbContext.Database.ExecuteSqlRawAsync(@"
            IF NOT EXISTS (SELECT 1 FROM dbo.EscrowWallets WHERE OwnerId = {0})
            BEGIN
                INSERT INTO dbo.EscrowWallets (Id, OwnerId, AvailableBalance, LockedBalance, UpdatedAtUtc)
                VALUES (NEWID(), {0}, {1}, 0, SYSUTCDATETIME());
            END",
            ownerId, initialBalance);
    }

    public static async Task<Dictionary<Guid, LotCustomMetadataDto>> LoadAllLotMetadataMapAsync(AgroBidDbContext dbContext)
    {
        try
        {
            var list = await dbContext.Database
                .SqlQueryRaw<LotCustomMetadataDto>(
                    "SELECT LotId, CustomOrigin, ImagesJson, BidCount FROM dbo.LotCustomMetadata")
                .ToListAsync();
            return list.ToDictionary(x => x.LotId, x => x);
        }
        catch
        {
            return new Dictionary<Guid, LotCustomMetadataDto>();
        }
    }
}
