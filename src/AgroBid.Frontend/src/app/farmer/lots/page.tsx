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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Lô hàng của tôi &amp; Bàn giao QR ({lots.length})
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Theo dõi trạng thái hậu kiểm, giám sát đấu giá và xác nhận cấp mã QR bàn giao cho đơn vị vận chuyển tại vườn.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/farmer/create-lot"
            className="px-3.5 py-2 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Đăng lô mới</span>
          </Link>
          <button
            type="button"
            onClick={loadLots}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: "ALL", label: "Tất cả" },
          { id: "PENDING", label: "Chờ hậu kiểm" },
          { id: "LIVE", label: "Đang đấu giá" },
          { id: "SETTLED", label: "Đã bàn giao" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id as typeof filter)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              filter === tab.id
                ? "bg-[#1F6A43] text-white"
                : "bg-white border border-stone-200 text-stone-600 hover:bg-stone-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43] mx-auto mb-2" />
          <p className="text-xs font-semibold">Đang tải danh sách lô hàng...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-dashed border-stone-300 text-center space-y-2">
          <p className="text-sm font-bold text-[#143D28]">
            Không có lô hàng nào trong danh mục này
          </p>
          <p className="text-xs text-stone-500">
            Bạn có thể đăng lô nông sản mới để đưa lên sàn đấu giá.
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
                className="bg-white rounded-2xl border border-[#DCE3D7] p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
              >
                {/* Image + Basic Info */}
                <div className="lg:col-span-5 flex items-start gap-4">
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
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${meta.cls}`}
                      >
                        {meta.text}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${grade.badgeClass}`}
                      >
                        {grade.text}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#143D28] truncate">
                      {lot.cropName}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                      <span className="inline-flex items-center gap-1">
                        <Scale className="w-3.5 h-3.5 text-[#1F6A43]" />
                        {formatNumber(lot.estimatedWeightKg)} kg
                      </span>
                      <span className="inline-flex items-center gap-1 text-sky-700">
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
                    <div className="text-[11px] text-stone-400">
                      Đăng lúc: {formatDateTime(lot.createdAtUtc)}
                    </div>
                  </div>
                </div>

                {/* Pricing & Session Link */}
                <div className="lg:col-span-3 space-y-1.5 text-xs border-t lg:border-t-0 lg:border-l border-stone-100 pt-3 lg:pt-0 lg:pl-4">
                  <div className="flex justify-between">
                    <span className="text-stone-500">Giá sàn:</span>
                    <strong className="text-stone-800">
                      {formatVnd(lot.suggestedFloorPrice)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">Giá cao nhất:</span>
                    <strong className="text-[#1F6A43]">
                      {lot.currentHighestBid && lot.currentHighestBid > 0
                        ? formatVnd(lot.currentHighestBid)
                        : "Chưa có lượt đặt"}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">Tin cậy kiểm định:</span>
                    <strong className="text-stone-700">
                      {lot.confidenceScore.toFixed(1)}%
                    </strong>
                  </div>
                  {lot.sessionId && (
                    <div className="pt-1">
                      <Link
                        href={`/auction/${lot.sessionId}`}
                        className="text-xs font-bold text-[#1F6A43] hover:underline inline-flex items-center gap-1"
                      >
                        <span>Theo dõi phòng đấu giá</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  )}
                </div>

                {/* 2-Party Handover QR Panel (Farmer Side Only) */}
                <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-stone-100 pt-3 lg:pt-0 lg:pl-4">
                  {lot.handoverSettledAtUtc ? (
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                      <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        <span>Đã bàn giao QR và quyết toán</span>
                      </div>
                      <p className="text-[11px] text-emerald-800">
                        Hoàn tất lúc {formatDateTime(lot.handoverSettledAtUtc)}.
                      </p>
                    </div>
                  ) : lot.isFarmerConfirmedHandover && lot.handoverQrCode && !isQrExpired ? (
                    <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-300 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-950 inline-flex items-center gap-1.5">
                          <QrCode className="w-4 h-4 text-amber-700" />
                          Mã xác nhận bàn giao tại vườn
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(lot.handoverQrCode!)}
                          className="px-2 py-1 rounded-md bg-white border border-amber-300 text-amber-900 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedCode === lot.handoverQrCode ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              Đã chép
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Sao chép
                            </>
                          )}
                        </button>
                      </div>
                      <div className="py-2 px-3 rounded-lg bg-white border border-amber-200 text-center font-mono text-base font-black tracking-widest text-[#143D28]">
                        {lot.handoverQrCode}
                      </div>
                      <p className="text-[11px] text-amber-900/90 leading-relaxed">
                        Chỉ cung cấp mã này cho tài xế đơn vị vận chuyển sau khi cân kiểm thực tế tại vườn để đối chiếu và giải ngân.
                        {lot.handoverQrExpiresAtUtc && (
                          <span className="block mt-1 font-semibold">
                            Hiệu lực đến: {formatDateTime(lot.handoverQrExpiresAtUtc)}
                          </span>
                        )}
                      </p>
                    </div>
                  ) : canConfirmQr && lot.sessionId ? (
                    <div className="space-y-2 text-xs">
                      <p className="text-[11px] text-stone-600 leading-relaxed">
                        {isQrExpired
                          ? "Mã QR trước đó đã hết hạn 24 giờ. Bấm để tạo mã QR bàn giao mới."
                          : "Phiên đã chốt người thắng. Khi lô hàng đã đóng gói xong tại vườn, hãy bấm xác nhận để sinh mã QR bàn giao (hiệu lực 24 giờ)."}
                      </p>
                      <button
                        type="button"
                        disabled={confirmingSessionId === lot.sessionId}
                        onClick={() => handleConfirmHandover(lot.sessionId!)}
                        className="w-full py-2.5 px-3 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        {confirmingSessionId === lot.sessionId ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <QrCode className="w-4 h-4" />
                        )}
                        <span>
                          {isQrExpired
                            ? "Cấp lại mã QR bàn giao mới"
                            : "Xác nhận sẵn sàng bàn giao & Cấp mã QR"}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-[11px] text-stone-500">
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
