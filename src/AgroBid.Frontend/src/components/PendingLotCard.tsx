"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Scale,
  ThermometerSnowflake,
  MapPin,
  ScanEye,
  AlertTriangle,
  Clock,
  Loader2,
} from "lucide-react";
import { PendingReviewLot } from "@/lib/api";
import {
  formatDateTime,
  formatNumber,
  formatVnd,
  gradeLabel,
  resolveImageUrl,
} from "@/lib/format";

interface PendingLotCardProps {
  lot: PendingReviewLot;
  isProcessing: boolean;
  onApprove: (lotId: string) => Promise<void>;
  onReject: (lotId: string) => Promise<void>;
}

export function PendingLotCard({
  lot,
  isProcessing,
  onApprove,
  onReject,
}: PendingLotCardProps) {
  const hasRealBboxUrl =
    Boolean(lot.boundingBoxImageUrl) &&
    (lot.boundingBoxImageUrl!.startsWith("http") ||
      lot.boundingBoxImageUrl!.startsWith("data:") ||
      lot.boundingBoxImageUrl!.startsWith("/outputs/"));

  const [viewMode, setViewMode] = useState<"bbox" | "original">(
    hasRealBboxUrl ? "bbox" : "original"
  );
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);

  const uploadedList = lot.uploadedImages || [];
  const bboxSrc = hasRealBboxUrl
    ? resolveImageUrl(lot.boundingBoxImageUrl, lot.cropName)
    : null;
  const originalSrc =
    uploadedList.length > 0
      ? uploadedList[selectedImgIdx] || uploadedList[0]
      : resolveImageUrl(null, lot.cropName);

  const activeImageSrc = viewMode === "bbox" && bboxSrc ? bboxSrc : originalSrc;
  const gradeInfo = gradeLabel(lot.assignedGrade);
  const unitFloorPrice =
    lot.estimatedWeightKg > 0
      ? Math.round(lot.suggestedFloorPrice / lot.estimatedWeightKg)
      : 0;

  const confidenceColor =
    lot.confidenceScore >= 80
      ? "bg-emerald-500"
      : lot.confidenceScore >= 50
        ? "bg-amber-500"
        : "bg-rose-500";

  return (
    <article className="agro-card-interactive bg-white rounded-2xl border border-[#DCE3D7] shadow-xs hover:shadow-md hover:border-[#1F6A43] overflow-hidden flex flex-col">
      {/* TẦNG 1: ẢNH KIỂM ĐỊNH LỚN + CHUYỂN ĐỔI KHUNG AI / ẢNH GỐC */}
      <div className="relative h-64 bg-stone-900 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={activeImageSrc}
          alt={`Ảnh kiểm định - ${lot.cropName}`}
          className="w-full h-full object-cover"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = resolveImageUrl(
              null,
              lot.cropName
            );
          }}
        />

        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
          <span
            className={`px-3 py-1 rounded-md text-xs font-bold border shadow-2xs ${gradeInfo.badgeClass}`}
          >
            {gradeInfo.text}
          </span>
        </div>

        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-black/80 p-1 rounded-xl">
            {bboxSrc && (
              <button
                type="button"
                onClick={() => setViewMode("bbox")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === "bbox"
                    ? "bg-[#1F6A43] text-white"
                    : "text-stone-200 hover:text-white"
                }`}
              >
                <ScanEye className="w-3.5 h-3.5" />
                <span>Khung AI</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode("original")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                viewMode === "original" || !bboxSrc
                  ? "bg-white text-[#143D28]"
                  : "text-stone-200 hover:text-white"
              }`}
            >
              Ảnh gốc ({Math.max(1, uploadedList.length)})
            </button>
          </div>

          <span className="px-2.5 py-1 rounded-lg bg-black/80 text-white text-xs font-mono font-bold">
            #{lot.lotId.slice(0, 8).toUpperCase()}
          </span>
        </div>
      </div>

      {uploadedList.length > 1 && (
        <div className="px-5 pt-3 flex items-center gap-2 overflow-x-auto">
          {uploadedList.map((img, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setViewMode("original");
                setSelectedImgIdx(i);
              }}
              className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                viewMode === "original" && selectedImgIdx === i
                  ? "border-[#1F6A43]"
                  : "border-stone-200"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {/* TẦNG 2 & 3: THÔNG TIN LÔ + CHỈ SỐ AI + THANH DUYỆT/TỪ CHỐI */}
      <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-5">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <h3 className="text-lg font-extrabold text-[#143D28] leading-snug">
              {lot.cropName}
            </h3>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-600">
              <span className="inline-flex items-center gap-1.5 font-bold text-stone-800">
                <Scale className="w-4 h-4 text-[#1F6A43]" />
                {formatNumber(lot.estimatedWeightKg)} kg
              </span>
              <span className="inline-flex items-center gap-1.5 text-sky-700 font-semibold">
                <ThermometerSnowflake className="w-4 h-4" />
                {lot.requiredColdTempCelsius}°C
              </span>
              {lot.customOrigin && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-4 h-4 text-stone-400" />
                  {lot.customOrigin}
                </span>
              )}
            </div>
          </div>

          {/* 3 Chỉ số kiểm định AI rõ ràng */}
          <div className="p-4 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-bold text-[#143D28]">
                Điểm đánh giá AI Deep Vision
              </span>
              <span className="font-mono font-black text-base text-[#1F6A43] tabular-nums">
                {lot.confidenceScore.toFixed(1)}%
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-stone-200 overflow-hidden">
              <div
                className={`h-full rounded-full ${confidenceColor}`}
                style={{
                  width: `${Math.min(100, Math.max(5, lot.confidenceScore))}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-2.5 rounded-xl bg-white border border-stone-200/80">
                <span className="block text-xs font-semibold text-stone-500">
                  Độ tin cậy
                </span>
                <strong className="text-base font-black text-[#143D28] tabular-nums">
                  {lot.confidenceScore.toFixed(1)}%
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-stone-200/80">
                <span className="block text-xs font-semibold text-stone-500">
                  Độ đồng đều
                </span>
                <strong className="text-base font-black text-emerald-700 tabular-nums">
                  {lot.uniformityRatio.toFixed(1)}%
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-stone-200/80">
                <span className="block text-xs font-semibold text-stone-500">
                  Tỷ lệ lỗi
                </span>
                <strong
                  className={`text-base font-black tabular-nums ${
                    lot.defectRate > 10 ? "text-rose-600" : "text-stone-800"
                  }`}
                >
                  {lot.defectRate.toFixed(1)}%
                </strong>
              </div>
            </div>

            {lot.confidenceScore < 80 && (
              <div className="flex items-start gap-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Điểm tin cậy ở mức trung bình (50%–79%), vui lòng kiểm tra kỹ ảnh gốc và khung AI trước khi phê duyệt.
                </span>
              </div>
            )}
          </div>

          {/* Giá sàn đề xuất */}
          <div className="p-4 rounded-xl bg-emerald-50/80 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-emerald-900 block">
                Giá sàn đề xuất mở phiên
              </span>
              <span className="text-xl font-black text-[#1F6A43] tabular-nums whitespace-nowrap">
                {formatVnd(lot.suggestedFloorPrice)}
              </span>
            </div>
            <div className="text-left sm:text-right">
              <span className="text-xs text-stone-600 block">Đơn giá quy đổi</span>
              <strong className="text-sm font-extrabold text-[#143D28] tabular-nums whitespace-nowrap">
                ~{formatNumber(unitFloorPrice)} đ/kg
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-stone-500">
            <Clock className="w-3.5 h-3.5" />
            <span>Gửi hồ sơ lúc: {formatDateTime(lot.createdAtUtc)}</span>
          </div>
        </div>

        {/* Thanh hành động 44px rõ ràng */}
        <div className="grid grid-cols-12 gap-2.5 pt-3 border-t border-stone-100">
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => onApprove(lot.lotId)}
            className="col-span-8 min-h-[44px] px-4 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer btn-tactile"
          >
            {isProcessing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>Phê duyệt mở phiên</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => onReject(lot.lotId)}
            className="col-span-4 min-h-[44px] px-3 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 disabled:opacity-60 text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer btn-tactile"
          >
            <XCircle className="w-4 h-4" />
            <span>Từ chối</span>
          </button>
        </div>
      </div>
    </article>
  );
}
