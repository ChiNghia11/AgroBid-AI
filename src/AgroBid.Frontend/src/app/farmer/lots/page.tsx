"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Loader2,
  ExternalLink,
  QrCode,
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  Scale,
  ThermometerSnowflake,
  MapPin,
  UploadCloud,
} from "lucide-react";
import { agrobidApi, FarmerLotItem } from "@/lib/api";
import {
  formatDateTime,
  formatNumber,
  formatVnd,
  gradeLabel,
  resolveImageUrl,
} from "@/lib/format";
import { SectionHeader } from "@/components/SectionHeader";

function statusMeta(lot: FarmerLotItem) {
  if (lot.handoverSettledAtUtc || lot.sessionStatus === "Settled") {
    return { text: "Đã bàn giao & giải ngân", cls: "bg-emerald-100 text-emerald-900" };
  }
  if (lot.sessionStatus === "Completed") {
    return { text: "Đã chốt phiên — Chờ bàn giao QR", cls: "bg-indigo-100 text-indigo-900" };
  }
  if (lot.sessionStatus === "Cancelled" || lot.lotStatus === "Cancelled") {
    return { text: "Đã hủy / Hết giờ không có người mua", cls: "bg-rose-100 text-rose-800" };
  }
  if (
    lot.sessionStatus === "LiveBidding" ||
    lot.sessionStatus === "SoftCloseExtended"
  ) {
    return { text: "Đang đấu giá trực tiếp", cls: "bg-sky-100 text-sky-900" };
  }
  if (lot.lotStatus === "PendingAdminReview") {
    return { text: "Chờ quản trị hậu kiểm", cls: "bg-amber-100 text-amber-900" };
  }
  return { text: lot.sessionStatus || lot.lotStatus, cls: "bg-stone-100 text-stone-700" };
}

export default function FarmerLotsPage() {
  const [lots, setLots] = useState<FarmerLotItem[]>([]);
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "LIVE" | "SETTLED">("ALL");
  const [loading, setLoading] = useState(true);
  const [confirmingSessionId, setConfirmingSessionId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadLots = useCallback(async () => {
    setLoading(true);
    try {
      const data = await agrobidApi.getMyLots();
      setLots(data);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách lô hàng của bạn.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLots();
  }, [loadLots]);

  async function handleConfirmHandover(sessionId: string) {
    setConfirmingSessionId(sessionId);
    setFeedback(null);
    try {
      const res = await agrobidApi.farmerConfirmHandover(sessionId);
      setFeedback({ type: "success", text: res.message });
      await loadLots();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Xác nhận sẵn sàng bàn giao thất bại.",
      });
    } finally {
      setConfirmingSessionId(null);
    }
  }

  function handleCopyCode(code: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    }
  }

  const filtered = lots.filter((l) => {
    if (filter === "PENDING") return l.lotStatus === "PendingAdminReview";
    if (filter === "LIVE")
      return (
        l.sessionStatus === "LiveBidding" ||
        l.sessionStatus === "SoftCloseExtended"
      );
    if (filter === "SETTLED")
      return (
        Boolean(l.handoverSettledAtUtc) ||
        l.sessionStatus === "Settled" ||
        l.sessionStatus === "Completed"
      );
    return true;
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Kênh Nhà Vườn"
        title="Lô hàng của tôi & Bàn giao QR"
        count={lots.length}
        subtitle="Theo dõi tiến độ hậu kiểm AI, giám sát đấu giá trực tiếp và cấp mã QR bàn giao tại vườn cho tài xế xe lạnh."
        size="lg"
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/farmer/create-lot"
              className="px-4 min-h-[42px] rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-sm font-bold inline-flex items-center gap-2 shadow-2xs btn-tactile"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Đăng lô mới</span>
            </Link>
            <button
              type="button"
              onClick={loadLots}
              disabled={loading}
              className="px-4 min-h-[42px] rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-sm font-bold inline-flex items-center gap-2 cursor-pointer btn-tactile"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span>Làm mới</span>
            </button>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        {[
          { id: "ALL", label: "Tất cả" },
          { id: "PENDING", label: "Chờ hậu kiểm" },
          { id: "LIVE", label: "Đang đấu giá" },
          { id: "SETTLED", label: "Đã chốt / Bàn giao" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id as typeof filter)}
            className={`px-4 min-h-[40px] rounded-xl text-sm font-bold transition cursor-pointer btn-tactile ${
              filter === tab.id
                ? "bg-[#1F6A43] text-white shadow-2xs"
                : "bg-white border border-[#DCE3D7] text-stone-700 hover:bg-emerald-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm font-semibold flex items-start gap-2.5 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-950"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-4 animate-pulse">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-44 bg-white rounded-2xl border border-[#DCE3D7]"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-dashed border-stone-300 text-center space-y-3">
          <p className="text-base font-bold text-[#143D28]">
            Không có lô hàng nào trong danh mục này
          </p>
          <p className="text-sm text-stone-600">
            Bạn có thể đăng lô nông sản mới để chạy kiểm định AI và đưa lên sàn đấu giá.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((lot) => {
            const meta = statusMeta(lot);
            const grade = gradeLabel(lot.assignedGrade);
            const thumb =
              lot.uploadedImages?.[0] ||
              resolveImageUrl(lot.boundingBoxImageUrl, lot.cropName);
            const isQrExpired =
              Boolean(lot.handoverQrExpiresAtUtc) &&
              new Date(
                lot.handoverQrExpiresAtUtc!.endsWith("Z")
                  ? lot.handoverQrExpiresAtUtc!
                  : `${lot.handoverQrExpiresAtUtc}Z`
              ).getTime() <= Date.now();
            const canConfirmQr =
              Boolean(lot.sessionId) &&
              Boolean(lot.leaderBuyerId) &&
              lot.sessionStatus === "Completed" &&
              !lot.handoverSettledAtUtc &&
              (!lot.isFarmerConfirmedHandover || isQrExpired);

            return (
              <article
                key={lot.lotId}
                className="bg-white rounded-2xl border border-[#DCE3D7] shadow-xs overflow-hidden grid grid-cols-1 lg:grid-cols-12"
              >
                {/* CỤM TRÁI (8/12): THÔNG TIN LÔ & DIỄN BIẾN GIÁ */}
                <div className="lg:col-span-8 p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                  <div className="md:col-span-7 flex items-start gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumb}
                      alt={lot.cropName}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = resolveImageUrl(
                          null,
                          lot.cropName
                        );
                      }}
                      className="w-24 h-24 rounded-xl object-cover border border-stone-200 shrink-0"
                    />
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${meta.cls}`}
                        >
                          {meta.text}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${grade.badgeClass}`}
                        >
                          {grade.text}
                        </span>
                      </div>
                      <h3 className="text-lg font-extrabold text-[#143D28] truncate">
                        {lot.cropName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-stone-800">
                          <Scale className="w-4 h-4 text-[#1F6A43]" />
                          {formatNumber(lot.estimatedWeightKg)} kg
                        </span>
                        <span className="inline-flex items-center gap-1 text-sky-700 font-medium">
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
                      <div className="text-xs text-stone-500">
                        Đăng lúc: {formatDateTime(lot.createdAtUtc)}
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-5 space-y-2 text-sm border-t md:border-t-0 md:border-l border-stone-100 pt-4 md:pt-0 md:pl-5">
                    <div className="flex justify-between gap-2">
                      <span className="text-stone-500">Giá sàn:</span>
                      <strong className="text-stone-800 tabular-nums whitespace-nowrap">
                        {formatVnd(lot.suggestedFloorPrice)}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-stone-500">Giá cao nhất:</span>
                      <strong className="text-[#1F6A43] tabular-nums whitespace-nowrap">
                        {lot.currentHighestBid && lot.currentHighestBid > 0
                          ? formatVnd(lot.currentHighestBid)
                          : "Chưa có lượt đặt"}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-stone-500">Tin cậy AI:</span>
                      <strong className="text-stone-800 tabular-nums">
                        {lot.confidenceScore.toFixed(1)}%
                      </strong>
                    </div>
                    {lot.sessionId && (
                      <div className="pt-1.5">
                        <Link
                          href={`/auction/${lot.sessionId}`}
                          className="text-sm font-bold text-[#1F6A43] hover:underline inline-flex items-center gap-1.5"
                        >
                          <span>Theo dõi phòng đấu giá</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    )}
                  </div>
                </div>

                {/* CỤM PHẢI (4/12): KHU VỰC CẤP MÃ QR BÀN GIAO (NỀN XANH NHẠT TÁCH BIỆT) */}
                <div className="lg:col-span-4 bg-[#F2F7F4] border-t lg:border-t-0 lg:border-l border-[#C5D2BC] p-5 flex flex-col justify-center">
                  {lot.handoverSettledAtUtc ? (
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm space-y-1">
                      <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        <span>Đã bàn giao QR và quyết toán</span>
                      </div>
                      <p className="text-xs text-emerald-800">
                        Hoàn tất lúc {formatDateTime(lot.handoverSettledAtUtc)}.
                      </p>
                    </div>
                  ) : lot.isFarmerConfirmedHandover && lot.handoverQrCode && !isQrExpired ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-amber-950 inline-flex items-center gap-1.5">
                          <QrCode className="w-4 h-4 text-amber-700" />
                          Mã QR bàn giao
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(lot.handoverQrCode!)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedCode === lot.handoverQrCode ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Đã chép
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Sao chép
                            </>
                          )}
                        </button>
                      </div>
                      <div className="py-2.5 px-3 rounded-xl bg-white border border-amber-200 text-center font-mono text-lg font-black tracking-widest text-[#143D28]">
                        {lot.handoverQrCode}
                      </div>
                      <p className="text-xs text-amber-900/90 leading-relaxed">
                        Chỉ cung cấp mã cho tài xế xe lạnh sau khi cân kiểm thực tế tại vườn.
                        {lot.handoverQrExpiresAtUtc && (
                          <span className="block mt-1 font-bold">
                            Hiệu lực đến: {formatDateTime(lot.handoverQrExpiresAtUtc)}
                          </span>
                        )}
                      </p>
                    </div>
                  ) : canConfirmQr && lot.sessionId ? (
                    <div className="space-y-3 text-sm">
                      <p className="text-xs text-stone-700 leading-relaxed">
                        {isQrExpired
                          ? "Mã QR trước đó đã hết hạn 24 giờ. Bấm để cấp mã bàn giao mới."
                          : "Phiên đã chốt người thắng. Khi lô hàng đã đóng gói xong tại vườn, hãy bấm xác nhận để xuất mã QR bàn giao."}
                      </p>
                      <button
                        type="button"
                        disabled={confirmingSessionId === lot.sessionId}
                        onClick={() => handleConfirmHandover(lot.sessionId!)}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer btn-tactile"
                      >
                        {confirmingSessionId === lot.sessionId ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <QrCode className="w-4 h-4" />
                        )}
                        <span>
                          {isQrExpired
                            ? "Cấp lại mã QR mới"
                            : "Xác nhận sẵn sàng & Cấp QR"}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-white/80 border border-[#DCE3D7] text-xs text-stone-600 leading-relaxed">
                      {lot.lotStatus === "PendingAdminReview"
                        ? "Lô hàng đang chờ quản trị viên thẩm định trước khi mở phiên."
                        : lot.sessionStatus === "Cancelled"
                          ? "Lô hàng không được mở phiên hoặc phiên đã hủy."
                          : lot.sessionStatus === "LiveBidding" ||
                              lot.sessionStatus === "SoftCloseExtended"
                            ? "Phiên đang đấu giá trực tuyến — nút cấp mã QR bàn giao sẽ mở ngay khi phiên kết thúc và chốt người thắng."
                            : "Mã bàn giao QR sẽ khả dụng ngay khi phiên kết thúc và có thương lái trúng đấu giá."}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
