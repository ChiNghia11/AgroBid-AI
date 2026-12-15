"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ScanEye,
  Loader2,
  Send,
  ArrowRight,
  RotateCcw,
  ChevronDown,
  Lock,
  Sparkles,
  Image as ImageIcon,
} from "lucide-react";
import { agrobidApi, BatchInspectResponse } from "@/lib/api";
import { formatNumber, formatVnd } from "@/lib/format";
import { SectionHeader } from "@/components/SectionHeader";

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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<
    Array<{ fileName: string; dataUrl: string; sizeKb?: number }>
  >([]);
  const [inspecting, setInspecting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [aiResult, setAiResult] = useState<BatchInspectResponse | null>(null);
  const [viewOriginal, setViewOriginal] = useState(false);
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

  /**
   * Reset toàn bộ state AI & InspectionTicketId khi người dùng đổi ảnh
   * (chống gửi nhầm mã vé kiểm định của ảnh cũ).
   */
  function handleResetForReupload() {
    setAiResult(null);
    setUploadedFiles([]);
    setCreatedResult(null);
    setErrorMsg(null);
    setViewOriginal(false);
    setUploadProgress(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function runInspection(
    files: Array<{ fileName: string; dataUrl: string; sizeKb?: number }>
  ) {
    setInspecting(true);
    setErrorMsg(null);
    setCreatedResult(null);
    setAiResult(null);
    setViewOriginal(false);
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
      setAiResult(null);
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

    // Reset ngay lập tức vé AI cũ trước khi nén ảnh mới
    setAiResult(null);
    setCreatedResult(null);
    setViewOriginal(false);

    const rawFiles = Array.from(fileList);
    if (rawFiles.length > MAX_UPLOAD_IMAGES) {
      setErrorMsg(
        `Mỗi lần kiểm định chỉ hỗ trợ tối đa ${MAX_UPLOAD_IMAGES} ảnh. Hệ thống sẽ chỉ lấy ${MAX_UPLOAD_IMAGES} ảnh đầu tiên.`
      );
    } else {
      setErrorMsg(null);
    }
    const selected = rawFiles.slice(0, MAX_UPLOAD_IMAGES);
    setInspecting(true);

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
    } finally {
      e.target.value = "";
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
  const isAiPassed = Boolean(
    aiResult && aiResult.routingStatus !== "REJECTED" && aiResult.inspectionTicketId
  );
  const annotatedImgUrl =
    aiResult?.primaryAnnotatedImageDataUrl ||
    primaryReport?.annotatedImageDataUrl ||
    aiResult?.primaryBoundingBoxImageUrl ||
    null;

  const currentStep = createdResult
    ? 4
    : isAiPassed
      ? 3
      : inspecting || aiResult
        ? 2
        : 1;

  const estimatedTotalFloor = isAiPassed
    ? Math.round((aiResult?.unitPriceFloor || 0) * Math.max(0, weightKg))
    : 0;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <SectionHeader
        eyebrow="Kênh Nhà Vườn"
        title="Đăng lô nông sản & Kiểm định AI"
        subtitle="Thực hiện tuần tự 3 bước từ trên xuống để nhận diện chất lượng bằng thị giác sâu và đưa lô hàng lên sàn."
        size="lg"
      />

      {/* THANH TIẾN TRÌNH 3 BƯỚC TUYẾN TÍNH (HORIZONTAL STEPPER) */}
      <nav
        aria-label="Tiến trình đăng lô nông sản"
        className="bg-white rounded-2xl border border-[#DCE3D7] p-4 shadow-2xs"
      >
        <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { num: 1, label: "Chọn ảnh nông sản", desc: "Tự động nén < 1 MB" },
            { num: 2, label: "Kiểm định AI 2 tầng", desc: "Khung nhận diện & giá sàn" },
            { num: 3, label: "Xác nhận & Đăng sàn", desc: "Nhập sản lượng & vùng trồng" },
          ].map((step) => {
            const done = currentStep > step.num;
            const active = currentStep === step.num;
            return (
              <li
                key={step.num}
                className={`flex items-center gap-3 p-3 rounded-xl border transition ${
                  done
                    ? "bg-emerald-50/70 border-emerald-200"
                    : active
                      ? "bg-[#F6F8F4] border-[#1F6A43] ring-1 ring-[#1F6A43]/20"
                      : "bg-stone-50/70 border-stone-200/80 opacity-75"
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-black shrink-0 ${
                    done
                      ? "bg-[#1F6A43] text-white"
                      : active
                        ? "bg-[#143D28] text-white"
                        : "bg-stone-200 text-stone-600"
                  }`}
                >
                  {done ? <CheckCircle2 className="w-4 h-4" /> : step.num}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#143D28] truncate">
                    {step.label}
                  </div>
                  <div className="text-xs text-stone-500 truncate">{step.desc}</div>
                </div>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Thông báo lỗi hoặc thành công tổng */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm font-semibold flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {createdResult && (
        <div className="p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-300 text-emerald-950 space-y-3 shadow-xs">
          <div className="text-base font-extrabold flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>
              Đã tiếp nhận lô hàng #{createdResult.lotId.slice(0, 8).toUpperCase()} thành công!
            </span>
          </div>
          <p className="text-sm text-emerald-900 leading-relaxed">
            Hồ sơ đang ở trạng thái{" "}
            <strong>
              {createdResult.lotStatus === "PendingAdminReview"
                ? "Chờ quản trị viên hậu kiểm"
                : "Đã mở phiên đấu giá"}
            </strong>
            . Bạn có thể theo dõi tiến độ tại mục Lô hàng của tôi.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/farmer/lots"
              className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-sm font-bold btn-tactile"
            >
              <span>Đi tới Lô hàng của tôi</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={handleResetForReupload}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-white border border-emerald-300 text-[#143D28] hover:bg-emerald-100/50 text-sm font-bold cursor-pointer btn-tactile"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Đăng thêm lô khác</span>
            </button>
          </div>
        </div>
      )}

      {/* BƯỚC 1: TẢI ẢNH THỰC TẾ (TỰ THU GỌN THÀNH THANH TÓM TẮT KHI ĐÃ QUÉT XONG) */}
      <section className="bg-white rounded-2xl border border-[#DCE3D7] p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#1F6A43]">
              Bước 1 / 3
            </span>
            <h2 className="text-lg font-extrabold text-[#143D28]">
              Chụp hoặc tải ảnh thực tế lô trái cây
            </h2>
          </div>

          {aiResult && !inspecting && (
            <button
              type="button"
              onClick={handleResetForReupload}
              className="inline-flex items-center gap-2 px-4 min-h-[40px] rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-sm font-bold cursor-pointer btn-tactile"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Đổi ảnh / Kiểm định lại</span>
            </button>
          )}
        </div>

        {/* Nếu đã có kết quả AI -> hiện thanh tóm tắt gọn để tiết kiệm không gian */}
        {aiResult && !inspecting && uploadedFiles.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2">
                {uploadedFiles.map((f, idx) => (
                  <div
                    key={idx}
                    className="relative w-14 h-14 rounded-xl overflow-hidden border border-stone-300 bg-stone-100 shrink-0"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={f.dataUrl}
                      alt={f.fileName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#143D28] truncate">
                  Đã tải {uploadedFiles.length} ảnh mẫu để kiểm định AI
                </p>
                <p className="text-xs text-stone-600">
                  Dung lượng sau tối ưu:{" "}
                  {uploadedFiles.reduce((acc, f) => acc + (f.sizeKb || 0), 0)} KB
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-[#143D28] text-xs font-bold">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#1F6A43]" />
              Đã phân tích xong
            </span>
          </div>
        ) : (
          <>
            <label className="block p-8 rounded-2xl border-2 border-dashed border-[#86A393] bg-[#F6F8F4] hover:bg-emerald-50/60 hover:border-[#1F6A43] transition text-center cursor-pointer space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-white border border-[#DCE3D7] text-[#1F6A43] flex items-center justify-center mx-auto shadow-2xs">
                {inspecting ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <UploadCloud className="w-6 h-6" />
                )}
              </div>
              <div className="text-base font-bold text-[#143D28]">
                {inspecting
                  ? "Đang nén ảnh và chạy mô hình thị giác sâu..."
                  : "Chọn từ 1 đến 5 ảnh chụp rõ trái cây tại vườn"}
              </div>
              <p className="text-sm text-stone-600 max-w-lg mx-auto">
                Hỗ trợ JPG, PNG, WebP. Ảnh chụp điện thoại sẽ tự động tối ưu dưới 1 MB trước khi phân loại chủng loại, độ đồng đều và vết lỗi.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                disabled={inspecting}
                onChange={handleFileSelect}
                className="hidden"
              />
            </label>

            {uploadProgress && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-sm font-semibold text-[#143D28]">
                  <span>{uploadProgress.label}</span>
                  <span className="tabular-nums font-bold">{uploadProgress.percent}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-stone-200 overflow-hidden">
                  <div
                    className="h-full bg-[#1F6A43] transition-all duration-300"
                    style={{ width: `${uploadProgress.percent}%` }}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* BƯỚC 2: KẾT QUẢ KIỂM ĐỊNH AI (ĐỐI CHIẾU NGANG ẢNH BOUNDING BOX SONG SONG CHỈ SỐ) */}
      {(inspecting || aiResult) && (
        <section className="bg-white rounded-2xl border border-[#DCE3D7] p-5 sm:p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#1F6A43]">
                Bước 2 / 3
              </span>
              <h2 className="text-lg font-extrabold text-[#143D28] flex items-center gap-2">
                <ScanEye className="w-5 h-5 text-[#1F6A43]" />
                <span>Hồ sơ phân tích hình ảnh AI Deep Vision</span>
              </h2>
            </div>

            {aiResult?.inspectionTicketId && (
              <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-mono font-bold text-[#143D28]">
                Vé AI #{aiResult.inspectionTicketId.slice(0, 8).toUpperCase()} • 15 phút
              </span>
            )}
          </div>

          {inspecting ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
              <div className="lg:col-span-6 h-72 bg-stone-200 rounded-2xl" />
              <div className="lg:col-span-6 space-y-4">
                <div className="h-20 bg-stone-100 rounded-xl" />
                <div className="grid grid-cols-3 gap-3">
                  <div className="h-20 bg-stone-100 rounded-xl" />
                  <div className="h-20 bg-stone-100 rounded-xl" />
                  <div className="h-20 bg-stone-100 rounded-xl" />
                </div>
                <div className="h-20 bg-stone-100 rounded-xl" />
              </div>
            </div>
          ) : aiResult ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Cột trái Bước 2: Ảnh Bounding Box / Ảnh gốc đối chiếu tức thì */}
              <div className="lg:col-span-6 space-y-2.5">
                <div className="relative rounded-2xl overflow-hidden border border-[#DCE3D7] bg-stone-900 min-h-[260px] flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      !viewOriginal && annotatedImgUrl
                        ? annotatedImgUrl
                        : uploadedFiles[0]?.dataUrl || annotatedImgUrl || ""
                    }
                    alt="Ảnh kiểm định chất lượng trái cây"
                    className="w-full max-h-80 object-contain mx-auto"
                  />

                  {annotatedImgUrl && uploadedFiles[0]?.dataUrl && (
                    <div className="absolute bottom-3 right-3 flex items-center gap-1 bg-black/75 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setViewOriginal(false)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                          !viewOriginal ? "bg-[#1F6A43] text-white" : "text-stone-200"
                        }`}
                      >
                        <ScanEye className="w-3.5 h-3.5" />
                        Khung AI
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewOriginal(true)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                          viewOriginal ? "bg-white text-[#143D28]" : "text-stone-200"
                        }`}
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Ảnh gốc
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Cột phải Bước 2: Kết luận + 3 chỉ số chính + Giá sàn gợi ý */}
              <div className="lg:col-span-6 space-y-4">
                <div
                  className={`p-4 rounded-xl border text-sm space-y-1.5 ${
                    aiResult.routingStatus === "REJECTED"
                      ? "bg-rose-50 border-rose-300 text-rose-950"
                      : aiResult.confidenceScore >= 80
                        ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                        : "bg-amber-50 border-amber-300 text-amber-950"
                  }`}
                >
                  <div className="font-extrabold flex items-center gap-2">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>
                      {aiResult.routingStatus === "REJECTED"
                        ? "Không đạt yêu cầu kiểm định"
                        : aiResult.confidenceScore >= 80
                          ? "Đạt chuẩn chất lượng — Sẵn sàng gửi duyệt"
                          : "Cần quản trị viên đối chiếu bổ sung"}
                    </span>
                  </div>
                  <p className="text-sm opacity-90 leading-relaxed">
                    {(aiResult.explanation || "")
                      .replace(/\(?\bBR-\d+[a-z]?\b\)?:?/gi, "")
                      .trim()}
                  </p>
                </div>

                {/* 3 chỉ số chất lượng chính */}
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                    <span className="text-xs font-semibold text-stone-500 block">
                      Độ tin cậy
                    </span>
                    <strong className="text-lg font-black text-[#1F6A43] tabular-nums">
                      {aiResult.confidenceScore.toFixed(1)}%
                    </strong>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                    <span className="text-xs font-semibold text-stone-500 block">
                      Độ đồng đều
                    </span>
                    <strong className="text-lg font-black text-emerald-700 tabular-nums">
                      {aiResult.uniformityRatio.toFixed(1)}%
                    </strong>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                    <span className="text-xs font-semibold text-stone-500 block">
                      Tỷ lệ lỗi
                    </span>
                    <strong
                      className={`text-lg font-black tabular-nums ${
                        aiResult.defectRate > 10 ? "text-rose-600" : "text-stone-800"
                      }`}
                    >
                      {aiResult.defectRate.toFixed(1)}%
                    </strong>
                  </div>
                </div>

                {/* Khối Chủng loại & Đơn giá sàn gợi ý */}
                <div className="p-4 rounded-xl bg-[#143D28] text-white flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-xs text-emerald-200 block">
                      Nông sản nhận diện (khóa theo vé AI)
                    </span>
                    <strong className="text-base sm:text-lg font-black">
                      {aiResult.routingStatus === "REJECTED"
                        ? "Không hợp lệ"
                        : aiResult.detectedCropFullName}
                    </strong>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="text-xs text-emerald-200 block">
                      Đơn giá sàn gợi ý
                    </span>
                    <strong className="text-lg sm:text-xl font-black text-amber-300 tabular-nums whitespace-nowrap">
                      {aiResult.routingStatus === "REJECTED"
                        ? "—"
                        : `${formatVnd(aiResult.unitPriceFloor)} / kg`}
                    </strong>
                  </div>
                </div>

                {/* Chi tiết phân bố xác suất thu gọn */}
                {primaryReport?.probabilities && (
                  <details className="group rounded-xl border border-[#DCE3D7] bg-[#FAFCF9]">
                    <summary className="px-4 py-3 text-sm font-bold text-[#143D28] flex items-center justify-between cursor-pointer list-none select-none">
                      <span>Xem chi tiết tỷ lệ nhận diện 5 nhóm quả ĐBSCL</span>
                      <ChevronDown className="w-4 h-4 text-stone-500 group-open:rotate-180 transition-transform" />
                    </summary>
                    <div className="px-4 pb-4 pt-2 border-t border-[#DCE3D7]/70 space-y-2.5">
                      {Object.entries(primaryReport.probabilities)
                        .sort((a, b) => b[1] - a[1])
                        .map(([crop, prob]) => (
                          <div key={crop} className="flex items-center gap-3 text-sm">
                            <span className="w-24 capitalize font-semibold text-stone-700">
                              {crop}
                            </span>
                            <div className="flex-1 h-2.5 bg-stone-200 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#1F6A43] rounded-full"
                                style={{ width: `${Math.min(100, prob)}%` }}
                              />
                            </div>
                            <span className="w-14 text-right font-mono font-bold text-[#143D28] tabular-nums">
                              {prob.toFixed(1)}%
                            </span>
                          </div>
                        ))}
                    </div>
                  </details>
                )}
              </div>
            </div>
          ) : null}
        </section>
      )}

      {/* BƯỚC 3: XÁC NHẬN THÔNG TIN & GỬI HỒ SƠ LÊN SÀN */}
      <section
        className={`bg-white rounded-2xl border p-5 sm:p-6 space-y-5 shadow-xs transition ${
          isAiPassed
            ? "border-[#1F6A43]"
            : "border-[#DCE3D7] opacity-80"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#1F6A43]">
              Bước 3 / 3
            </span>
            <h2 className="text-lg font-extrabold text-[#143D28]">
              Xác nhận sản lượng, vùng trồng &amp; gửi sàn đấu giá
            </h2>
          </div>
          {!isAiPassed && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 bg-stone-100 px-3 py-1 rounded-full">
              <Lock className="w-3.5 h-3.5" />
              Mở khóa sau khi kiểm định AI đạt chuẩn
            </span>
          )}
        </div>

        {/* Dải tóm tắt kẹp đầu Bước 3 giúp đối chiếu nhanh không cần cuộn lên */}
        {isAiPassed && aiResult && (
          <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {uploadedFiles[0] && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={uploadedFiles[0].dataUrl}
                  alt={aiResult.detectedCropFullName}
                  className="w-14 h-14 rounded-xl object-cover border border-emerald-200 shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-extrabold text-[#143D28]">
                    {aiResult.detectedCropFullName}
                  </span>
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-white border border-emerald-200 text-[#1F6A43]">
                    #{aiResult.inspectionTicketId!.slice(0, 8).toUpperCase()}
                  </span>
                </div>
                <p className="text-xs text-stone-600 mt-0.5 tabular-nums">
                  Đơn giá sàn AI: {formatVnd(aiResult.unitPriceFloor)}/kg • Tin cậy{" "}
                  {aiResult.confidenceScore.toFixed(1)}%
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <span className="text-xs font-semibold text-emerald-900 block">
                Tổng giá sàn dự kiến ({formatNumber(weightKg)} kg)
              </span>
              <strong className="text-xl font-black text-[#1F6A43] tabular-nums whitespace-nowrap">
                {formatVnd(estimatedTotalFloor)}
              </strong>
            </div>
          </div>
        )}

        <form onSubmit={handleCreateLot} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-sm font-bold text-[#143D28] block mb-1.5">
                Vùng trồng / địa điểm thu hoạch
              </label>
              <input
                type="text"
                required
                disabled={!isAiPassed || submitting}
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                className="w-full px-3.5 min-h-[44px] rounded-xl border border-stone-300 text-sm font-medium focus:border-[#1F6A43] focus:outline-none disabled:bg-stone-100"
              />
            </div>

            <div>
              <label className="text-sm font-bold text-[#143D28] block mb-1.5">
                Sản lượng ước tính (kg)
              </label>
              <input
                type="number"
                required
                min={100}
                step={50}
                disabled={!isAiPassed || submitting}
                value={weightKg}
                onChange={(e) => setWeightKg(Number(e.target.value || 1000))}
                className="w-full px-3.5 min-h-[44px] rounded-xl border border-stone-300 text-base font-extrabold text-[#143D28] tabular-nums focus:border-[#1F6A43] focus:outline-none disabled:bg-stone-100"
              />
            </div>

            <div>
              <label className="text-sm font-bold text-[#143D28] block mb-1.5">
                Thời lượng phiên đấu giá
              </label>
              <select
                disabled={!isAiPassed || submitting}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3.5 min-h-[44px] rounded-xl border border-stone-300 bg-white text-sm font-bold text-stone-800 focus:border-[#1F6A43] focus:outline-none disabled:bg-stone-100"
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
            disabled={submitting || inspecting || !isAiPassed}
            className="w-full min-h-[48px] px-6 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:bg-stone-300 disabled:cursor-not-allowed text-white font-bold text-base flex items-center justify-center gap-2 shadow-xs cursor-pointer btn-tactile"
          >
            {submitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Đang gửi hồ sơ lô hàng...</span>
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                <span>Gửi hồ sơ lô nông sản lên sàn</span>
              </>
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
