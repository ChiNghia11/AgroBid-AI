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
    <article className="bg-white rounded-2xl border border-[#DCE3D7] shadow-xs hover:border-[#1F6A43]/60 transition overflow-hidden flex flex-col">
      <div className="relative h-60 bg-stone-900 overflow-hidden">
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

        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
          <span
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${gradeInfo.badgeClass}`}
          >
            {gradeInfo.text}
          </span>
        </div>

        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-black/75 p-1 rounded-lg">
            {bboxSrc && (
              <button
                type="button"
                onClick={() => setViewMode("bbox")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                  viewMode === "bbox"
                    ? "bg-[#1F6A43] text-white"
                    : "text-stone-200 hover:text-white"
                }`}
              >
                <ScanEye className="w-3.5 h-3.5" />
                <span>Ảnh khung nhận diện</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode("original")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                viewMode === "original" || !bboxSrc
                  ? "bg-white text-[#143D28]"
                  : "text-stone-200 hover:text-white"
              }`}
            >
              Ảnh gốc ({Math.max(1, uploadedList.length)})
            </button>
          </div>

          <span className="px-2 py-1 rounded-md bg-black/75 text-white text-[11px] font-mono">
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
              className={`w-11 h-11 rounded-lg overflow-hidden border-2 shrink-0 ${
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

      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-3">
          <div>
            <h3 className="text-base font-bold text-[#143D28] leading-snug">
              {lot.cropName}
            </h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600 mt-1">
              <span className="inline-flex items-center gap-1 font-medium">
                <Scale className="w-3.5 h-3.5 text-[#1F6A43]" />
                {formatNumber(lot.estimatedWeightKg)} kg
              </span>
              <span className="inline-flex items-center gap-1 text-sky-700 font-medium">
                <ThermometerSnowflake className="w-3.5 h-3.5" />
                {lot.requiredColdTempCelsius}°C
              </span>
              {lot.customOrigin && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-stone-400" />
                  {lot.customOrigin}
                </span>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#143D28]">
                Kết quả kiểm định hình ảnh
              </span>
              <span className="font-mono font-bold text-sm text-[#1F6A43]">
                {lot.confidenceScore.toFixed(1)}%
              </span>
            </div>

            <div className="w-full h-1.5 rounded-full bg-stone-200 overflow-hidden">
              <div
                className={`h-full rounded-full ${confidenceColor}`}
                style={{
                  width: `${Math.min(100, Math.max(5, lot.confidenceScore))}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-lg bg-white border border-stone-200/80">
                <span className="block text-[10px] font-semibold text-stone-500">
                  Độ tin cậy
                </span>
                <strong className="text-sm font-bold text-[#143D28]">
                  {lot.confidenceScore.toFixed(1)}%
                </strong>
              </div>
              <div className="p-2 rounded-lg bg-white border border-stone-200/80">
                <span className="block text-[10px] font-semibold text-stone-500">
                  Độ đồng đều
                </span>
                <strong className="text-sm font-bold text-emerald-700">
                  {lot.uniformityRatio.toFixed(1)}%
                </strong>
              </div>
              <div className="p-2 rounded-lg bg-white border border-stone-200/80">
                <span className="block text-[10px] font-semibold text-stone-500">
                  Tỷ lệ lỗi
                </span>
                <strong
                  className={`text-sm font-bold ${
                    lot.defectRate > 10 ? "text-rose-600" : "text-stone-800"
                  }`}
                >
                  {lot.defectRate.toFixed(1)}%
                </strong>
              </div>
            </div>

            {lot.confidenceScore < 80 && (
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Điểm tin cậy ở mức trung bình (50%–79%), cần kiểm tra kỹ ảnh
                  trước khi phê duyệt.
                </span>
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold text-emerald-900 block">
                Giá sàn đề xuất
              </span>
              <span className="text-lg font-black text-[#1F6A43]">
                {formatVnd(lot.suggestedFloorPrice)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-stone-500 block">
                Đơn giá quy đổi
              </span>
              <strong className="text-xs font-bold text-[#143D28]">
                ~{formatNumber(unitFloorPrice)} đ/kg
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-1 text-[11px] text-stone-400">
            <Clock className="w-3 h-3" />
            <span>Gửi hồ sơ lúc: {formatDateTime(lot.createdAtUtc)}</span>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2 pt-2 border-t border-stone-100">
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => onApprove(lot.lotId)}
            className="col-span-8 py-2.5 px-3 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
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
            className="col-span-4 py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 disabled:opacity-60 text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer"
          >
            <XCircle className="w-4 h-4" />
            <span>Từ chối</span>
          </button>
        </div>
      </div>
    </article>
  );
}
