using System.Text;
using System.Text.Json;

namespace AgroBid.Presentation.Controllers;

/// <summary>
/// Tách riêng logic gọi Microservice AI Python (chính) và bộ dự phòng cục bộ khỏi Controller HTTP.
/// </summary>
internal static class VisionInspectionFallbackHelper
{
    private static readonly HttpClient SharedHttpClient = new() { Timeout = TimeSpan.FromSeconds(25) };

    public static async Task<BatchInspectResponseDto?> TryInspectWithPythonAiMicroserviceAsync(
        IHttpClientFactory httpClientFactory,
        List<ImageHybridInspectionPayload> images)
    {
        var client = httpClientFactory.CreateClient("AiPythonService");
        var payload = new
        {
            images = images.Select(img => new
            {
                file_name = img.FileName,
                resolution = img.Resolution,
                base64_data_url = img.Base64DataUrl
            }).ToList()
        };

        using var resp = await client.PostAsJsonAsync("/ai/v1/inspect-batch", payload);
        if (!resp.IsSuccessStatusCode) return null;

        var rawJson = await resp.Content.ReadAsStringAsync();
        var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
        return JsonSerializer.Deserialize<BatchInspectResponseDto>(rawJson, options);
    }

    public static async Task<List<SingleImageAiReportDto>?> TryInspectWithGeminiVisionServerAsync(
        List<ImageHybridInspectionPayload> images, string apiKey)
    {
        var results = new List<SingleImageAiReportDto>();
        string endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={apiKey}";

        for (int i = 0; i < images.Count; i++)
        {
            var img = images[i];
            var commaIdx = img.Base64DataUrl.IndexOf(',');
            var rawBase64 = commaIdx >= 0 ? img.Base64DataUrl[(commaIdx + 1)..] : img.Base64DataUrl;
            var mimeType = img.Base64DataUrl.Contains("image/png") ? "image/png" : "image/jpeg";

            string prompt = @"Phân tích bức ảnh nông sản này vào đúng 1 trong 5 loại: 'sầu riêng', 'xoài', 'bưởi', 'cam', 'dưa hấu', hoặc 'non_crop'.
Trả về JSON: {""detectedKey"":""sầu riêng"",""isDamagedFruit"":false,""confidenceScore"":94.0,""uniformityRatio"":95.0,""defectRate"":1.8,""healthyScore"":96.0,""minorBlemishScore"":2.0,""severeDamageScore"":1.5,""signs"":[""Nhận xét 1""]}";

            var payload = new
            {
                contents = new[] { new { parts = new object[] { new { text = prompt }, new { inline_data = new { mime_type = mimeType, data = rawBase64 } } } } },
                generationConfig = new { response_mime_type = "application/json", temperature = 0.1 }
            };

            var content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
            var response = await SharedHttpClient.PostAsync(endpoint, content);
            if (!response.IsSuccessStatusCode) return null;

            var jsonResp = await response.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(jsonResp);
            var textJson = doc.RootElement.GetProperty("candidates")[0].GetProperty("content").GetProperty("parts")[0].GetProperty("text").GetString();
            if (string.IsNullOrWhiteSpace(textJson)) return null;

            using var aiDoc = JsonDocument.Parse(textJson);
            var root = aiDoc.RootElement;
            string key = root.GetProperty("detectedKey").GetString() ?? "sầu riêng";
            bool isNonAgri = key == "non_crop" || !SessionSharedHelpers.CropCatalog.ContainsKey(key);
            bool isDamaged = root.GetProperty("isDamagedFruit").GetBoolean();
            decimal conf = root.GetProperty("confidenceScore").GetDecimal();
            decimal unif = root.GetProperty("uniformityRatio").GetDecimal();
            decimal defect = root.GetProperty("defectRate").GetDecimal();
            decimal healthy = root.GetProperty("healthyScore").GetDecimal();
            decimal blemish = root.GetProperty("minorBlemishScore").GetDecimal();
            decimal severe = root.GetProperty("severeDamageScore").GetDecimal();

            if (isDamaged && conf >= 50m) conf = 32.0m;
            var signs = new List<string>();
            if (root.TryGetProperty("signs", out var signsArr))
                foreach (var s in signsArr.EnumerateArray()) signs.Add(s.GetString() ?? "");

            var probs = new Dictionary<string, decimal> { ["sầu riêng"] = 1m, ["xoài"] = 1m, ["bưởi"] = 1m, ["cam"] = 1m, ["dưa hấu"] = 1m };
            if (!isNonAgri) probs[key] = 96.0m;

            string fullName = isNonAgri ? "Không thuộc 5 nông sản ĐBSCL" : SessionSharedHelpers.CropCatalog[key].FullName;
            string statusLabel = isNonAgri ? "Vật thể ngoài danh mục nông sản"
                               : isDamaged ? $"Phát hiện quả hư ({severe}%)"
                               : conf >= 80m ? "Đạt chuẩn hạng A – Chuyển hậu kiểm"
                               : "Đạt chuẩn hạng B – Chuyển hậu kiểm";

            results.Add(new SingleImageAiReportDto(
                i + 1, img.FileName, img.Resolution, isNonAgri, isDamaged,
                isNonAgri ? "unknown" : key, fullName, statusLabel, conf, unif, defect, healthy, blemish, severe, probs, signs));
        }
        return results;
    }

    private struct Cell2D
    {
        public float H, S, V, Lum, Grad;
        public bool IsOrangeCluster;
        public bool IsYellowFleshOrPeel;
        public bool IsRedFlesh;
        public bool IsDurianGreenGold;
        public bool IsLeafOrGreenRind;
        public bool IsWhitePithOrMold;
        public bool IsShadowOrLiner;
        public bool IsBrownSoggyDecay;
        public bool IsFruitBodyMask;
    }

    private static void RgbToHsv(byte rByte, byte gByte, byte bByte, out float h, out float s, out float v)
    {
        float r = rByte / 255f, g = gByte / 255f, b = bByte / 255f;
        float max = Math.Max(r, Math.Max(g, b)), min = Math.Min(r, Math.Min(g, b));
        float d = max - min;
        h = 0f;
        s = max == 0f ? 0f : (d / max) * 100f;
        v = max * 100f;
        if (max != min)
        {
            if (max == r) h = (g - b) / d + (g < b ? 6f : 0f);
            else if (max == g) h = (b - r) / d + 2f;
            else h = (r - g) / d + 4f;
            h *= 60f;
        }
    }

    public static SingleImageAiReportDto AnalyzeByFruitBodyIsolationEngine(ImageHybridInspectionPayload payload, int index)
    {
        const int N = 64;
        byte[] rawBytes;
        try { rawBytes = Convert.FromBase64String(payload.RgbGrid64Base64); }
        catch { rawBytes = new byte[N * N * 3]; }

        var grid = new Cell2D[N, N];
        for (int y = 0; y < N; y++)
        {
            for (int x = 0; x < N; x++)
            {
                int offset = (y * N + x) * 3;
                byte r = offset + 2 < rawBytes.Length ? rawBytes[offset] : (byte)128;
                byte g = offset + 2 < rawBytes.Length ? rawBytes[offset + 1] : (byte)128;
                byte b = offset + 2 < rawBytes.Length ? rawBytes[offset + 2] : (byte)128;

                RgbToHsv(r, g, b, out float h, out float s, out float v);
                float lum = 0.299f * r + 0.587f * g + 0.114f * b;
                grid[y, x] = new Cell2D { H = h, S = s, V = v, Lum = lum };
            }
        }

        for (int y = 1; y < N - 1; y++)
        {
            for (int x = 1; x < N - 1; x++)
            {
                float gx = Math.Abs(grid[y, x + 1].Lum - grid[y, x - 1].Lum);
                float gy = Math.Abs(grid[y + 1, x].Lum - grid[y - 1, x].Lum);
                grid[y, x].Grad = (gx + gy) * 0.5f;
            }
        }

        int totalRoi = 0, orangeClusterCount = 0, yellowCount = 0, redCount = 0;
        int durianGoldGreenCount = 0, deepGreenFoliageCount = 0, brightGreenRindCount = 0;
        int whiteInteriorCount = 0, spikyDurianPixels = 0, blueScreenPixels = 0;

        for (int y = 5; y < N - 5; y++)
        {
            for (int x = 5; x < N - 5; x++)
            {
                ref var c = ref grid[y, x];
                totalRoi++;

                if (c.H >= 190f && c.H <= 280f && c.S >= 25f) { blueScreenPixels++; continue; }
                if (c.V < 20f || (c.V < 26f && c.S < 20f)) { c.IsShadowOrLiner = true; continue; }
                if (c.S < 10f && c.V > 82f) continue;

                if (c.H >= 11f && c.H <= 36f && c.S >= 42f && c.V >= 36f) { c.IsOrangeCluster = true; orangeClusterCount++; }
                else if (c.H > 36f && c.H <= 58f && c.S >= 28f && c.V >= 46f) { c.IsYellowFleshOrPeel = true; yellowCount++; }
                else if ((c.H < 11f || c.H >= 342f) && c.S >= 36f && c.V >= 28f) { c.IsRedFlesh = true; redCount++; }

                if (c.H >= 42f && c.H <= 88f && c.S >= 24f && c.S <= 75f && c.V >= 32f && c.V <= 82f)
                {
                    c.IsDurianGreenGold = true;
                    durianGoldGreenCount++;
                    if (c.Grad >= 22f) spikyDurianPixels++;
                }

                if (c.H > 88f && c.H <= 162f && c.S >= 18f && c.V >= 22f)
                {
                    c.IsLeafOrGreenRind = true;
                    if (c.V < 45f) deepGreenFoliageCount++;
                    else brightGreenRindCount++;
                }

                if (c.S >= 2f && c.S < 18f && c.V >= 52f && c.V <= 82f) { c.IsWhitePithOrMold = true; whiteInteriorCount++; }

                bool isSoggyBrownRot = c.H >= 8f && c.H <= 34f && c.S >= 20f && c.S <= 58f && c.V >= 20f && c.V <= 44f;
                bool isGrayGreenMold = c.S >= 6f && c.S <= 22f && c.V >= 32f && c.V <= 62f && (c.H >= 135f && c.H <= 215f);
                if (isSoggyBrownRot || isGrayGreenMold) c.IsBrownSoggyDecay = true;
            }
        }

        int safeRoi = Math.Max(100, totalRoi);
        decimal pOrange = Math.Round((decimal)orangeClusterCount / safeRoi * 100m, 1);
        decimal pYellow = Math.Round((decimal)yellowCount / safeRoi * 100m, 1);
        decimal pRed = Math.Round((decimal)redCount / safeRoi * 100m, 1);
        decimal pDurianShell = Math.Round((decimal)durianGoldGreenCount / safeRoi * 100m, 1);
        decimal pSpikyDurian = Math.Round((decimal)spikyDurianPixels / safeRoi * 100m, 1);
        decimal pBrightGreen = Math.Round((decimal)brightGreenRindCount / safeRoi * 100m, 1);
        decimal pDeepFoliage = Math.Round((decimal)deepGreenFoliageCount / safeRoi * 100m, 1);
        decimal pWhiteInterior = Math.Round((decimal)whiteInteriorCount / safeRoi * 100m, 1);

        var rawScores = new Dictionary<string, decimal>
        {
            ["sầu riêng"] = 5m, ["xoài"] = 5m, ["bưởi"] = 5m, ["cam"] = 5m, ["dưa hấu"] = 5m
        };

        if (pOrange >= 5.5m)
            rawScores["cam"] += pOrange * 4.5m + (pDeepFoliage >= 8m ? 55m : 25m);

        if (pOrange < 6.0m)
        {
            bool isOpenedDurian = pYellow >= 8m && pWhiteInterior >= 5m;
            bool isWholeSpikyDurian = pDurianShell >= 18m && pSpikyDurian >= 5.5m;
            rawScores["sầu riêng"] += pDurianShell * 1.8m + pSpikyDurian * 3.2m + (isOpenedDurian ? 60m : 0m) + (isWholeSpikyDurian ? 50m : 0m);
        }

        rawScores["xoài"] += pYellow * 2.5m * (pSpikyDurian < 5.0m ? 1.5m : 0.3m);
        rawScores["bưởi"] += pBrightGreen * 2.2m + ((pRed >= 5m && pWhiteInterior >= 8m) ? 55m : 0m) - (pSpikyDurian >= 7.0m ? 30m : 0m);
        rawScores["dưa hấu"] += pRed * 3.5m + ((pRed >= 10m && (pBrightGreen + pDeepFoliage) >= 5m) ? 50m : 0m);

        decimal sumCropScores = Math.Max(1m, rawScores.Values.Sum());
        var probs = new Dictionary<string, decimal>();
        string detectedKey = "sầu riêng";
        decimal topProb = -1m;

        foreach (var kv in rawScores)
        {
            decimal p = Math.Round(kv.Value / sumCropScores * 100m, 1);
            probs[kv.Key] = p;
            if (p > topProb) { topProb = p; detectedKey = kv.Key; }
        }

        var cropMeta = SessionSharedHelpers.CropCatalog[detectedKey];
        bool isNonAgri = (decimal)blueScreenPixels / safeRoi * 100m >= 38m;

        int fruitBodyPixels = 0;
        for (int y = 5; y < N - 5; y++)
        {
            for (int x = 5; x < N - 5; x++)
            {
                ref var c = ref grid[y, x];
                if (c.IsShadowOrLiner) continue;
                if (detectedKey == "cam")
                {
                    if (c.IsOrangeCluster || c.IsYellowFleshOrPeel || (pOrange < 5m && c.IsLeafOrGreenRind))
                    { c.IsFruitBodyMask = true; fruitBodyPixels++; }
                }
                else if (detectedKey == "sầu riêng")
                {
                    if (c.IsDurianGreenGold || c.IsYellowFleshOrPeel || c.IsWhitePithOrMold)
                    { c.IsFruitBodyMask = true; fruitBodyPixels++; }
                }
                else
                {
                    if (c.IsYellowFleshOrPeel || c.IsRedFlesh || c.IsLeafOrGreenRind || c.IsDurianGreenGold)
                    { c.IsFruitBodyMask = true; fruitBodyPixels++; }
                }
            }
        }

        int enclosedDecayPixels = 0, enclosedMoldPixels = 0;
        for (int y = 7; y < N - 7; y++)
        {
            for (int x = 7; x < N - 7; x++)
            {
                if (grid[y, x].IsShadowOrLiner) continue;
                bool hasUp = false, hasDown = false, hasLeft = false, hasRight = false;
                for (int step = 1; step <= 4; step++)
                {
                    if (grid[y - step, x].IsFruitBodyMask) hasUp = true;
                    if (grid[y + step, x].IsFruitBodyMask) hasDown = true;
                    if (grid[y, x - step].IsFruitBodyMask) hasLeft = true;
                    if (grid[y, x + step].IsFruitBodyMask) hasRight = true;
                }
                int sides = (hasUp ? 1 : 0) + (hasDown ? 1 : 0) + (hasLeft ? 1 : 0) + (hasRight ? 1 : 0);
                if (sides < 3) continue;

                if (grid[y, x].IsBrownSoggyDecay) enclosedDecayPixels++;
                bool isCutFruit = (detectedKey == "sầu riêng" && pYellow >= 10m) || (detectedKey == "bưởi" && pRed >= 6m);
                if (!isCutFruit && grid[y, x].IsWhitePithOrMold && grid[y, x].Grad < 18f) enclosedMoldPixels++;
            }
        }

        int safeFruitBody = Math.Max(60, fruitBodyPixels);
        decimal pEnclosedDecay = Math.Round((decimal)enclosedDecayPixels / safeFruitBody * 100m, 1);
        decimal pEnclosedMold = Math.Round((decimal)enclosedMoldPixels / safeFruitBody * 100m, 1);
        bool isUnripeWhiteDurian = detectedKey == "sầu riêng" && pWhiteInterior >= 22.0m && pYellow < 5.0m && pDurianShell < 25.0m;

        decimal severeDamageScore = Math.Min(
            96.0m,
            Math.Round(pEnclosedDecay * 2.4m + pEnclosedMold * 3.5m + (isUnripeWhiteDurian ? 65.0m : 0m), 1));

        bool isDamaged = severeDamageScore >= 38.0m;
        decimal minorBlemishScore = Math.Min(35.0m, Math.Round(pEnclosedDecay * 1.2m + 2.5m, 1));
        decimal healthyScore = Math.Max(4.0m, Math.Round(100.0m - severeDamageScore * 0.85m - minorBlemishScore * 0.25m, 1));
        decimal defectRate = Math.Min(72.0m, Math.Max(1.2m, Math.Round(severeDamageScore * 0.55m + minorBlemishScore * 0.12m, 1)));
        decimal uniformity = Math.Min(98.5m, Math.Max(30.0m, Math.Round(98.0m - defectRate * 1.1m, 1)));

        decimal confidence;
        string statusLabel;
        var signs = new List<string>();

        if (isNonAgri)
        {
            confidence = 20.0m;
            statusLabel = "Vật thể ngoài danh mục 5 nông sản ĐBSCL";
            signs.Add("Phát hiện hình ảnh không thuộc danh mục 5 nông sản ĐBSCL.");
        }
        else if (isDamaged)
        {
            confidence = Math.Round(Math.Min(46.0m, Math.Max(14.0m, 84.0m - severeDamageScore * 0.85m)), 1);
            statusLabel = $"Phát hiện dấu hiệu hư hỏng ({severeDamageScore}%) – Từ chối";
            signs.Add($"Nhận diện chủng loại: '{cropMeta.FullName}' (Độ khớp: {topProb}%).");
            signs.Add("Phát hiện vùng thối/nấm mốc trên thân quả.");
        }
        else if (minorBlemishScore >= 18.0m || defectRate >= 11.0m)
        {
            confidence = Math.Round(Math.Min(78.5m, Math.Max(56.0m, healthyScore * 0.82m)), 1);
            statusLabel = "Đạt hạng B – Chuyển hậu kiểm định";
            signs.Add($"Nhận diện chủng loại: '{cropMeta.FullName}' (Độ khớp: {topProb}%).");
        }
        else
        {
            confidence = Math.Round(Math.Min(96.8m, Math.Max(84.0m, healthyScore * 0.80m + topProb * 0.20m)), 1);
            statusLabel = "Đạt chuẩn hạng A – Chuyển hậu kiểm định";
            signs.Add($"Nhận diện: '{cropMeta.FullName}' (Độ khớp: {topProb}%).");
        }

        return new SingleImageAiReportDto(
            index, payload.FileName ?? $"image_{index}.jpg", payload.Resolution ?? "800x600px",
            isNonAgri, isDamaged, isNonAgri ? "unknown" : detectedKey,
            isNonAgri ? "Không thuộc 5 nông sản ĐBSCL" : cropMeta.FullName,
            statusLabel, confidence, uniformity, defectRate, healthyScore, minorBlemishScore, severeDamageScore, probs, signs);
    }

    public static BatchInspectResponseDto SynthesizeBatchOnServer(List<SingleImageAiReportDto> reports, string engineUsed)
    {
        int total = reports.Count;
        var nonAgri = reports.Where(r => r.IsNonAgricultural).ToList();
        var damaged = reports.Where(r => r.IsDamagedFruit).ToList();

        var votes = new Dictionary<string, int>();
        foreach (var r in reports.Where(x => !x.IsNonAgricultural && SessionSharedHelpers.CropCatalog.ContainsKey(x.DetectedCropKey)))
            votes[r.DetectedCropKey] = votes.GetValueOrDefault(r.DetectedCropKey) + 1;

        string dominantKey = votes.Count > 0 ? votes.OrderByDescending(kv => kv.Value).First().Key : "sầu riêng";
        var meta = SessionSharedHelpers.CropCatalog[dominantKey];
        bool hasMixedCrops = votes.Count > 1;

        decimal avgConf = reports.Average(r => r.ConfidenceScore);
        decimal minConf = reports.Min(r => r.ConfidenceScore);
        decimal avgUnif = Math.Round(reports.Average(r => r.UniformityRatio), 1);
        decimal avgDefect = Math.Round(reports.Average(r => r.DefectRate), 1);
        decimal finalConf = Math.Round(avgConf * 0.75m + minConf * 0.25m, 1);

        if (nonAgri.Count > 0 || damaged.Count > 0) finalConf = Math.Min(42.0m, minConf);
        else if (hasMixedCrops) finalConf = Math.Min(74.0m, Math.Round(finalConf * 0.85m, 1));

        string grade = finalConf >= 80m ? "GradeA_Premium" : finalConf >= 50m ? "GradeB_Standard" : "Unverified";
        string routingStatus = finalConf < 50m ? "REJECTED" : "ADMIN_REVIEW";
        string routingBadge = finalConf < 50m ? "Lô hàng không đạt tiêu chuẩn kiểm định"
                            : finalConf < 80m ? "Đạt hạng B – Chuyển quản trị viên hậu kiểm"
                            : "Đạt chuẩn hạng A – Chuyển quản trị viên hậu kiểm";
        string explanation = finalConf < 50m ? "Phát hiện ảnh không đạt chuẩn hoặc có dấu hiệu hư hỏng nặng."
                           : $"Xác thực '{meta.FullName}' ({finalConf}%): Sẵn sàng gửi sang hàng đợi hậu kiểm định.";

        return new BatchInspectResponseDto(
            engineUsed, total, damaged.Count + nonAgri.Count, dominantKey,
            nonAgri.Count == total ? "Không thuộc 5 nông sản ĐBSCL" : meta.FullName,
            meta.Origin, meta.ColdTemp, meta.FloorPricePerKg, finalConf, avgUnif, avgDefect,
            grade, routingStatus, routingBadge, explanation, reports);
    }
}
