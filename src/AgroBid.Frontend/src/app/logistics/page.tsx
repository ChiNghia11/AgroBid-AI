"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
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
  AlertTriangle,
  ExternalLink,
  Route,
  Sparkles,
  Play,
  Trash2,
  PackageCheck,
  Navigation,
  Thermometer,
  X,
} from "lucide-react";
import {
  agrobidApi,
  ColdChainClusterSuggestion,
  ColdChainSuggestionPlan,
  ColdChainTripItem,
  LogisticsDispatchItem,
} from "@/lib/api";
import { formatDateTime, formatNumber, formatVnd } from "@/lib/format";
import { SectionHeader } from "@/components/SectionHeader";

const ColdChainRouteMap = dynamic(
  () => import("@/components/ColdChainRouteMap"),
  {
    ssr: false,
    loading: () => (
      <div className="h-72 sm:h-80 rounded-2xl border border-[#C5D2BC] bg-stone-100 flex items-center justify-center text-sm font-semibold text-stone-500">
        <Loader2 className="w-4 h-4 animate-spin mr-2" />
        Đang tải bản đồ lộ trình OpenStreetMap...
      </div>
    ),
  }
);

type SettlementScenario = "STANDARD_ACCEPT" | "BUYER_DEFAULT" | "FARMER_BREACH";
type ActiveTab = "orders" | "trips";
type OrderFilter = "ALL" | "UNASSIGNED" | "READY" | "WAITING" | "SETTLED";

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

function tripStatusMeta(status: string | null | undefined) {
  switch (status) {
    case "InTransit":
      return {
        label: "Đang vận chuyển",
        badgeClass: "bg-sky-100 text-sky-900 border-sky-200",
      };
    case "Completed":
      return {
        label: "Đã hoàn tất",
        badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-200",
      };
    default:
      return {
        label: "Chờ xuất phát",
        badgeClass: "bg-amber-100 text-amber-900 border-amber-200",
      };
  }
}

function formatDuration(minutes: number | null) {
  if (minutes === null || !Number.isFinite(minutes)) return null;
  const rounded = Math.max(1, Math.round(minutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return h > 0 ? `~${h} giờ ${m} phút` : `~${m} phút`;
}

export default function LogisticsDispatchPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("orders");
  const [items, setItems] = useState<LogisticsDispatchItem[]>([]);
  const [trips, setTrips] = useState<ColdChainTripItem[]>([]);
  const [filter, setFilter] = useState<OrderFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // State đối soát QR 2 phía (giữ nguyên khi chuyển tab nhờ CSS hidden/block)
  const [qrInputs, setQrInputs] = useState<Record<string, string>>({});
  const [scenarios, setScenarios] = useState<Record<string, SettlementScenario>>({});
  const [paid90Flags, setPaid90Flags] = useState<Record<string, boolean>>({});
  const [submittingSessionId, setSubmittingSessionId] = useState<string | null>(
    null
  );

  // State ghép đơn & gợi ý tuyến xe lạnh
  const [selectedLotIds, setSelectedLotIds] = useState<string[]>([]);
  const [vehiclePlate, setVehiclePlate] = useState("65C-12345");
  const [maxWeightKg, setMaxWeightKg] = useState("5000");
  const [initialTemp, setInitialTemp] = useState("");
  const [suggestionPlan, setSuggestionPlan] =
    useState<ColdChainSuggestionPlan | null>(null);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [creatingTrip, setCreatingTrip] = useState(false);

  // State thao tác chuyến xe lạnh (Tab 2)
  const [tripBusyId, setTripBusyId] = useState<string | null>(null);
  const [tempInputs, setTempInputs] = useState<Record<string, string>>({});
  const [tempNotes, setTempNotes] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dispatchData, tripData] = await Promise.all([
        agrobidApi.getLogisticsDispatch(),
        agrobidApi.getColdChainTrips(),
      ]);
      setItems(dispatchData);
      setTrips(tripData);
      const eligibleSet = new Set(
        dispatchData
          .filter(
            (i) =>
              i.sessionStatus === "Completed" && !i.settledAtUtc && !i.dispatchId
          )
          .map((i) => i.lotId)
      );
      setSelectedLotIds((prev) => prev.filter((id) => eligibleSet.has(id)));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải danh sách lệnh thu gom và chuyến xe lạnh."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const unassignedEligible = useMemo(
    () =>
      items.filter(
        (i) =>
          i.sessionStatus === "Completed" && !i.settledAtUtc && !i.dispatchId
      ),
    [items]
  );

  const readyCount = items.filter(
    (i) => i.isFarmerConfirmedHandover && !i.settledAtUtc
  ).length;
  const waitingCount = items.filter(
    (i) => !i.isFarmerConfirmedHandover && !i.settledAtUtc
  ).length;
  const settledCount = items.filter((i) => Boolean(i.settledAtUtc)).length;
  const alertTripCount = trips.filter((t) => t.tempAlert).length;
  const activeTripCount = trips.filter(
    (t) => t.dispatchStatus !== "Completed"
  ).length;

  const filtered = useMemo(() => {
    return items.filter((i) => {
      if (filter === "UNASSIGNED")
        return i.sessionStatus === "Completed" && !i.settledAtUtc && !i.dispatchId;
      if (filter === "READY") return i.isFarmerConfirmedHandover && !i.settledAtUtc;
      if (filter === "WAITING") return !i.isFarmerConfirmedHandover && !i.settledAtUtc;
      if (filter === "SETTLED") return Boolean(i.settledAtUtc);
      return true;
    });
  }, [items, filter]);

  const parsedCapacity = Number(maxWeightKg);
  const effectiveCapacity =
    Number.isFinite(parsedCapacity) && parsedCapacity >= 100
      ? parsedCapacity
      : 5000;

  const selectionSummary = useMemo(() => {
    const selected = items.filter((i) => selectedLotIds.includes(i.lotId));
    if (selected.length === 0) return null;
    const totalWeight = selected.reduce((sum, i) => sum + i.estimatedWeightKg, 0);
    const temps = selected.map((i) => i.requiredColdTempCelsius);
    const minTemp = Math.min(...temps);
    const maxTemp = Math.max(...temps);
    const spread = Math.round((maxTemp - minTemp) * 100) / 100;
    const targetTemp = Math.round(((minTemp + maxTemp) / 2) * 100) / 100;
    return {
      count: selected.length,
      totalWeight,
      minTemp,
      maxTemp,
      spread,
      targetTemp,
      overTemp: spread > 2.0,
      overWeight: totalWeight > effectiveCapacity,
    };
  }, [items, selectedLotIds, effectiveCapacity]);

  function toggleLotSelection(lotId: string) {
    setSelectedLotIds((prev) =>
      prev.includes(lotId) ? prev.filter((id) => id !== lotId) : [...prev, lotId]
    );
  }

  async function handleFetchSuggestions() {
    if (!Number.isFinite(parsedCapacity) || parsedCapacity < 100 || parsedCapacity > 50000) {
      setFeedback({
        type: "error",
        text: "Tải trọng xe lạnh phải nằm trong khoảng 100 – 50.000 kg.",
      });
      return;
    }

    setLoadingSuggestions(true);
    setFeedback(null);
    try {
      const plan = await agrobidApi.getColdChainSuggestions(parsedCapacity);
      setSuggestionPlan(plan);
      if (plan.suggestions.length === 0 && plan.oversizedLots.length === 0) {
        setFeedback({
          type: "error",
          text: "Hiện không có đơn Đã chốt phiên (Completed) nào chưa ghép chuyến để gợi ý.",
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể tính gợi ý ghép tuyến xe lạnh.",
      });
    } finally {
      setLoadingSuggestions(false);
    }
  }

  function applyClusterSelection(cluster: ColdChainClusterSuggestion) {
    setSelectedLotIds(cluster.stops.map((s) => s.lotId));
    setFeedback({
      type: "success",
      text: `Đã chọn Cụm #${cluster.clusterIndex} (${cluster.lotCount} lô • ${cluster.minRequiredTempCelsius}–${cluster.maxRequiredTempCelsius}°C • ${formatNumber(cluster.totalWeightKg)} kg). Bấm "Tạo chuyến xe lạnh" để lập tuyến đường bộ.`,
    });
  }

  async function handleCreateTrip(lotIdsOverride?: string[]) {
    const lotIds = lotIdsOverride ?? selectedLotIds;
    if (lotIds.length === 0) {
      setFeedback({
        type: "error",
        text: "Vui lòng chọn ít nhất 1 lô hàng chưa ghép chuyến.",
      });
      return;
    }

    const plate = vehiclePlate.trim().toUpperCase();
    if (plate.length < 4) {
      setFeedback({
        type: "error",
        text: "Vui lòng nhập biển số xe lạnh hợp lệ (ví dụ: 65C-12345).",
      });
      return;
    }

    let initialTempValue: number | null = null;
    if (initialTemp.trim() !== "") {
      const parsedT = Number(initialTemp.replace(",", "."));
      if (!Number.isFinite(parsedT) || parsedT < -30 || parsedT > 50) {
        setFeedback({
          type: "error",
          text: "Nhiệt độ thùng ban đầu phải nằm trong khoảng -30°C đến 50°C.",
        });
        return;
      }
      initialTempValue = parsedT;
    }

    setCreatingTrip(true);
    setFeedback(null);
    try {
      const created = await agrobidApi.createColdChainTrip({
        lotIds,
        vehiclePlateNumber: plate,
        maxWeightKg: effectiveCapacity,
        initialTempCelsius: initialTempValue,
      });
      const sourceLabel =
        created.routeSource === "OSRM"
          ? `đường bộ OSRM (${created.totalDistanceKm} km)`
          : `dự phòng Haversine + 2-Opt (${created.totalDistanceKm} km chim bay)`;
      setFeedback({
        type: "success",
        text: `Đã lập chuyến xe lạnh ${created.vehiclePlateNumber} gồm ${created.totalLotCount} lô (${formatNumber(created.totalWeightKg)} kg) theo tuyến ${sourceLabel}.`,
      });
      setSelectedLotIds([]);
      setInitialTemp("");
      setSuggestionPlan(null);
      await loadAll();
      setActiveTab("trips");
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể tạo chuyến xe lạnh ghép tuyến.",
      });
    } finally {
      setCreatingTrip(false);
    }
  }

  async function handleStartTransit(trip: ColdChainTripItem) {
    setTripBusyId(trip.id);
    setFeedback(null);
    try {
      await agrobidApi.updateColdChainTripStatus(trip.id, "InTransit");
      setFeedback({
        type: "success",
        text: `Chuyến xe ${trip.vehiclePlateNumber} đã chuyển sang trạng thái Đang vận chuyển (InTransit).`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể cập nhật trạng thái chuyến xe.",
      });
    } finally {
      setTripBusyId(null);
    }
  }

  async function handleCancelTrip(trip: ColdChainTripItem) {
    const confirmed = window.confirm(
      `Bạn chắc chắn muốn hủy chuyến xe ${trip.vehiclePlateNumber}?\n${trip.totalLotCount} lô hàng trong chuyến sẽ được trả về danh sách chờ ghép tuyến.`
    );
    if (!confirmed) return;

    setTripBusyId(trip.id);
    setFeedback(null);
    try {
      const res = await agrobidApi.deleteColdChainTrip(trip.id);
      setFeedback({ type: "success", text: res.message });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Không thể hủy chuyến xe lạnh.",
      });
    } finally {
      setTripBusyId(null);
    }
  }

  async function handleRecordTemperature(
    e: React.FormEvent,
    trip: ColdChainTripItem
  ) {
    e.preventDefault();
    const raw = (tempInputs[trip.id] || "").trim().replace(",", ".");
    const value = Number(raw);
    if (!raw || !Number.isFinite(value) || value < -30 || value > 50) {
      setFeedback({
        type: "error",
        text: "Vui lòng nhập nhiệt độ thùng lạnh hợp lệ (-30°C đến 50°C).",
      });
      return;
    }

    setTripBusyId(trip.id);
    setFeedback(null);
    try {
      const res = await agrobidApi.recordColdChainTemperature(trip.id, {
        temperatureCelsius: value,
        note: (tempNotes[trip.id] || "").trim() || undefined,
      });
      setTempInputs((prev) => ({ ...prev, [trip.id]: "" }));
      setTempNotes((prev) => ({ ...prev, [trip.id]: "" }));
      setFeedback({
        type: res.evaluation.isAlert ? "error" : "success",
        text: res.evaluation.isAlert
          ? res.evaluation.warningMessage ||
            `Đã ghi nhận ${value}°C — phát hiện cảnh báo lệch nhiệt chuỗi lạnh!`
          : `Đã ghi nhận nhiệt độ thùng ${trip.vehiclePlateNumber}: ${res.evaluation.recordedTempCelsius}°C (trong ngưỡng an toàn).`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể lưu nhiệt độ thùng lạnh.",
      });
    } finally {
      setTripBusyId(null);
    }
  }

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
      let normalizedMessage =
        res.scenarioApplied === "STANDARD_ACCEPT"
          ? `Đối soát QR 2 phía hợp lệ! Đã giải ngân ${formatVnd(res.finalPrice)} cho Nhà vườn.`
          : res.summaryMessage.replace(/(\d),(\d{3})/g, "$1.$2").replace(/₫/g, "đ");

      if (res.dispatchStatus === "Completed") {
        normalizedMessage +=
          " Toàn bộ lô trong chuyến xe lạnh đã hoàn tất — chuyến tự động chuyển sang Hoàn tất.";
      } else if (res.dispatchStatus === "InTransit") {
        normalizedMessage +=
          " Chuyến xe lạnh chứa lô này đã tự động khóa hủy và chuyển sang Đang vận chuyển.";
      }

      setFeedback({ type: "success", text: normalizedMessage });
      setQrInputs((prev) => ({ ...prev, [sessionId]: "" }));
      setSuggestionPlan(null);
      await loadAll();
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

  function jumpToOrderQr(sessionId: string) {
    setFilter("ALL");
    setActiveTab("orders");
    window.setTimeout(() => {
      const el = document.getElementById(`order-card-${sessionId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 60);
  }

  return (
    <div className="space-y-6 pb-14">
      <SectionHeader
        eyebrow="Điều phối chuỗi lạnh"
        title="Thu gom ghép tuyến & Bàn giao QR 2 phía"
        count={items.length}
        subtitle="Gom cụm các đơn đã chốt phiên cùng dải nhiệt độ bảo quản (≤ 2°C), tối ưu thứ tự ghé vườn và đối chiếu mã QR hai chiều tại vườn."
        size="lg"
        action={
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="px-4 min-h-[42px] rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-sm font-bold inline-flex items-center gap-2 cursor-pointer btn-tactile"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới điều phối</span>
          </button>
        }
      />

      {/* Bộ chuyển 2 Tab chính (giữ mount bằng CSS hidden/block để không mất ô nhập QR đang gõ) */}
      <div
        role="tablist"
        aria-label="Phân hệ điều phối xe lạnh"
        className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-white border border-[#DCE3D7] shadow-2xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "orders"}
          onClick={() => setActiveTab("orders")}
          className={`flex-1 min-w-[200px] px-4 min-h-[44px] rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 transition cursor-pointer ${
            activeTab === "orders"
              ? "bg-[#1F6A43] text-white shadow-xs"
              : "text-stone-700 hover:bg-emerald-50"
          }`}
        >
          <PackageCheck className="w-4 h-4 shrink-0" />
          <span>Đơn hàng &amp; Chờ ghép</span>
          <span
            className={`px-2 py-0.5 rounded-full text-xs tabular-nums ${
              activeTab === "orders"
                ? "bg-white/20 text-white"
                : "bg-stone-100 text-stone-700"
            }`}
          >
            {items.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "trips"}
          onClick={() => setActiveTab("trips")}
          className={`flex-1 min-w-[200px] px-4 min-h-[44px] rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 transition cursor-pointer ${
            activeTab === "trips"
              ? "bg-[#1F6A43] text-white shadow-xs"
              : "text-stone-700 hover:bg-emerald-50"
          }`}
        >
          <Route className="w-4 h-4 shrink-0" />
          <span>Chuyến xe lạnh đã ghép</span>
          <span
            className={`px-2 py-0.5 rounded-full text-xs tabular-nums ${
              activeTab === "trips"
                ? "bg-white/20 text-white"
                : "bg-stone-100 text-stone-700"
            }`}
          >
            {trips.length}
          </span>
          {alertTripCount > 0 && (
            <span
              className="px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-600 text-white inline-flex items-center gap-1"
              title={`${alertTripCount} chuyến đang có cảnh báo lệch nhiệt độ`}
            >
              <AlertTriangle className="w-3 h-3" />
              {alertTripCount}
            </span>
          )}
        </button>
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
          <span className="flex-1">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-stone-500 hover:text-stone-800 cursor-pointer"
            aria-label="Đóng thông báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">
          {error}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: ĐƠN HÀNG & CHỜ GHÉP (GIỮ NGUYÊN QR 2 PHÍA)                 */}
      {/* ================================================================= */}
      <section
        role="tabpanel"
        aria-hidden={activeTab !== "orders"}
        className={activeTab === "orders" ? "space-y-6 block" : "hidden"}
      >
        {/* Bộ đếm trạng thái thực từ SQL Server */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-[#F2F7F4] border border-[#C5D2BC]">
            <span className="text-xs font-bold uppercase tracking-wider text-[#143D28] block">
              Chờ ghép chuyến xe lạnh
            </span>
            <strong className="text-3xl font-black text-[#1F6A43] tabular-nums block mt-1">
              {unassignedEligible.length}
            </strong>
          </div>
          <div className="p-5 rounded-2xl bg-white border border-[#DCE3D7]">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-500 block">
              Sẵn sàng bàn giao QR tại vườn
            </span>
            <strong className="text-3xl font-black text-sky-800 tabular-nums block mt-1">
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

        {/* Bảng công cụ ghép đơn & gợi ý tuyến */}
        <div className="bg-white rounded-2xl border border-[#C5D2BC] shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#143D28] flex items-center gap-2">
                <Route className="w-5 h-5 text-[#1F6A43]" />
                <span>Lập chuyến xe lạnh ghép tuyến (OPS-04)</span>
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 mt-0.5">
                Neo xuất phát tại <strong>Cần Thơ (10.0452, 105.7469)</strong>. Chỉ ghép các đơn{" "}
                <span className="font-semibold">Completed</span> chưa gán chuyến có độ chênh nhiệt độ{" "}
                <strong>≤ 2,0°C</strong> và trong tải trọng xe.
              </p>
            </div>
            <button
              type="button"
              onClick={handleFetchSuggestions}
              disabled={loadingSuggestions || unassignedEligible.length === 0}
              className="px-4 min-h-[42px] rounded-xl bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-[#C5D2BC] text-[#143D28] text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer btn-tactile"
            >
              {loadingSuggestions ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 text-[#1F6A43]" />
              )}
              <span>Gợi ý ghép tuyến</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div>
              <label className="text-xs font-bold text-stone-600 block mb-1">
                Biển số xe lạnh *
              </label>
              <input
                type="text"
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                placeholder="Ví dụ: 65C-12345"
                maxLength={20}
                className="w-full px-3.5 min-h-[42px] rounded-xl border border-[#C5D2BC] bg-[#FAFCF9] font-mono font-bold uppercase focus:outline-none focus:border-[#1F6A43]"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-stone-600 block mb-1">
                Tải trọng tối đa xe (kg)
              </label>
              <input
                type="number"
                min={100}
                max={50000}
                step={100}
                value={maxWeightKg}
                onChange={(e) => setMaxWeightKg(e.target.value)}
                className="w-full px-3.5 min-h-[42px] rounded-xl border border-[#C5D2BC] bg-[#FAFCF9] font-bold tabular-nums focus:outline-none focus:border-[#1F6A43]"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-stone-600 block mb-1">
                Nhiệt độ thùng ban đầu (°C, tùy chọn)
              </label>
              <input
                type="number"
                min={-30}
                max={50}
                step={0.5}
                value={initialTemp}
                onChange={(e) => setInitialTemp(e.target.value)}
                placeholder="Mặc định = nhiệt mục tiêu"
                className="w-full px-3.5 min-h-[42px] rounded-xl border border-[#C5D2BC] bg-[#FAFCF9] font-semibold tabular-nums focus:outline-none focus:border-[#1F6A43]"
              />
            </div>
          </div>

          {/* Kết quả gợi ý cụm Haversine + 2-Opt */}
          {suggestionPlan && (
            <div className="p-4 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs sm:text-sm font-extrabold text-[#143D28]">
                  Gợi ý gom cụm nhanh (Haversine + 2-Opt • Tải tối đa{" "}
                  {formatNumber(suggestionPlan.maxWeightKg)} kg • Chênh nhiệt ≤{" "}
                  {suggestionPlan.maxTemperatureSpreadCelsius}°C)
                </div>
                <button
                  type="button"
                  onClick={() => setSuggestionPlan(null)}
                  className="text-xs font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
                >
                  Ẩn gợi ý
                </button>
              </div>

              {suggestionPlan.suggestions.length === 0 ? (
                <p className="text-xs text-stone-600">
                  Không có cụm nào phù hợp trong giới hạn tải trọng hiện tại.
                </p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {suggestionPlan.suggestions.map((cluster) => (
                    <div
                      key={cluster.clusterIndex}
                      className="p-4 rounded-xl bg-white border border-[#DCE3D7] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-[#143D28]">
                          Cụm #{cluster.clusterIndex} ({cluster.lotCount} lô)
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            cluster.isConsolidated
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-stone-100 text-stone-700"
                          }`}
                        >
                          {cluster.isConsolidated ? "Ghép tuyến tối ưu" : "Chạy đơn lẻ"}
                        </span>
                      </div>
                      <div className="text-xs text-stone-700 flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                        <span>
                          <strong>Nhiệt:</strong> {cluster.minRequiredTempCelsius}–
                          {cluster.maxRequiredTempCelsius}°C (Δ {cluster.tempSpreadCelsius}°C)
                        </span>
                        <span>
                          <strong>Tải:</strong> {formatNumber(cluster.totalWeightKg)} kg
                        </span>
                        <span>
                          <strong>Ước tính:</strong> ~{cluster.estimatedHaversineKm} km (chim bay)
                        </span>
                      </div>
                      <ol className="text-xs text-stone-700 space-y-1 pl-4 list-decimal">
                        {cluster.stops.map((s) => (
                          <li key={s.lotId}>
                            <span className="font-bold text-[#143D28]">{s.cropName}</span>{" "}
                            — {s.origin} ({s.requiredColdTempCelsius}°C,{" "}
                            {formatNumber(s.estimatedWeightKg)} kg)
                          </li>
                        ))}
                      </ol>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => applyClusterSelection(cluster)}
                          className="px-3 min-h-[36px] rounded-lg bg-white border border-[#1F6A43] text-[#1F6A43] hover:bg-emerald-50 text-xs font-bold cursor-pointer"
                        >
                          Chọn các lô này
                        </button>
                        <button
                          type="button"
                          disabled={creatingTrip}
                          onClick={() =>
                            handleCreateTrip(cluster.stops.map((s) => s.lotId))
                          }
                          className="px-3 min-h-[36px] rounded-lg bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                        >
                          Lập chuyến ngay
                        </button>
                        <a
                          href={cluster.googleMapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 min-h-[36px] rounded-lg text-xs font-bold text-sky-800 hover:underline inline-flex items-center gap-1"
                        >
                          Google Maps
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {suggestionPlan.oversizedLots.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  <strong>
                    {suggestionPlan.oversizedLots.length} lô vượt quá tải trọng{" "}
                    {formatNumber(suggestionPlan.maxWeightKg)} kg:
                  </strong>{" "}
                  {suggestionPlan.oversizedLots
                    .map((l) => `${l.cropName} (${formatNumber(l.estimatedWeightKg)} kg)`)
                    .join(", ")}
                  . Hãy tăng tải trọng xe để ghép các lô này.
                </div>
              )}
            </div>
          )}

          {/* Thanh tóm tắt các lô đang chọn */}
          {selectionSummary && (
            <div
              className={`p-4 rounded-xl border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${
                selectionSummary.overTemp || selectionSummary.overWeight
                  ? "bg-rose-50 border-rose-300"
                  : "bg-emerald-50/80 border-emerald-300"
              }`}
            >
              <div className="space-y-1 text-sm">
                <div className="font-extrabold text-[#143D28] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  <span>Đã chọn {selectionSummary.count} lô</span>
                  <span>
                    • {formatNumber(selectionSummary.totalWeight)} /{" "}
                    {formatNumber(effectiveCapacity)} kg
                  </span>
                  <span>
                    • {selectionSummary.minTemp}°C – {selectionSummary.maxTemp}°C (Δ{" "}
                    {selectionSummary.spread}°C)
                  </span>
                  <span>• Mục tiêu: {selectionSummary.targetTemp}°C</span>
                </div>
                {selectionSummary.overTemp && (
                  <p className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Cảnh báo OPS-04: Chênh lệch nhiệt độ là {selectionSummary.spread}°C (vượt ngưỡng 2,0°C). Máy chủ sẽ từ chối ghép chuyến này.
                  </p>
                )}
                {selectionSummary.overWeight && (
                  <p className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Cảnh báo OPS-04: Tổng trọng lượng vượt tải trọng xe ({formatNumber(effectiveCapacity)} kg).
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedLotIds([])}
                  disabled={creatingTrip}
                  className="px-3.5 min-h-[42px] rounded-xl bg-white border border-stone-300 text-stone-700 text-xs sm:text-sm font-bold hover:bg-stone-50 cursor-pointer"
                >
                  Bỏ chọn
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateTrip()}
                  disabled={creatingTrip}
                  className="px-4 min-h-[42px] rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-xs cursor-pointer btn-tactile"
                >
                  {creatingTrip ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Truck className="w-4 h-4" />
                  )}
                  <span>Tạo chuyến xe lạnh</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bộ lọc trạng thái */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: "ALL", label: `Tất cả (${items.length})` },
            { id: "UNASSIGNED", label: `Chưa ghép chuyến (${unassignedEligible.length})` },
            { id: "READY", label: `Sẵn sàng thu gom (${readyCount})` },
            { id: "WAITING", label: `Chờ nhà vườn (${waitingCount})` },
            { id: "SETTLED", label: `Đã bàn giao (${settledCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as OrderFilter)}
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
              const canSelect =
                item.sessionStatus === "Completed" &&
                !item.settledAtUtc &&
                !item.dispatchId;
              const isSelected = selectedLotIds.includes(item.lotId);
              const assignedMeta = item.dispatchId
                ? tripStatusMeta(item.dispatchStatus)
                : null;

              return (
                <article
                  id={`order-card-${item.sessionId}`}
                  key={item.sessionId}
                  className={`bg-white rounded-2xl border shadow-xs overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition ${
                    isSelected
                      ? "border-[#1F6A43] ring-2 ring-[#1F6A43]/20"
                      : "border-[#DCE3D7]"
                  }`}
                >
                  {/* CỤM TRÁI (7/12): HỒ SƠ CHUYẾN HÀNG & LIÊN HỆ TẠI VƯỜN */}
                  <div className="lg:col-span-7 p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-3">
                        {canSelect && (
                          <label className="mt-1 inline-flex items-center cursor-pointer" title="Chọn lô này để ghép chuyến xe lạnh">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleLotSelection(item.lotId)}
                              className="w-5 h-5 rounded accent-[#1F6A43] cursor-pointer"
                              aria-label={`Chọn lô ${item.cropName} để ghép chuyến`}
                            />
                          </label>
                        )}
                        <div>
                          <span className="text-xs font-mono font-bold text-stone-500">
                            MÃ PHIÊN #{item.sessionId.slice(0, 8).toUpperCase()}
                          </span>
                          <h2 className="text-xl font-extrabold text-[#143D28] mt-0.5">
                            {item.cropName}
                          </h2>
                          {item.dispatchId && assignedMeta && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2.5 py-0.5 rounded-full border text-xs font-bold inline-flex items-center gap-1 ${assignedMeta.badgeClass}`}
                              >
                                <Truck className="w-3.5 h-3.5" />
                                {item.vehiclePlateNumber || "Xe lạnh"} • {assignedMeta.label}
                              </span>
                              {item.isAssignedToMe && (
                                <button
                                  type="button"
                                  onClick={() => setActiveTab("trips")}
                                  className="text-xs font-bold text-[#1F6A43] hover:underline cursor-pointer"
                                >
                                  Xem bản đồ chuyến →
                                </button>
                              )}
                            </div>
                          )}
                        </div>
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
                        <strong className="text-base font-black text-[#143D28] inline-flex items-center gap-1.5 mt-0.5 tabular-nums whitespace-nowrap">
                          <Scale className="w-4 h-4 text-[#1F6A43]" />
                          {formatNumber(item.estimatedWeightKg)} kg
                        </strong>
                      </div>
                      <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200">
                        <span className="text-xs text-sky-800 block">Chuẩn nhiệt độ xe lạnh</span>
                        <strong className="text-base font-black text-sky-900 inline-flex items-center gap-1.5 mt-0.5 tabular-nums whitespace-nowrap">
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

                  {/* CỤM PHẢI (5/12): KHU VỰC ĐỐI SOÁT BÀN GIAO QR 2 PHÍA */}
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
                    ) : item.isAssignedToOther ? (
                      <div className="p-5 rounded-2xl bg-stone-100 border border-stone-300 space-y-2 text-sm text-stone-700">
                        <div className="font-extrabold text-stone-900 flex items-center gap-2">
                          <Truck className="w-5 h-5 text-stone-600" />
                          <span>Đã thuộc chuyến của đơn vị khác</span>
                        </div>
                        <p>
                          Lô hàng này đã được gán vào xe{" "}
                          <strong>{item.vehiclePlateNumber || "đối tác"}</strong>. Chỉ đơn vị phụ trách chuyến mới được đối soát QR.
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
      </section>

      {/* ================================================================= */}
      {/* TAB 2: CHUYẾN XE LẠNH ĐÃ GHÉP (BẢN ĐỒ LEAFLET + NHIỆT ĐỘ THỦ CÔNG) */}
      {/* ================================================================= */}
      <section
        role="tabpanel"
        aria-hidden={activeTab !== "trips"}
        className={activeTab === "trips" ? "space-y-6 block" : "hidden"}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-white border border-[#DCE3D7]">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-500 block">
              Chuyến đang hoạt động / chờ chạy
            </span>
            <strong className="text-3xl font-black text-[#1F6A43] tabular-nums block mt-1">
              {activeTripCount}
            </strong>
          </div>
          <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-900 block">
              Chuyến đã hoàn tất bàn giao
            </span>
            <strong className="text-3xl font-black text-emerald-700 tabular-nums block mt-1">
              {trips.length - activeTripCount}
            </strong>
          </div>
          <div
            className={`p-5 rounded-2xl border ${
              alertTripCount > 0
                ? "bg-rose-50 border-rose-300"
                : "bg-[#F6F8F4] border-[#DCE3D7]"
            }`}
          >
            <span
              className={`text-xs font-bold uppercase tracking-wider block ${
                alertTripCount > 0 ? "text-rose-900" : "text-stone-500"
              }`}
            >
              Chuyến có cảnh báo lệch nhiệt
            </span>
            <strong
              className={`text-3xl font-black tabular-nums block mt-1 ${
                alertTripCount > 0 ? "text-rose-700" : "text-[#143D28]"
              }`}
            >
              {alertTripCount}
            </strong>
          </div>
        </div>

        {loading ? (
          <div className="h-96 rounded-2xl bg-white border border-[#DCE3D7] animate-pulse" />
        ) : trips.length === 0 ? (
          <div className="p-12 rounded-2xl bg-white border border-dashed border-stone-300 text-center space-y-3">
            <Route className="w-9 h-9 text-stone-400 mx-auto" />
            <h3 className="text-lg font-bold text-[#143D28]">
              Chưa có chuyến xe lạnh nào được lập
            </h3>
            <p className="text-sm text-stone-600 max-w-md mx-auto">
              Quay lại tab <strong>Đơn hàng &amp; Chờ ghép</strong> để chọn các đơn đã chốt phiên hoặc bấm <strong>Gợi ý ghép tuyến</strong>.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab("orders")}
              className="px-4 min-h-[42px] rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-sm font-bold cursor-pointer btn-tactile"
            >
              Chọn đơn để lập chuyến
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {trips.map((trip) => {
              const status = tripStatusMeta(trip.dispatchStatus);
              const durationText = formatDuration(trip.estimatedDurationMinutes);
              const busy = tripBusyId === trip.id;
              const isCompleted = trip.dispatchStatus === "Completed";

              return (
                <article
                  key={trip.id}
                  className="bg-white rounded-2xl border border-[#C5D2BC] shadow-xs overflow-hidden p-5 sm:p-6 space-y-5"
                >
                  {/* Header chuyến */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-black text-[#143D28] font-mono">
                          {trip.vehiclePlateNumber}
                        </h2>
                        <span
                          className={`px-3 py-0.5 rounded-full border text-xs font-extrabold ${status.badgeClass}`}
                        >
                          {status.label}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            trip.routeSource === "OSRM"
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-sky-100 text-sky-900"
                          }`}
                        >
                          {trip.routeSource === "OSRM"
                            ? "Đường bộ OSRM"
                            : "Dự phòng Haversine"}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500">
                        Mã chuyến <span className="font-mono">#{trip.id.slice(0, 8).toUpperCase()}</span> •
                        Lập lúc {formatDateTime(trip.createdAtUtc)} • Xuất phát:{" "}
                        <strong>{trip.depot.name}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={trip.googleMapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3.5 min-h-[40px] rounded-xl bg-white border border-[#C5D2BC] hover:bg-emerald-50 text-[#143D28] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                      >
                        <Navigation className="w-4 h-4 text-[#1F6A43]" />
                        <span>Mở Google Maps</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {trip.canStartTransit && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStartTransit(trip)}
                          className="px-3.5 min-h-[40px] rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {busy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Play className="w-4 h-4" />
                          )}
                          <span>Bắt đầu xuất phát</span>
                        </button>
                      )}
                      {trip.canCancel && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCancelTrip(trip)}
                          className="px-3.5 min-h-[40px] rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Hủy chuyến</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {trip.tempAlert && trip.tempAlertMessage && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold flex items-start gap-2">
                      <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
                      <span>{trip.tempAlertMessage}</span>
                    </div>
                  )}

                  {trip.routeSource !== "OSRM" && trip.fallbackReason && (
                    <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-medium">
                      {trip.fallbackReason}
                    </div>
                  )}

                  {/* 4 chỉ số chuyến */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                    <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                      <span className="text-xs text-stone-500 block">Tiến độ bàn giao QR</span>
                      <strong className="text-base font-black text-[#143D28] tabular-nums block mt-0.5">
                        {trip.settledLotCount} / {trip.totalLotCount} lô
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                      <span className="text-xs text-stone-500 block">Tải trọng sử dụng</span>
                      <strong className="text-base font-black text-[#143D28] tabular-nums block mt-0.5 whitespace-nowrap">
                        {formatNumber(trip.totalWeightKg)} / {formatNumber(trip.maxCapacityKg)} kg
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                      <span className="text-xs text-stone-500 block">Quãng đường tuyến</span>
                      <strong className="text-base font-black text-[#143D28] tabular-nums block mt-0.5">
                        {trip.totalDistanceKm} km
                      </strong>
                      <span className="text-[11px] text-stone-500">
                        {durationText
                          ? `${durationText} (chim bay ${trip.haversineDistanceKm} km)`
                          : "Ước tính đường chim bay"}
                      </span>
                    </div>
                    <div
                      className={`p-3.5 rounded-xl border ${
                        trip.tempAlert
                          ? "bg-rose-50 border-rose-300"
                          : "bg-sky-50/70 border-sky-200"
                      }`}
                    >
                      <span className="text-xs text-stone-600 block">Nhiệt độ thực đo / mục tiêu</span>
                      <strong
                        className={`text-base font-black tabular-nums block mt-0.5 whitespace-nowrap ${
                          trip.tempAlert ? "text-rose-800" : "text-sky-900"
                        }`}
                      >
                        {trip.currentMeasuredTemp}°C / {trip.targetTempCelsius}°C
                      </strong>
                      <span className="text-[11px] text-stone-600 tabular-nums">
                        Chuẩn lô: {trip.minRequiredTempCelsius}–{trip.maxRequiredTempCelsius}°C
                      </span>
                    </div>
                  </div>

                  {/* Bản đồ Leaflet trực tiếp */}
                  <ColdChainRouteMap
                    optimizedRouteGeoJson={trip.optimizedRouteGeoJson}
                    routeSource={trip.routeSource}
                    isVisible={activeTab === "trips"}
                  />

                  {/* Thứ tự điểm ghé vườn & Form ghi nhận nhiệt độ thủ công */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7 space-y-3">
                      <h3 className="text-sm font-extrabold text-[#143D28] uppercase tracking-wider">
                        Thứ tự ghé vườn tối ưu (2-Opt)
                      </h3>

                      <div className="space-y-2.5">
                        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex items-center gap-3 text-xs sm:text-sm">
                          <span className="w-7 h-7 rounded-full bg-[#143D28] text-white font-extrabold text-[11px] flex items-center justify-center shrink-0">
                            CT
                          </span>
                          <div>
                            <div className="font-bold text-[#143D28]">{trip.depot.name}</div>
                            <div className="text-xs text-stone-500 font-mono">
                              Điểm xuất phát • {trip.depot.lat.toFixed(4)}, {trip.depot.lng.toFixed(4)}
                            </div>
                          </div>
                        </div>

                        {trip.stops.map((stop) => (
                          <div
                            key={stop.lotId}
                            className="p-3.5 rounded-xl bg-white border border-[#DCE3D7] flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
                          >
                            <div className="flex items-start gap-3">
                              <span
                                className={`w-7 h-7 rounded-full font-extrabold text-xs flex items-center justify-center shrink-0 text-white ${
                                  stop.isSettled ? "bg-emerald-600" : "bg-[#1F6A43]"
                                }`}
                              >
                                {stop.stopOrder}
                              </span>
                              <div className="space-y-0.5">
                                <div className="font-extrabold text-[#143D28]">
                                  {stop.cropName}{" "}
                                  <span className="font-semibold text-stone-500">
                                    ({formatNumber(stop.estimatedWeightKg)} kg • {stop.requiredColdTempCelsius}°C)
                                  </span>
                                </div>
                                <div className="text-xs text-stone-600">
                                  {stop.origin} — {stop.farmerName} ({stop.farmerPhone})
                                </div>
                                <div className="text-[11px] text-stone-500 tabular-nums">
                                  Chặng chim bay: ~{stop.legDistanceKm} km
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {stop.isSettled ? (
                                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Đã chốt QR
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => jumpToOrderQr(stop.sessionId)}
                                  className="px-3 min-h-[34px] rounded-lg bg-[#F2F7F4] hover:bg-emerald-100 border border-[#C5D2BC] text-[#143D28] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <QrCode className="w-3.5 h-3.5 text-[#1F6A43]" />
                                  {stop.isFarmerConfirmedHandover
                                    ? "Đối soát QR"
                                    : "Chờ QR vườn"}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-5 p-4 sm:p-5 rounded-2xl bg-[#F2F7F4] border border-[#C5D2BC] space-y-4">
                      <div>
                        <h3 className="text-sm font-extrabold text-[#143D28] flex items-center gap-1.5">
                          <Thermometer className="w-4 h-4 text-[#1F6A43]" />
                          <span>Ghi nhận nhiệt độ thùng lạnh</span>
                        </h3>
                        <p className="text-[11px] text-stone-600 mt-0.5">
                          Ghi nhận <strong>thủ công từ tài xế</strong> (chưa gắn cảm biến IoT). Hệ thống tự cảnh báo nếu lệch &gt; 2,0°C so với mục tiêu hoặc bất kỳ lô nào trong chuyến.
                        </p>
                      </div>

                      <form
                        onSubmit={(e) => handleRecordTemperature(e, trip)}
                        className="space-y-3 text-sm"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="text-xs font-bold text-[#143D28] block mb-1">
                              Nhiệt độ đo được (°C)
                            </label>
                            <input
                              type="number"
                              step={0.1}
                              min={-30}
                              max={50}
                              required
                              disabled={isCompleted || busy}
                              placeholder={`VD: ${trip.targetTempCelsius}`}
                              value={tempInputs[trip.id] || ""}
                              onChange={(e) =>
                                setTempInputs((prev) => ({
                                  ...prev,
                                  [trip.id]: e.target.value,
                                }))
                              }
                              className="w-full px-3 min-h-[40px] rounded-xl border border-[#C5D2BC] bg-white font-bold tabular-nums focus:outline-none focus:border-[#1F6A43] disabled:opacity-60"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-[#143D28] block mb-1">
                              Ghi chú điểm đo
                            </label>
                            <input
                              type="text"
                              maxLength={250}
                              disabled={isCompleted || busy}
                              placeholder="VD: Ghé Trà Ôn"
                              value={tempNotes[trip.id] || ""}
                              onChange={(e) =>
                                setTempNotes((prev) => ({
                                  ...prev,
                                  [trip.id]: e.target.value,
                                }))
                              }
                              className="w-full px-3 min-h-[40px] rounded-xl border border-[#C5D2BC] bg-white text-xs sm:text-sm focus:outline-none focus:border-[#1F6A43] disabled:opacity-60"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={isCompleted || busy}
                          className="w-full min-h-[40px] rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {busy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ThermometerSnowflake className="w-4 h-4" />
                          )}
                          <span>
                            {isCompleted
                              ? "Chuyến đã hoàn tất"
                              : "Lưu nhật ký nhiệt độ"}
                          </span>
                        </button>
                      </form>

                      <div className="space-y-1.5 pt-1 border-t border-[#C5D2BC]">
                        <span className="text-xs font-bold text-stone-600 block">
                          Lịch sử đo gần đây ({trip.tempLogs.length})
                        </span>
                        {trip.tempLogs.length === 0 ? (
                          <p className="text-xs text-stone-500">
                            Chưa có lượt ghi nhận nhiệt độ nào.
                          </p>
                        ) : (
                          <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1 text-xs">
                            {trip.tempLogs.slice(0, 8).map((log, idx) => (
                              <li
                                key={`${log.recordedAtUtc}-${idx}`}
                                className={`p-2 rounded-lg border flex items-start justify-between gap-2 ${
                                  log.isAlert
                                    ? "bg-rose-50 border-rose-200 text-rose-900"
                                    : "bg-white border-[#DCE3D7] text-stone-700"
                                }`}
                              >
                                <div>
                                  <span className="font-extrabold tabular-nums">
                                    {log.tempCelsius}°C
                                  </span>
                                  {log.note && (
                                    <span className="ml-1.5 text-stone-600">
                                      — {log.note}
                                    </span>
                                  )}
                                  <div className="text-[11px] text-stone-500">
                                    {formatDateTime(log.recordedAtUtc)}
                                  </div>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                                    log.isAlert
                                      ? "bg-rose-600 text-white"
                                      : "bg-emerald-100 text-emerald-900"
                                  }`}
                                >
                                  {log.isAlert ? "Cảnh báo" : "An toàn"}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
