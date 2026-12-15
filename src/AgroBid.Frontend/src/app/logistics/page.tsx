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
import { SectionHeader } from "@/components/SectionHeader";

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
      <SectionHeader
        eyebrow="Điều phối chuỗi lạnh"
        title="Danh sách thu gom & Xác nhận bàn giao QR"
        count={items.length}
        subtitle="Tiếp nhận đơn đã chốt phiên, kiểm tra chuẩn nhiệt độ xe lạnh và đối chiếu mã QR hai chiều tại vườn để quyết toán."
        size="lg"
        action={
          <button
            type="button"
            onClick={loadDispatch}
            disabled={loading}
            className="px-4 min-h-[42px] rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-sm font-bold inline-flex items-center gap-2 cursor-pointer btn-tactile"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới lệnh điều phối</span>
          </button>
        }
      />

      {/* Bộ đếm trạng thái thực từ SQL Server */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-white border border-[#DCE3D7]">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-500 block">
            Sẵn sàng bàn giao QR tại vườn
          </span>
          <strong className="text-3xl font-black text-[#1F6A43] tabular-nums block mt-1">
            {readyCount}
          </strong>
        </div>
        <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-900 block">
            Chờ nhà vườn xác nhận sẵn sàng
          </span>
          <strong className="text-3xl font-black text-amber-700 tabular-nums block mt-1">
            {waitingCount}
          </strong>
        </div>
        <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-900 block">
            Đã đối chiếu QR &amp; hoàn tất
          </span>
          <strong className="text-3xl font-black text-emerald-700 tabular-nums block mt-1">
            {settledCount}
          </strong>
        </div>
      </div>

      {/* Bộ lọc trạng thái */}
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
              ? "bg-emerald-50 border-emerald-300 text-emerald-950"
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

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4 animate-pulse">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-64 bg-white rounded-2xl border border-[#DCE3D7]"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-dashed border-stone-300 text-center space-y-2.5">
          <Truck className="w-9 h-9 text-stone-400 mx-auto" />
          <h3 className="text-lg font-bold text-[#143D28]">
            Chưa có lệnh thu gom nào trong danh mục này
          </h3>
          <p className="text-sm text-stone-600 max-w-md mx-auto">
            Các phiên đấu giá đã có thương lái trúng phiên và chờ thu gom tại vườn sẽ tự động hiển thị tại đây.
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
                className="bg-white rounded-2xl border border-[#DCE3D7] shadow-xs overflow-hidden grid grid-cols-1 lg:grid-cols-12"
              >
                {/* CỤM TRÁI (7/12): HỒ SƠ CHUYẾN HÀNG & LIÊN HỆ TẠI VƯỜN */}
                <div className="lg:col-span-7 p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-bold text-stone-500">
                        MÃ PHIÊN #{item.sessionId.slice(0, 8).toUpperCase()}
                      </span>
                      <h2 className="text-xl font-extrabold text-[#143D28] mt-0.5">
                        {item.cropName}
                      </h2>
                    </div>

                    {item.settledAtUtc ? (
                      <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Đã hoàn tất bàn giao
                      </span>
                    ) : item.isFarmerConfirmedHandover ? (
                      <span className="px-3 py-1 rounded-full bg-sky-100 text-sky-900 text-xs font-bold inline-flex items-center gap-1.5">
                        <QrCode className="w-4 h-4" />
                        Nhà vườn đã cấp mã QR
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5">
                        <Clock className="w-4 h-4" />
                        Chờ nhà vườn xác nhận
                      </span>
                    )}
                  </div>

                  {/* 3 thông số vận hành cốt lõi */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                    <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                      <span className="text-xs text-stone-500 block">Trọng lượng lô</span>
                      <strong className="text-base font-black text-[#143D28] inline-flex items-center gap-1.5 mt-0.5 tabular-nums">
                        <Scale className="w-4 h-4 text-[#1F6A43]" />
                        {formatNumber(item.estimatedWeightKg)} kg
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200">
                      <span className="text-xs text-sky-800 block">Chuẩn nhiệt độ xe lạnh</span>
                      <strong className="text-base font-black text-sky-900 inline-flex items-center gap-1.5 mt-0.5 tabular-nums">
                        <ThermometerSnowflake className="w-4 h-4" />
                        {item.requiredColdTempCelsius}°C
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                      <span className="text-xs text-emerald-900 block">Giá trị chốt phiên</span>
                      <strong className="text-base font-black text-[#1F6A43] block mt-0.5 tabular-nums whitespace-nowrap">
                        {formatVnd(item.currentHighestBid)}
                      </strong>
                    </div>
                  </div>

                  {/* Tọa độ điểm thu gom & Liên hệ hai phía */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div className="p-4 rounded-xl border border-stone-200 space-y-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-500 block">
                        Điểm thu gom (Nhà vườn)
                      </span>
                      <div className="font-bold text-[#143D28]">{item.farmerName}</div>
                      <div className="text-stone-700 inline-flex items-center gap-1.5 font-mono text-xs sm:text-sm">
                        <Phone className="w-3.5 h-3.5 text-[#1F6A43]" />
                        {item.farmerPhone}
                      </div>
                      <div className="text-stone-600 flex items-start gap-1.5 text-xs sm:text-sm pt-0.5">
                        <MapPin className="w-4 h-4 text-[#1F6A43] shrink-0 mt-0.5" />
                        <span>
                          {item.origin} •{" "}
                          <span className="font-mono text-xs">{item.harvestLocationGeo}</span>
                        </span>
                      </div>
                      {item.harvestLocationGeo && (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            item.harvestLocationGeo
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#1F6A43] hover:underline pt-1"
                        >
                          <span>Mở chỉ đường Google Maps</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    <div className="p-4 rounded-xl border border-stone-200 space-y-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-500 block">
                        Bên nhận hàng (Thương lái)
                      </span>
                      <div className="font-bold text-[#143D28]">{item.buyerName}</div>
                      <div className="text-stone-700 inline-flex items-center gap-1.5 font-mono text-xs sm:text-sm">
                        <Phone className="w-3.5 h-3.5 text-[#1F6A43]" />
                        {item.buyerPhone}
                      </div>
                      <div className="text-xs text-stone-500 pt-1">
                        {item.confirmedAtUtc
                          ? `Nhà vườn xác nhận lúc: ${formatDateTime(item.confirmedAtUtc)}`
                          : "Nhà vườn chưa bấm xác nhận sẵn sàng bàn giao."}
                      </div>
                    </div>
                  </div>
                </div>

                {/* CỤM PHẢI (5/12): KHU VỰC ĐỐI SOÁT BÀN GIAO QR 2 PHÍA (NỀN XANH NHẠT TÁCH BIỆT) */}
                <div className="lg:col-span-5 bg-[#F2F7F4] border-t lg:border-t-0 lg:border-l border-[#C5D2BC] p-5 sm:p-6 flex flex-col justify-center">
                  {item.settledAtUtc ? (
                    <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-2.5 text-sm">
                      <div className="font-extrabold text-emerald-950 flex items-center gap-2">
                        <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                        <span>Biên bản bàn giao đã hoàn tất</span>
                      </div>
                      <p className="text-emerald-900">
                        <strong>Kết quả:</strong> {scenarioLabel(item.settlementScenario)}
                      </p>
                      <p className="text-xs text-emerald-800">
                        Thời điểm quyết toán: {formatDateTime(item.settledAtUtc)}
                      </p>
                    </div>
                  ) : !item.isFarmerConfirmedHandover ? (
                    <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2.5 text-sm">
                      <div className="font-extrabold text-amber-950 flex items-center gap-2">
                        <Clock className="w-5 h-5 text-amber-700" />
                        <span>Chờ xác nhận phía nhà vườn (Bước 1)</span>
                      </div>
                      <p className="text-amber-900/90 leading-relaxed">
                        Theo cơ chế bàn giao 2 phía, nhà vườn cần bấm xác nhận sẵn sàng và xuất mã QR trên Kênh Nhà vườn trước khi tài xế nhập mã đối chiếu tại đây.
                      </p>
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => handleSettleQr(e, item.sessionId)}
                      className="space-y-4 text-sm"
                    >
                      <div className="font-extrabold text-[#143D28] flex items-center gap-2 text-base">
                        <QrCode className="w-5 h-5 text-[#1F6A43]" />
                        <span>Đối chiếu mã QR bàn giao tại vườn</span>
                      </div>

                      <div>
                        <label className="font-bold text-[#143D28] block mb-1.5">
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
                          className="w-full px-4 min-h-[46px] rounded-xl border-2 border-[#C5D2BC] bg-white font-mono text-base font-black tracking-widest uppercase focus:outline-none focus:border-[#1F6A43]"
                        />
                      </div>

                      <div>
                        <label className="font-bold text-[#143D28] block mb-1.5">
                          Kết quả kiểm đếm thực tế tại vườn
                        </label>
                        <select
                          value={currentScenario}
                          onChange={(e) =>
                            setScenarios((prev) => ({
                              ...prev,
                              [item.sessionId]: e.target.value as SettlementScenario,
                            }))
                          }
                          className="w-full px-3.5 min-h-[44px] rounded-xl border border-[#C5D2BC] bg-white font-semibold text-sm"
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
                        <label className="flex items-start gap-2.5 text-xs sm:text-sm text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={paid90}
                            onChange={(e) =>
                              setPaid90Flags((prev) => ({
                                ...prev,
                                [item.sessionId]: e.target.checked,
                              }))
                            }
                            className="mt-1 w-4 h-4 accent-[#1F6A43]"
                          />
                          <span>
                            Xác nhận thương lái đã thanh toán đủ 90% giá trị còn lại tại điểm bàn giao.
                          </span>
                        </label>
                      )}

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[46px] rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer btn-tactile"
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
