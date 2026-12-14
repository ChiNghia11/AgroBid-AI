"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Truck,
  RefreshCw,
  Loader2,
  MapPin,
  ThermometerSnowflake,
  Scale,
  Phone,
  QrCode,
  CheckCircle2,
  Clock,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import { agrobidApi, LogisticsDispatchItem } from "@/lib/api";
import { formatDateTime, formatNumber, formatVnd } from "@/lib/format";

type SettlementScenario = "STANDARD_ACCEPT" | "BUYER_DEFAULT" | "FARMER_BREACH";

function scenarioLabel(scenario: string | null) {
  switch (scenario) {
    case "STANDARD_ACCEPT":
      return "Đạt chuẩn chất lượng — Đã giải ngân cho nhà vườn";
    case "BUYER_DEFAULT":
      return "Thương lái từ chối vô lý — Bồi thường cọc cho nhà vườn";
    case "FARMER_BREACH":
      return "Sai lệch chất lượng — Hoàn cọc 100% cho thương lái";
    default:
      return scenario || "Đã quyết toán";
  }
}

export default function LogisticsDispatchPage() {
  const [items, setItems] = useState<LogisticsDispatchItem[]>([]);
  const [filter, setFilter] = useState<"ALL" | "READY" | "WAITING" | "SETTLED">(
    "ALL"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Per-session form state for Step 2 QR verification
  const [qrInputs, setQrInputs] = useState<Record<string, string>>({});
  const [scenarios, setScenarios] = useState<Record<string, SettlementScenario>>({});
  const [paid90Flags, setPaid90Flags] = useState<Record<string, boolean>>({});
  const [submittingSessionId, setSubmittingSessionId] = useState<string | null>(
    null
  );

  const loadDispatch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await agrobidApi.getLogisticsDispatch();
      setItems(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải danh sách lệnh thu gom vận chuyển."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDispatch();
  }, [loadDispatch]);

  const readyCount = items.filter(
    (i) => i.isFarmerConfirmedHandover && !i.settledAtUtc
  ).length;
  const waitingCount = items.filter(
    (i) => !i.isFarmerConfirmedHandover && !i.settledAtUtc
  ).length;
  const settledCount = items.filter((i) => Boolean(i.settledAtUtc)).length;

  const filtered = items.filter((i) => {
    if (filter === "READY") return i.isFarmerConfirmedHandover && !i.settledAtUtc;
    if (filter === "WAITING") return !i.isFarmerConfirmedHandover && !i.settledAtUtc;
    if (filter === "SETTLED") return Boolean(i.settledAtUtc);
    return true;
  });

  async function handleSettleQr(e: React.FormEvent, sessionId: string) {
    e.preventDefault();
    const qrCode = (qrInputs[sessionId] || "").trim().toUpperCase();
    const scenario: SettlementScenario = scenarios[sessionId] || "STANDARD_ACCEPT";
    const isRemaining90PercentPaid = paid90Flags[sessionId] ?? true;

    if (!qrCode) {
      setFeedback({
        type: "error",
        text: "Vui lòng nhập mã QR bàn giao do nhà vườn cung cấp tại vườn.",
      });
      return;
    }

    setSubmittingSessionId(sessionId);
    setFeedback(null);
    try {
      const res = await agrobidApi.settleQrHandover(sessionId, {
        qrCode,
        verificationScenario: scenario,
        isRemaining90PercentPaid:
          scenario === "STANDARD_ACCEPT" ? isRemaining90PercentPaid : false,
      });
      const normalizedMessage =
        res.scenarioApplied === "STANDARD_ACCEPT"
          ? `Đối soát QR 2 phía hợp lệ! Đã giải ngân ${formatVnd(res.finalPrice)} cho Nhà vườn.`
          : res.summaryMessage.replace(/(\d),(\d{3})/g, "$1.$2").replace(/₫/g, "đ");
      setFeedback({ type: "success", text: normalizedMessage });
      setQrInputs((prev) => ({ ...prev, [sessionId]: "" }));
      await loadDispatch();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Xác nhận mã QR bàn giao thất bại.",
      });
    } finally {
      setSubmittingSessionId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Danh sách thu gom &amp; Xác nhận bàn giao QR
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Tiếp nhận đơn cần thu gom tại vườn, theo dõi yêu cầu nhiệt độ xe lạnh và đối chiếu mã QR hai chiều để quyết toán giao dịch.
          </p>
        </div>

        <button
          type="button"
          onClick={loadDispatch}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Làm mới lệnh điều phối
        </button>
      </div>

      {/* Real SQL Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-[#DCE3D7]">
          <span className="text-xs font-semibold text-stone-500 block">
            Sẵn sàng bàn giao QR tại vườn
          </span>
          <strong className="text-2xl font-black text-[#1F6A43]">
            {readyCount}
          </strong>
        </div>
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
          <span className="text-xs font-semibold text-amber-900 block">
            Chờ nhà vườn xác nhận sẵn sàng
          </span>
          <strong className="text-2xl font-black text-amber-700">
            {waitingCount}
          </strong>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
          <span className="text-xs font-semibold text-emerald-900 block">
            Đã đối chiếu QR &amp; hoàn tất
          </span>
          <strong className="text-2xl font-black text-emerald-700">
            {settledCount}
          </strong>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "ALL", label: `Tất cả (${items.length})` },
          { id: "READY", label: `Sẵn sàng thu gom (${readyCount})` },
          { id: "WAITING", label: `Chờ nhà vườn (${waitingCount})` },
          { id: "SETTLED", label: `Đã bàn giao (${settledCount})` },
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
          className={`p-4 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-300 text-emerald-950"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43] mx-auto mb-2" />
          <p className="text-xs font-semibold">Đang tải lệnh vận chuyển...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-dashed border-stone-300 text-center space-y-2">
          <Truck className="w-8 h-8 text-stone-400 mx-auto" />
          <h3 className="text-base font-bold text-[#143D28]">
            Chưa có lệnh thu gom nào trong danh mục này
          </h3>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            Các phiên đấu giá đã có thương lái đặt giá và chờ vận chuyển từ vườn sẽ tự động hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((item) => {
            const currentScenario = scenarios[item.sessionId] || "STANDARD_ACCEPT";
            const paid90 = paid90Flags[item.sessionId] ?? true;
            const busy = submittingSessionId === item.sessionId;

            return (
              <article
                key={item.sessionId}
                className="bg-white rounded-2xl border border-[#DCE3D7] p-5 grid grid-cols-1 lg:grid-cols-12 gap-6"
              >
                {/* Left: Pickup Order & Farm Details */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-mono font-bold text-stone-400">
                        MÃ PHIÊN #{item.sessionId.slice(0, 8).toUpperCase()}
                      </span>
                      <h2 className="text-lg font-bold text-[#143D28]">
                        {item.cropName}
                      </h2>
                    </div>

                    {item.settledAtUtc ? (
                      <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Đã hoàn tất bàn giao
                      </span>
                    ) : item.isFarmerConfirmedHandover ? (
                      <span className="px-3 py-1 rounded-full bg-sky-100 text-sky-900 text-xs font-bold inline-flex items-center gap-1">
                        <QrCode className="w-3.5 h-3.5" />
                        Nhà vườn đã cấp mã QR
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Chờ nhà vườn xác nhận
                      </span>
                    )}
                  </div>

                  {/* Cargo & Cold Chain Spec */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                      <span className="text-stone-500 block">Trọng lượng lô</span>
                      <strong className="text-sm font-bold text-[#143D28] inline-flex items-center gap-1 mt-0.5">
                        <Scale className="w-3.5 h-3.5 text-[#1F6A43]" />
                        {formatNumber(item.estimatedWeightKg)} kg
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200">
                      <span className="text-sky-800 block">Chuẩn nhiệt độ xe lạnh</span>
                      <strong className="text-sm font-bold text-sky-900 inline-flex items-center gap-1 mt-0.5">
                        <ThermometerSnowflake className="w-3.5 h-3.5" />
                        {item.requiredColdTempCelsius}°C
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                      <span className="text-emerald-900 block">Giá trị chốt phiên</span>
                      <strong className="text-sm font-bold text-[#1F6A43] block mt-0.5">
                        {formatVnd(item.currentHighestBid)}
                      </strong>
                    </div>
                  </div>

                  {/* Pickup Coordinates & Contacts */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl border border-stone-200 space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
                        Điểm thu gom tại nhà vườn
                      </span>
                      <div className="font-bold text-stone-900">
                        {item.farmerName}
                      </div>
                      <div className="text-stone-600 inline-flex items-center gap-1">
                        <Phone className="w-3 h-3 text-stone-400" />
                        {item.farmerPhone}
                      </div>
                      <div className="text-stone-600 flex items-start gap-1 pt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-[#1F6A43] shrink-0 mt-0.5" />
                        <span>
                          {item.origin} • Tọa độ:{" "}
                          <span className="font-mono">{item.harvestLocationGeo}</span>
                        </span>
                      </div>
                      {item.harvestLocationGeo && (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            item.harvestLocationGeo
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F6A43] hover:underline pt-1"
                        >
                          <span>Mở tọa độ điểm thu gom trên Google Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="p-3.5 rounded-xl border border-stone-200 space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
                        Bên nhận hàng (Thương lái trúng phiên)
                      </span>
                      <div className="font-bold text-stone-900">
                        {item.buyerName}
                      </div>
                      <div className="text-stone-600 inline-flex items-center gap-1">
                        <Phone className="w-3 h-3 text-stone-400" />
                        {item.buyerPhone}
                      </div>
                      <div className="text-[11px] text-stone-500 pt-1">
                        {item.confirmedAtUtc
                          ? `Nhà vườn xác nhận lúc: ${formatDateTime(item.confirmedAtUtc)}`
                          : "Nhà vườn chưa bấm xác nhận sẵn sàng bàn giao."}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right: 2-Party QR Verification Step 2 */}
                <div className="lg:col-span-5 lg:border-l border-stone-200 lg:pl-6 flex flex-col justify-center">
                  {item.settledAtUtc ? (
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                      <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        <span>Biên bản bàn giao đã hoàn tất</span>
                      </div>
                      <p className="text-emerald-900/90">
                        <strong>Kết quả:</strong>{" "}
                        {scenarioLabel(item.settlementScenario)}
                      </p>
                      <p className="text-[11px] text-emerald-800">
                        Thời điểm quyết toán: {formatDateTime(item.settledAtUtc)}
                      </p>
                    </div>
                  ) : !item.isFarmerConfirmedHandover ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                      <div className="font-bold text-amber-950 flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-amber-700" />
                        <span>Chờ xác nhận phía nhà vườn (Bước 1)</span>
                      </div>
                      <p className="text-amber-900/90 leading-relaxed">
                        Theo cơ chế bàn giao 2 phía, nhà vườn cần bấm xác nhận sẵn sàng và xuất mã QR trên Kênh Nhà vườn trước khi tài xế nhập mã đối chiếu tại đây.
                      </p>
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => handleSettleQr(e, item.sessionId)}
                      className="p-4 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] space-y-3 text-xs"
                    >
                      <div className="font-bold text-[#143D28] flex items-center gap-1.5">
                        <QrCode className="w-4 h-4 text-[#1F6A43]" />
                        <span>Đối chiếu mã QR bàn giao tại vườn (Bước 2)</span>
                      </div>

                      <div>
                        <label className="font-semibold text-stone-700 block mb-1">
                          Nhập mã QR do nhà vườn cung cấp
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Ví dụ: AGRO-1A2B3C4D"
                          value={qrInputs[item.sessionId] || ""}
                          onChange={(e) =>
                            setQrInputs((prev) => ({
                              ...prev,
                              [item.sessionId]: e.target.value.toUpperCase(),
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white font-mono font-bold tracking-wider uppercase focus:outline-none focus:border-[#1F6A43]"
                        />
                      </div>

                      <div>
                        <label className="font-semibold text-stone-700 block mb-1">
                          Kết quả kiểm đếm thực tế tại vườn
                        </label>
                        <select
                          value={currentScenario}
                          onChange={(e) =>
                            setScenarios((prev) => ({
                              ...prev,
                              [item.sessionId]: e.target
                                .value as SettlementScenario,
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white font-semibold"
                        >
                          <option value="STANDARD_ACCEPT">
                            Đạt chuẩn chất lượng — Giải ngân cho nhà vườn
                          </option>
                          <option value="BUYER_DEFAULT">
                            Thương lái từ chối vô lý — Bồi thường cọc cho nhà vườn
                          </option>
                          <option value="FARMER_BREACH">
                            Hàng sai lệch chất lượng — Hoàn cọc cho thương lái
                          </option>
                        </select>
                      </div>

                      {currentScenario === "STANDARD_ACCEPT" && (
                        <label className="flex items-start gap-2 text-[11px] text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={paid90}
                            onChange={(e) =>
                              setPaid90Flags((prev) => ({
                                ...prev,
                                [item.sessionId]: e.target.checked,
                              }))
                            }
                            className="mt-0.5 accent-[#1F6A43]"
                          />
                          <span>
                            Xác nhận thương lái đã thanh toán đủ 90% giá trị còn lại tại điểm bàn giao.
                          </span>
                        </label>
                      )}

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full py-2.5 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        {busy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        <span>Xác nhận QR &amp; Quyết toán phiên</span>
                      </button>
                    </form>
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
