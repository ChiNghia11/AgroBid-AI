"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ScanEye,
  Loader2,
  Send,
  ArrowRight,
} from "lucide-react";
import { agrobidApi, BatchInspectResponse } from "@/lib/api";
import { formatVnd } from "@/lib/format";

const CROP_OPTIONS = [
  { key: "sầu riêng", name: "Sầu riêng Ri6", origin: "Cai Lậy, Tiền Giang", temp: 13.5 },
  { key: "xoài", name: "Xoài cát Hòa Lộc", origin: "Cao Lãnh, Đồng Tháp", temp: 12.5 },
  { key: "bưởi", name: "Bưởi da xanh", origin: "Chợ Lách, Bến Tre", temp: 14.0 },
  { key: "cam", name: "Cam sành Trà Ôn", origin: "Trà Ôn, Vĩnh Long", temp: 11.5 },
  { key: "dưa hấu", name: "Dưa hấu không hạt", origin: "Long Mỹ, Hậu Giang", temp: 12.0 },
];

const MAX_UPLOAD_IMAGES = 5;
const MAX_COMPRESSED_BYTES = 950 * 1024; // < 1 MB sau nén (UI-04)

function estimateBase64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  return Math.floor((b64.length * 3) / 4);
}

async function compressImageFile(file: File): Promise<{
  fileName: string;
  dataUrl: string;
  resolution: string;
  sizeKb: number;
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Không thể đọc tệp ảnh ${file.name}`));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Tệp "${file.name}" không phải định dạng ảnh hợp lệ.`));
    el.src = rawDataUrl;
  });

  const maxSide = 1280;
  let targetW = img.naturalWidth || 800;
  let targetH = img.naturalHeight || 600;
  if (Math.max(targetW, targetH) > maxSide) {
    const ratio = maxSide / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * ratio));
    targetH = Math.max(1, Math.round(targetH * ratio));
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let quality = 0.82;
  let compressed = canvas.toDataURL("image/jpeg", quality);
  while (estimateBase64Bytes(compressed) > MAX_COMPRESSED_BYTES && quality > 0.45) {
    quality -= 0.1;
    compressed = canvas.toDataURL("image/jpeg", quality);
  }

  const sizeKb = Math.max(1, Math.round(estimateBase64Bytes(compressed) / 1024));
  const cleanName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return {
    fileName: cleanName,
    dataUrl: compressed,
    resolution: `${targetW}x${targetH}px`,
    sizeKb,
  };
}

async function packImagePayload(
  dataUrl: string,
  fileName: string
): Promise<{
  fileName: string;
  resolution: string;
  base64DataUrl: string;
  rgbGrid64Base64: string;
}> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = dataUrl;
  });

  const canvas = document.createElement("canvas");
  const N = 64;
  canvas.width = N;
  canvas.height = N;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, N, N);
  const rgba = ctx.getImageData(0, 0, N, N).data;
  let binary = "";
  for (let i = 0; i < N * N; i++) {
    binary += String.fromCharCode(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  }
  return {
    fileName,
    resolution: `${img.naturalWidth || 800}x${img.naturalHeight || 600}px`,
    base64DataUrl: dataUrl,
    rgbGrid64Base64: btoa(binary),
  };
}

export default function FarmerCreateLotPage() {
  const [uploadedFiles, setUploadedFiles] = useState<
    Array<{ fileName: string; dataUrl: string; sizeKb?: number }>
  >([]);
  const [inspecting, setInspecting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [aiResult, setAiResult] = useState<BatchInspectResponse | null>(null);
  const [cropKey, setCropKey] = useState("sầu riêng");
  const [origin, setOrigin] = useState("Cai Lậy, Tiền Giang");
  const [weightKg, setWeightKg] = useState(1000);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [submitting, setSubmitting] = useState(false);
  const [createdResult, setCreatedResult] = useState<{
    lotId: string;
    sessionId: string | null;
    lotStatus: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function runInspection(
    files: Array<{ fileName: string; dataUrl: string; sizeKb?: number }>
  ) {
    setInspecting(true);
    setErrorMsg(null);
    setCreatedResult(null);
    setUploadProgress({
      percent: 65,
      label: "Đang gửi ảnh đã nén tới máy chủ AI kiểm định...",
    });
    try {
      const payloads = await Promise.all(
        files.map((f) => packImagePayload(f.dataUrl, f.fileName))
      );
      const res = await agrobidApi.inspectBatch({ images: payloads });
      setUploadProgress({ percent: 100, label: "Hoàn tất kiểm định hình ảnh!" });
      setAiResult(res);
      if (CROP_OPTIONS.some((c) => c.key === res.dominantCropKey)) {
        setCropKey(res.dominantCropKey);
      }
      if (res.suggestedOrigin) setOrigin(res.suggestedOrigin);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không thể kiểm định hình ảnh. Vui lòng thử lại."
      );
    } finally {
      setInspecting(false);
      setTimeout(() => setUploadProgress(null), 1200);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const rawFiles = Array.from(fileList);
    if (rawFiles.length > MAX_UPLOAD_IMAGES) {
      setErrorMsg(
        `Mỗi lần kiểm định chỉ hỗ trợ tối đa ${MAX_UPLOAD_IMAGES} ảnh. Hệ thống sẽ chỉ lấy ${MAX_UPLOAD_IMAGES} ảnh đầu tiên.`
      );
    }
    const selected = rawFiles.slice(0, MAX_UPLOAD_IMAGES);
    setInspecting(true);
    setErrorMsg(null);

    try {
      const compressedList: Array<{
        fileName: string;
        dataUrl: string;
        sizeKb: number;
      }> = [];
      for (let i = 0; i < selected.length; i++) {
        setUploadProgress({
          percent: Math.round(((i + 1) / selected.length) * 55),
          label: `Đang tối ưu & nén ảnh ${i + 1}/${selected.length} (< 1 MB)...`,
        });
        const item = await compressImageFile(selected[i]);
        compressedList.push({
          fileName: item.fileName,
          dataUrl: item.dataUrl,
          sizeKb: item.sizeKb,
        });
      }
      setUploadedFiles(compressedList);
      await runInspection(compressedList);
    } catch (err) {
      setInspecting(false);
      setUploadProgress(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Tệp tải lên không hợp lệ. Vui lòng chọn ảnh chụp thực tế (JPG, PNG, WebP)."
      );
    }
  }

  async function handleCreateLot(e: React.FormEvent) {
    e.preventDefault();
    if (uploadedFiles.length === 0 || !aiResult) {
      setErrorMsg("Vui lòng tải ảnh lô nông sản và hoàn tất bước kiểm định trước khi gửi.");
      return;
    }
    if (
      aiResult.routingStatus === "REJECTED" ||
      !aiResult.inspectionTicketId
    ) {
      setErrorMsg(
        "Hình ảnh chưa đạt tiêu chuẩn kiểm định tối thiểu hoặc chưa được cấp mã phiếu kiểm định AI. Vui lòng chụp lại ảnh rõ nét và đúng mặt hàng nông sản."
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const selectedCrop =
        CROP_OPTIONS.find((c) => c.key === cropKey) || CROP_OPTIONS[0];
      const coldTemp =
        typeof aiResult.suggestedColdTemp === "number" &&
        aiResult.suggestedColdTemp >= -10 &&
        aiResult.suggestedColdTemp <= 30
          ? aiResult.suggestedColdTemp
          : selectedCrop.temp;

      const res = await agrobidApi.createLotWithAi({
        inspectionTicketId: aiResult.inspectionTicketId,
        estimatedWeightKg: weightKg,
        imageFileName: uploadedFiles[0].fileName,
        requiredColdTempCelsius: coldTemp,
        auctionDurationMinutes: durationMinutes,
        uploadedImages: uploadedFiles.map((f) => f.dataUrl),
        customOrigin: origin.trim(),
      });
      setCreatedResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gửi hồ sơ lô nông sản thất bại."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const primaryReport = aiResult?.imageReports?.[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
          Đăng lô nông sản &amp; kiểm định chất lượng
        </h1>
        <p className="text-xs text-stone-500 mt-0.5">
          Quy trình 3 bước: tải ảnh chụp thực tế tại vườn, kiểm tra kết quả phân loại chất lượng và gửi hồ sơ lên sàn đấu giá.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Step 1 Upload + Step 3 Lot Metadata Form */}
        <section className="lg:col-span-6 bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-5">
          <div className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1F6A43]">
              Bước 1: Chụp / tải ảnh thực tế lô trái cây
            </span>
            <p className="text-xs text-stone-500">
              Chọn từ 1 đến nhiều ảnh chụp rõ quả, ánh sáng tự nhiên (hỗ trợ JPG, PNG, WebP).
            </p>
          </div>

          <label className="block p-6 rounded-2xl border-2 border-dashed border-[#86A393] bg-[#F6F8F4] hover:bg-emerald-50/50 transition text-center cursor-pointer space-y-2">
            <UploadCloud className="w-8 h-8 text-[#1F6A43] mx-auto" />
            <div className="text-sm font-bold text-[#143D28]">
              {inspecting
                ? "Đang phân tích hình ảnh và đo chỉ số chất lượng..."
                : "Chọn ảnh lô nông sản từ thiết bị"}
            </div>
            <p className="text-xs text-stone-500">
              Hệ thống sẽ tự động nhận diện loại quả, khoanh vùng đối tượng và tính giá sàn gợi ý
            </p>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>

          {uploadProgress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#143D28]">
                <span>{uploadProgress.label}</span>
                <span className="tabular-nums">{uploadProgress.percent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-stone-200 overflow-hidden">
                <div
                  className="h-full bg-[#1F6A43] transition-all duration-300"
                  style={{ width: `${uploadProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {uploadedFiles.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {uploadedFiles.map((f, idx) => (
                <div
                  key={idx}
                  className="relative w-16 h-16 rounded-xl overflow-hidden border border-stone-200 bg-stone-100"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={f.dataUrl}
                    alt={f.fileName}
                    className="w-full h-full object-cover"
                  />
                  {f.sizeKb && (
                    <span className="absolute bottom-0 inset-x-0 bg-black/65 text-white text-[9px] font-mono text-center py-0.5">
                      {f.sizeKb} KB
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {createdResult && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs space-y-2">
              <div className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Đã tiếp nhận lô hàng #{createdResult.lotId.slice(0, 8).toUpperCase()} thành công!
                </span>
              </div>
              <p className="text-emerald-900/90">
                Hồ sơ đang ở trạng thái{" "}
                <strong>
                  {createdResult.lotStatus === "PendingAdminReview"
                    ? "Chờ quản trị viên hậu kiểm"
                    : "Đã mở phiên đấu giá"}
                </strong>
                . Bạn có thể theo dõi tiến độ tại mục Lô hàng của tôi.
              </p>
              <Link
                href="/farmer/lots"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1F6A43] text-white font-bold"
              >
                <span>Đi tới Lô hàng của tôi</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}

          <form
            onSubmit={handleCreateLot}
            className="space-y-4 text-xs pt-4 border-t border-stone-100"
          >
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1F6A43] block">
              Bước 3: Xác nhận thông tin lô hàng
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-stone-700 block mb-1">
                  Loại nông sản (khóa theo phiếu kiểm định AI)
                </label>
                <div className="w-full px-3 py-2.5 rounded-xl border border-[#DCE3D7] bg-[#F6F8F4] font-semibold text-[#143D28] flex items-center justify-between gap-2">
                  <span className="truncate">
                    {aiResult && aiResult.routingStatus !== "REJECTED"
                      ? aiResult.detectedCropFullName
                      : "Chờ kết quả kiểm định ảnh..."}
                  </span>
                  {aiResult?.inspectionTicketId && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-[#1F6A43] shrink-0">
                      #{aiResult.inspectionTicketId.slice(0, 8).toUpperCase()}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="font-semibold text-stone-700 block mb-1">
                  Vùng trồng / địa điểm thu hoạch
                </label>
                <input
                  type="text"
                  required
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-300 font-medium"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-stone-700 block mb-1">
                  Sản lượng ước tính (kg)
                </label>
                <input
                  type="number"
                  required
                  min={100}
                  step={50}
                  value={weightKg}
                  onChange={(e) => setWeightKg(Number(e.target.value || 1000))}
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-300 font-bold"
                />
              </div>

              <div>
                <label className="font-semibold text-stone-700 block mb-1">
                  Thời lượng phiên đấu giá (phút)
                </label>
                <select
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white font-semibold"
                >
                  <option value={30}>30 phút</option>
                  <option value={45}>45 phút (Khuyên dùng)</option>
                  <option value={60}>60 phút</option>
                  <option value={120}>120 phút</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={
                submitting ||
                inspecting ||
                !aiResult ||
                !aiResult.inspectionTicketId ||
                aiResult.routingStatus === "REJECTED"
              }
              className="w-full py-3 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:bg-stone-300 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>Gửi hồ sơ lô nông sản lên sàn</span>
            </button>
          </form>
        </section>

        {/* Right: Step 2 Inspection Report */}
        <section className="lg:col-span-6 bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#1F6A43] block">
                Bước 2: Kết quả kiểm định chất lượng
              </span>
              <h2 className="text-base font-bold text-[#143D28] flex items-center gap-1.5 mt-0.5">
                <ScanEye className="w-4 h-4 text-[#1F6A43]" />
                Hồ sơ phân tích hình ảnh
              </h2>
            </div>
          </div>

          {inspecting ? (
            <div className="py-16 text-center space-y-3 text-stone-500">
              <Loader2 className="w-8 h-8 animate-spin text-[#1F6A43] mx-auto" />
              <p className="text-xs font-semibold">
                Đang nhận diện trái cây, khoanh vùng đối tượng và đánh giá ngoại quan...
              </p>
            </div>
          ) : !aiResult ? (
            <div className="py-16 px-6 text-center text-xs text-stone-400 border border-dashed border-stone-200 rounded-xl">
              Tải ảnh lô nông sản ở Bước 1 để xem ảnh khung nhận diện, điểm tin cậy, độ đồng đều và mức giá sàn gợi ý.
            </div>
          ) : (
            <div className="space-y-4">
              <div
                className={`p-3.5 rounded-xl border text-xs ${
                  aiResult.routingStatus === "REJECTED"
                    ? "bg-rose-50 border-rose-300 text-rose-900"
                    : aiResult.confidenceScore >= 80
                      ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                      : "bg-amber-50 border-amber-300 text-amber-950"
                }`}
              >
                <div className="font-bold">
                  {aiResult.routingStatus === "REJECTED"
                    ? "Không đạt yêu cầu kiểm định"
                    : aiResult.confidenceScore >= 80
                      ? "Đạt chuẩn chất lượng — Sẵn sàng gửi duyệt mở phiên"
                      : "Cần quản trị viên đối chiếu bổ sung"}
                </div>
                <p className="mt-1 opacity-90 leading-relaxed">
                  {(aiResult.explanation || "")
                    .replace(/\(?\bBR-\d+[a-z]?\b\)?:?/gi, "")
                    .trim()}
                </p>
                {aiResult.inspectionTicketId && (
                  <p className="mt-1.5 text-[11px] font-mono opacity-80">
                    Mã phiếu kiểm định: #{aiResult.inspectionTicketId.slice(0, 8).toUpperCase()} (hiệu lực 15 phút, dùng 1 lần)
                  </p>
                )}
              </div>

              {(aiResult.primaryAnnotatedImageDataUrl ||
                primaryReport?.annotatedImageDataUrl ||
                aiResult.primaryBoundingBoxImageUrl) && (
                <div className="rounded-xl overflow-hidden border border-[#DCE3D7] bg-stone-900">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      aiResult.primaryAnnotatedImageDataUrl ||
                      primaryReport?.annotatedImageDataUrl ||
                      aiResult.primaryBoundingBoxImageUrl ||
                      ""
                    }
                    alt="Ảnh khung nhận diện chất lượng trái cây"
                    className="w-full max-h-72 object-contain mx-auto"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                  <span className="text-[10px] font-semibold text-stone-500 block">
                    Độ tin cậy
                  </span>
                  <strong className="text-base font-black text-[#1F6A43]">
                    {aiResult.confidenceScore.toFixed(1)}%
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                  <span className="text-[10px] font-semibold text-stone-500 block">
                    Độ đồng đều
                  </span>
                  <strong className="text-base font-black text-emerald-700">
                    {aiResult.uniformityRatio.toFixed(1)}%
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                  <span className="text-[10px] font-semibold text-stone-500 block">
                    Tỷ lệ khuyết tật
                  </span>
                  <strong className="text-base font-black text-rose-600">
                    {aiResult.defectRate.toFixed(1)}%
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                  <span className="text-[10px] font-semibold text-stone-500 block">
                    Giá gợi ý/kg
                  </span>
                  <strong className="text-sm font-black text-[#143D28]">
                    {aiResult.routingStatus === "REJECTED"
                      ? "—"
                      : formatVnd(aiResult.unitPriceFloor)}
                  </strong>
                </div>
              </div>

              {primaryReport?.probabilities && (
                <div className="p-4 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] space-y-2">
                  <span className="text-[11px] font-bold text-[#143D28] block">
                    Tỷ lệ nhận diện theo nhóm nông sản ĐBSCL
                  </span>
                  {Object.entries(primaryReport.probabilities)
                    .sort((a, b) => b[1] - a[1])
                    .map(([crop, prob]) => (
                      <div key={crop} className="flex items-center gap-2 text-xs">
                        <span className="w-24 capitalize font-semibold text-stone-700">
                          {crop}
                        </span>
                        <div className="flex-1 h-2 bg-stone-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#1F6A43] rounded-full"
                            style={{ width: `${Math.min(100, prob)}%` }}
                          />
                        </div>
                        <span className="w-12 text-right font-mono font-bold text-[#143D28]">
                          {prob.toFixed(1)}%
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
