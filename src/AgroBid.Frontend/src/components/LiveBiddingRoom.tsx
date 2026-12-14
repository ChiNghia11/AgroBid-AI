"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import * as signalR from "@microsoft/signalr";
import {
  Wifi,
  WifiOff,
  Flame,
  Gavel,
  Clock,
  Crown,
  ShieldCheck,
  ThermometerSnowflake,
  Scale,
  MapPin,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
  ShieldAlert,
  RefreshCw,
  Eye,
  LogIn,
} from "lucide-react";
import { agrobidApi, BidHistoryItem, SessionDetail } from "@/lib/api";
import {
  API_BASE,
  formatCountdown,
  formatDateTime,
  formatNumber,
  formatVnd,
  gradeLabel,
  parseUtcMs,
  resolveImageUrl,
  shortGuid,
} from "@/lib/format";
import { getRoleHomePath, getRoleLabel, useAuth } from "@/lib/auth-context";
import {
  EmergencyClosedInfo,
  EmergencyClosedModal,
} from "./EmergencyClosedModal";

interface LiveBiddingRoomProps {
  sessionId: string;
}

/**
 * Phòng Đấu Giá Thời Gian Thực (/auction/[sessionId])
 * - Kết nối SignalR tới /hubs/bidding (truyền ?access_token=... nếu đã đăng nhập, ẩn danh nếu là Khách xem)
 * - Tự động thích ứng theo vai trò:
 *   + Khách vãng lai: Chế độ Theo dõi (Spectator Mode - xem giá real-time, không đặt giá)
 *   + Thương lái (Buyer): Đầy đủ chức năng đặt giá & khóa cọc 10%
 *   + Nhà vườn (Farmer): Chế độ Chủ lô giám sát (khóa nút đặt giá)
 *   + Quản trị viên (Admin): Chế độ Giám sát + Đóng phiên khẩn cấp
 */
export function LiveBiddingRoom({ sessionId }: LiveBiddingRoomProps) {
  const { user, token, hydrated, wallet, refreshWallet } = useAuth();

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [hubStatus, setHubStatus] = useState<
    "connecting" | "connected" | "reconnecting" | "disconnected"
  >("connecting");
  const [priceFlashing, setPriceFlashing] = useState(false);
  const [softCloseBanner, setSoftCloseBanner] = useState<string | null>(null);
  const [sessionEndedNotice, setSessionEndedNotice] = useState<{
    outcome: "WINNER_AWAITING_HANDOVER" | "EXPIRED_NO_BID" | "SETTLED";
    message: string;
  } | null>(null);
  const [emergencyClosed, setEmergencyClosed] =
    useState<EmergencyClosedInfo | null>(null);

  const [bidMode, setBidMode] = useState<"total" | "perKg">("total");
  const [bidAmountInput, setBidAmountInput] = useState<number>(0);
  const [placingBid, setPlacingBid] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [showBbox, setShowBbox] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);

  const [adminCancelReason, setAdminCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const hubRef = useRef<signalR.HubConnection | null>(null);
  const minStepRef = useRef<number>(200000);
  const refreshWalletRef = useRef(refreshWallet);
  refreshWalletRef.current = refreshWallet;

  const fetchSession = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await agrobidApi.getSessionDetail(sessionId);
        const syncedOffset = data.serverTimeUtc
          ? parseUtcMs(data.serverTimeUtc) - Date.now()
          : 0;
        if (data.serverTimeUtc) {
          setServerOffsetMs(syncedOffset);
        }
        setSession(data);
        setLoadError(null);

        const step = Math.max(data.minStepPrice, 200000);
        minStepRef.current = step;
        const nextMinBid = data.currentHighestBid + step;
        setBidAmountInput((prev) => (prev < nextMinBid ? nextMinBid : prev));

        if (data.status === "Completed") {
          setSessionEndedNotice({
            outcome: "WINNER_AWAITING_HANDOVER",
            message:
              "Phiên đấu giá đã kết thúc và xác định người trúng phiên. Đang chuyển sang bước xác nhận bàn giao QR tại vườn.",
          });
        } else if (data.status === "Settled") {
          setSessionEndedNotice({
            outcome: "SETTLED",
            message:
              "Phiên đấu giá đã hoàn tất bàn giao QR hai phía và giải ngân.",
          });
        } else if (data.status === "Cancelled") {
          const isNaturalExpiredNoBid =
            !data.leaderBuyerId &&
            parseUtcMs(data.endTimeUtc) <= Date.now() + syncedOffset;
          if (isNaturalExpiredNoBid) {
            setSessionEndedNotice({
              outcome: "EXPIRED_NO_BID",
              message:
                "Phiên đấu giá đã hết thời gian và kết thúc không có lượt đặt giá nào.",
            });
          } else {
            setEmergencyClosed((prev) =>
              prev || {
                sessionId: data.sessionId,
                reason: "Phiên đấu giá này đã bị quản trị viên đóng khẩn cấp.",
                adminName: "Quản trị viên sàn",
              }
            );
          }
        }
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : "Không thể tải thông tin phiên đấu giá."
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [sessionId]
  );

  useEffect(() => {
    fetchSession(false);
  }, [fetchSession]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Kết nối SignalR (chỉ bắt đầu sau khi Auth hydrated để không ngắt ngang trong lúc negotiate)
  useEffect(() => {
    if (!hydrated) return;
    let isUnmounted = false;

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(`${API_BASE}/hubs/bidding`, {
        accessTokenFactory: () => token || "",
      })
      .withAutomaticReconnect([0, 1500, 3000, 5000, 10000])
      .configureLogging(signalR.LogLevel.None)
      .build();

    hubRef.current = connection;

    connection.on("BidPlacedEvent", (raw: Record<string, unknown>) => {
      if (isUnmounted) return;
      const evtSessionId = String(raw.sessionId ?? raw.SessionId ?? "");
      if (evtSessionId.toLowerCase() !== sessionId.toLowerCase()) return;

      const newHighestBid = Number(
        raw.newHighestBid ?? raw.NewHighestBid ?? raw.currentHighestBid ?? 0
      );
      const leaderBuyerId = String(
        raw.leaderBuyerId ?? raw.LeaderBuyerId ?? ""
      );
      const endTimeUtc = String(raw.endTimeUtc ?? raw.EndTimeUtc ?? "");
      const triggeredSoftClose = Boolean(
        raw.triggeredSoftClose ?? raw.TriggeredSoftClose ?? false
      );

      setSession((prev) => {
        if (!prev) return prev;
        const cleanHex = leaderBuyerId.replace(/-/g, "").toUpperCase();
        const alias = `TL-***${cleanHex.slice(-4) || "0000"}`;
        const isSelf =
          Boolean(user?.id) &&
          user!.id.toLowerCase() === leaderBuyerId.toLowerCase();
        const optimisticRecord: BidHistoryItem = {
          id: `live-${Date.now()}`,
          sessionId: prev.sessionId,
          buyerId: leaderBuyerId,
          buyerName: isSelf ? `Bạn (${alias})` : alias,
          bidAmount: newHighestBid,
          lockedDepositAmount: Math.ceil(newHighestBid * 0.1),
          triggeredSoftClose,
          placedAtUtc: new Date().toISOString(),
        };
        return {
          ...prev,
          currentHighestBid: newHighestBid,
          leaderBuyerId,
          leaderBuyerName: optimisticRecord.buyerName,
          endTimeUtc: endTimeUtc || prev.endTimeUtc,
          softCloseExtensionCount: triggeredSoftClose
            ? prev.softCloseExtensionCount + 1
            : prev.softCloseExtensionCount,
          status: triggeredSoftClose ? "SoftCloseExtended" : prev.status,
          bidCount: prev.bidCount + 1,
          bidHistory: [optimisticRecord, ...prev.bidHistory].slice(0, 30),
        };
      });

      setBidAmountInput((prevVal) =>
        Math.max(prevVal, newHighestBid + minStepRef.current)
      );

      setPriceFlashing(true);
      setTimeout(() => setPriceFlashing(false), 850);

      if (triggeredSoftClose) {
        setSoftCloseBanner(
          "Phiên đấu giá vừa được tự động gia hạn thêm 30 giây do có lượt đặt giá ở giai đoạn cuối."
        );
        setTimeout(() => setSoftCloseBanner(null), 6000);
      }

      refreshWalletRef.current();
    });

    connection.on(
      "SessionEmergencyClosedEvent",
      (raw: Record<string, unknown>) => {
        if (isUnmounted) return;
        const evtSessionId = String(raw.sessionId ?? raw.SessionId ?? "");
        if (evtSessionId.toLowerCase() !== sessionId.toLowerCase()) return;

        const reason = String(
          raw.reason ??
            raw.Reason ??
            "Phiên đấu giá đã bị quản trị viên đóng khẩn cấp."
        );
        const adminName = String(
          raw.adminName ?? raw.AdminName ?? "Quản trị viên sàn"
        );
        const closedAtUtc = String(
          raw.closedAtUtc ?? raw.ClosedAtUtc ?? new Date().toISOString()
        );

        setSession((prev) => (prev ? { ...prev, status: "Cancelled" } : prev));
        setEmergencyClosed({
          sessionId: evtSessionId,
          reason,
          adminName,
          closedAtUtc,
        });
        refreshWalletRef.current();
      }
    );

    connection.on("SessionEndedEvent", (raw: Record<string, unknown>) => {
      if (isUnmounted) return;
      const evtSessionId = String(raw.sessionId ?? raw.SessionId ?? "");
      if (evtSessionId.toLowerCase() !== sessionId.toLowerCase()) return;

      const status = String(raw.status ?? raw.Status ?? "Completed");
      const rawOutcome = String(
        raw.outcome ?? raw.Outcome ?? "WINNER_AWAITING_HANDOVER"
      );
      const outcome: "WINNER_AWAITING_HANDOVER" | "EXPIRED_NO_BID" =
        rawOutcome === "EXPIRED_NO_BID"
          ? "EXPIRED_NO_BID"
          : "WINNER_AWAITING_HANDOVER";
      const message = String(
        raw.message ??
          raw.Message ??
          (outcome === "WINNER_AWAITING_HANDOVER"
            ? "Phiên đấu giá đã kết thúc và xác định người trúng phiên."
            : "Phiên đấu giá đã hết thời gian và không có lượt đặt giá nào.")
      );

      setSession((prev) => (prev ? { ...prev, status } : prev));
      setSessionEndedNotice({ outcome, message });
      refreshWalletRef.current();
    });

    connection.onreconnecting(() => {
      if (!isUnmounted) setHubStatus("reconnecting");
    });

    connection.onreconnected(async () => {
      if (isUnmounted) return;
      setHubStatus("connected");
      try {
        await connection.invoke("JoinAuctionRoom", sessionId);
        await fetchSession(true);
      } catch {
        // Ignore transient errors
      }
    });

    connection.onclose(() => {
      if (!isUnmounted) setHubStatus("disconnected");
    });

    const startPromise = (async () => {
      try {
        setHubStatus("connecting");
        await connection.start();
        if (isUnmounted) {
          await connection.stop().catch(() => {});
          return;
        }
        await connection.invoke("JoinAuctionRoom", sessionId);
        setHubStatus("connected");
      } catch {
        if (!isUnmounted) setHubStatus("disconnected");
      }
    })();

    return () => {
      isUnmounted = true;
      startPromise.finally(() => {
        if (connection.state !== signalR.HubConnectionState.Disconnected) {
          connection.stop().catch(() => {});
        }
      });
    };
  }, [sessionId, token, hydrated, fetchSession]);

  const remainingSeconds = useMemo(() => {
    if (!session) return 0;
    return Math.max(
      0,
      Math.floor((parseUtcMs(session.endTimeUtc) - (nowMs + serverOffsetMs)) / 1000)
    );
  }, [session, nowMs, serverOffsetMs]);

  const isLocked =
    Boolean(emergencyClosed) ||
    session?.status === "Cancelled" ||
    session?.status === "Settled" ||
    session?.status === "Completed";

  const weightKg = session?.estimatedWeightKg || 1000;
  const minStep = Math.max(session?.minStepPrice || 200000, 200000);
  const minimumNextBid = (session?.currentHighestBid || 0) + minStep;
  const currentUnitPrice = Math.round(
    (session?.currentHighestBid || 0) / Math.max(1, weightKg)
  );
  const inputTotalBid =
    bidMode === "total" ? bidAmountInput : Math.round(bidAmountInput * weightKg);
  const requiredDeposit10 = Math.ceil(inputTotalBid * 0.1);

  const isCurrentUserLeader =
    Boolean(user?.id) &&
    Boolean(session?.leaderBuyerId) &&
    user!.id.toLowerCase() === session!.leaderBuyerId!.toLowerCase();

  async function handlePlaceBid(e: React.FormEvent) {
    e.preventDefault();
    if (isLocked || !session || user?.role !== "Buyer") return;

    setFeedback(null);

    if (inputTotalBid < minimumNextBid) {
      setFeedback({
        type: "error",
        text: `Giá đặt tối thiểu phải từ ${formatVnd(minimumNextBid)} (bước giá tối thiểu ${formatVnd(minStep)}).`,
      });
      return;
    }

    setPlacingBid(true);
    try {
      const res = await agrobidApi.placeBid(session.sessionId, {
        bidAmount: inputTotalBid,
      });

      setFeedback({
        type: "success",
        text: `${res.message} (Tạm khóa cọc 10%: ${formatVnd(res.lockedDeposit)})`,
      });

      setSession((prev) =>
        prev
          ? {
              ...prev,
              currentHighestBid: res.newHighestBid,
              leaderBuyerId: res.leaderBuyerId,
              leaderBuyerName: `Bạn (TL-***${res.leaderBuyerId.replace(/-/g, "").slice(-4).toUpperCase()})`,
              endTimeUtc: res.endTimeUtc,
              status: res.triggeredSoftClose ? "SoftCloseExtended" : prev.status,
            }
          : prev
      );
      setBidAmountInput(res.newHighestBid + minStep);
      await Promise.all([refreshWallet(), fetchSession(true)]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Đặt giá không thành công.",
      });
    } finally {
      setPlacingBid(false);
    }
  }

  async function handleAdminForceCancel() {
    if (!session || isLocked || user?.role !== "Admin") return;
    setCancelling(true);
    try {
      const reason =
        adminCancelReason.trim() ||
        "Quản trị viên tạm ngưng khẩn cấp phiên đấu giá để xác minh chất lượng lô hàng.";
      await agrobidApi.forceCancelSession(session.sessionId, reason);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể đóng phiên khẩn cấp.",
      });
    } finally {
      setCancelling(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-stone-500">
        <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
        <p className="text-xs font-semibold">Đang tải phòng đấu giá...</p>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-4 shadow-xs">
        <AlertCircle className="w-9 h-9 text-rose-600 mx-auto" />
        <h2 className="text-lg font-bold text-stone-900">
          Không tìm thấy phiên đấu giá
        </h2>
        <p className="text-xs text-stone-600">
          {loadError || `Mã phiên ${sessionId} không tồn tại trên hệ thống.`}
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1F6A43] text-white text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay về Chợ nông sản
        </Link>
      </div>
    );
  }

  const images =
    session.uploadedImages && session.uploadedImages.length > 0
      ? session.uploadedImages
      : [resolveImageUrl(null, session.cropName)];
  const hasBbox =
    Boolean(session.boundingBoxImageUrl) &&
    (session.boundingBoxImageUrl!.startsWith("http") ||
      session.boundingBoxImageUrl!.startsWith("data:") ||
      session.boundingBoxImageUrl!.startsWith("/outputs/"));
  const displayedImage =
    showBbox && hasBbox
      ? resolveImageUrl(session.boundingBoxImageUrl, session.cropName)
      : images[activeImgIdx] || images[0];
  const gInfo = gradeLabel(session.aiGrade);

  // BID-04: Hiển thị mã ẩn danh thương lái đồng nhất từ tầng Backend (chỉ Admin mới nhận tên thật từ API)
  const maskBidderDisplay = (name: string, id: string | null) => {
    if (name && name.trim()) return name;
    const cleanHex = (id || "0000").replace(/-/g, "").toUpperCase();
    return `TL-***${cleanHex.slice(-4)}`;
  };

  return (
    <div className="space-y-6">
      {emergencyClosed && <EmergencyClosedModal info={emergencyClosed} />}

      {/* Breadcrumb & Trạng thái kết nối thời gian thực */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <Link
            href={user?.role === "Admin" ? "/admin/sessions" : "/"}
            className="inline-flex items-center gap-1 font-semibold text-[#1F6A43] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {user?.role === "Admin" ? "Quản lý phiên đấu giá" : "Chợ đấu giá"}
          </Link>
          <span className="text-stone-400">/</span>
          <span className="font-mono font-semibold text-stone-600">
            Phiên #{session.sessionId.slice(0, 8).toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
              hubStatus === "connected"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : hubStatus === "connecting" || hubStatus === "reconnecting"
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-rose-50 text-rose-800 border-rose-200"
            }`}
          >
            {hubStatus === "connected" ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-500 live-pulse" />
                <Wifi className="w-3.5 h-3.5" />
                Trực tuyến
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5" />
                {hubStatus === "reconnecting"
                  ? "Đang kết nối lại..."
                  : hubStatus === "connecting"
                    ? "Đang kết nối..."
                    : "Mất kết nối"}
              </>
            )}
          </span>
          <button
            type="button"
            onClick={() => fetchSession(true)}
            className="p-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 cursor-pointer"
            title="Cập nhật dữ liệu"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {softCloseBanner && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold flex items-center gap-2">
          <Flame className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{softCloseBanner}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* CỘT TRÁI (7/12): Hình ảnh + Hồ sơ chất lượng + Lịch sử trả giá */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden shadow-xs">
            <div className="relative h-80 md:h-96 bg-stone-900">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displayedImage}
                alt={session.cropName}
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = resolveImageUrl(
                    null,
                    session.cropName
                  );
                }}
              />
              <div className="absolute top-3.5 left-3.5 flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-md bg-red-600 text-white text-xs font-bold">
                  {session.status === "SoftCloseExtended"
                    ? "Đang gia hạn (+30s)"
                    : session.status === "Cancelled"
                      ? "Đã đóng khẩn cấp"
                      : session.status === "Settled"
                        ? "Đã tất toán"
                        : "Đang diễn ra"}
                </span>
                <span
                  className={`px-3 py-1 rounded-md text-xs font-bold border ${gInfo.badgeClass}`}
                >
                  {gInfo.text}
                </span>
              </div>

              {hasBbox && (
                <div className="absolute bottom-3.5 right-3.5 flex items-center gap-1 bg-black/75 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setShowBbox(false)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      !showBbox ? "bg-white text-[#143D28]" : "text-stone-200"
                    }`}
                  >
                    Ảnh lô hàng
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBbox(true)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      showBbox ? "bg-[#1F6A43] text-white" : "text-stone-200"
                    }`}
                  >
                    Ảnh khung kiểm định
                  </button>
                </div>
              )}
            </div>

            {images.length > 1 && (
              <div className="p-3 bg-stone-50 border-t border-stone-100 flex items-center gap-2 overflow-x-auto">
                {images.map((img, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setShowBbox(false);
                      setActiveImgIdx(i);
                    }}
                    className={`w-14 h-12 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                      !showBbox && activeImgIdx === i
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
          </div>

          <div className="bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-4">
            <div>
              <h1 className="text-2xl font-black text-[#143D28]">
                {session.cropName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600 mt-1.5">
                <span className="inline-flex items-center gap-1 font-semibold text-stone-800">
                  <Scale className="w-4 h-4 text-[#1F6A43]" />
                  Sản lượng: {formatNumber(weightKg)} kg
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-sky-700">
                  <ThermometerSnowflake className="w-4 h-4" />
                  Bảo quản lạnh: {session.requiredColdTempCelsius ?? 12.5}°C
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-4 h-4 text-stone-400" />
                  {session.customOrigin || "Đồng bằng sông Cửu Long"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                <span className="text-[11px] font-semibold text-stone-500 block">
                  Điểm tin cậy
                </span>
                <strong className="text-base font-bold text-[#1F6A43]">
                  {session.aiConfidenceScore}%
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                <span className="text-[11px] font-semibold text-stone-500 block">
                  Độ đồng đều
                </span>
                <strong className="text-base font-bold text-emerald-700">
                  {session.uniformityRatio ?? 90}%
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                <span className="text-[11px] font-semibold text-stone-500 block">
                  Tỷ lệ vết lỗi
                </span>
                <strong className="text-base font-bold text-stone-800">
                  {session.defectRate ?? 2.0}%
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
                <span className="text-[11px] font-semibold text-stone-500 block">
                  Số lần gia hạn
                </span>
                <strong className="text-base font-bold text-amber-700">
                  {session.softCloseExtensionCount} / 3
                </strong>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-4">
            <h2 className="text-sm font-bold text-[#143D28] flex items-center gap-2">
              <Gavel className="w-4 h-4 text-[#1F6A43]" />
              Lịch sử trả giá ({session.bidHistory.length} lượt)
            </h2>

            {session.bidHistory.length === 0 ? (
              <div className="p-6 rounded-xl bg-stone-50 border border-dashed border-stone-200 text-center text-xs text-stone-500">
                Chưa có lượt trả giá nào cho lô nông sản này.
              </div>
            ) : (
              <div className="divide-y divide-stone-100 max-h-72 overflow-y-auto pr-1">
                {session.bidHistory.map((b, idx) => (
                  <div
                    key={b.id}
                    className={`py-3 flex items-center justify-between gap-3 text-xs ${
                      idx === 0 ? "bg-emerald-50/60 -mx-2 px-2 rounded-lg" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] shrink-0 ${
                          idx === 0
                            ? "bg-[#1F6A43] text-white"
                            : "bg-stone-200 text-stone-600"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-stone-900 truncate flex items-center gap-1.5">
                          <span>{maskBidderDisplay(b.buyerName, b.buyerId)}</span>
                          {idx === 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-200 text-[#143D28] text-[10px]">
                              Dẫn đầu
                            </span>
                          )}
                          {b.triggeredSoftClose && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px]">
                              +30s
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-stone-500">
                          {formatDateTime(b.placedAtUtc)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <strong className="text-sm font-bold text-[#1F6A43] block">
                        {formatVnd(b.bidAmount)}
                      </strong>
                      <span className="text-[10px] text-stone-500">
                        {formatNumber(b.bidAmount / Math.max(1, weightKg))} đ/kg
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* CỘT PHẢI (5/12): Giá trực tuyến & Bảng thao tác phân tách theo vai trò */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-20">
          <div className="bg-white rounded-2xl border border-[#1F6A43] p-6 space-y-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-stone-100">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 block">
                  Thời gian còn lại
                </span>
                <div
                  className={`text-2xl font-mono font-black flex items-center gap-1.5 mt-0.5 ${
                    remainingSeconds <= 15 && remainingSeconds > 0
                      ? "text-rose-600"
                      : "text-[#143D28]"
                  }`}
                >
                  <Clock className="w-5 h-5" />
                  <span className="tabular-nums whitespace-nowrap">
                    {isLocked ? "00:00:00" : formatCountdown(remainingSeconds)}
                  </span>
                </div>
              </div>
              <div className="text-right text-[11px] text-stone-500">
                <span className="block font-semibold text-stone-700">
                  Gia hạn tự động
                </span>
                <span>Đặt trong 15s cuối cộng 30s</span>
              </div>
            </div>

            <div
              className={`p-4 rounded-xl bg-gradient-to-br from-[#143D28] to-[#1F6A43] text-white space-y-1.5 transition ${
                priceFlashing ? "ring-4 ring-emerald-300" : ""
              }`}
            >
              <div className="flex items-center justify-between text-xs text-emerald-100">
                <span>Giá cao nhất hiện tại</span>
                <span>{formatNumber(currentUnitPrice)} đ/kg</span>
              </div>
              <div className="text-3xl font-black tracking-tight">
                {formatVnd(session.currentHighestBid)}
              </div>
              <div className="pt-1.5 flex items-center justify-between text-xs text-emerald-100 border-t border-white/15">
                <span className="inline-flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-amber-300" />
                  Đang dẫn đầu:
                </span>
                <span className="font-bold text-white truncate max-w-[200px]">
                  {session.leaderBuyerId
                    ? maskBidderDisplay(
                        session.leaderBuyerName || "",
                        session.leaderBuyerId
                      )
                    : "Chưa có lượt đặt"}
                </span>
              </div>
            </div>

            {sessionEndedNotice && (
              <div
                className={`p-3.5 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                  sessionEndedNotice.outcome === "EXPIRED_NO_BID"
                    ? "bg-stone-100 border-stone-300 text-stone-800"
                    : "bg-emerald-50 border-emerald-300 text-emerald-950"
                }`}
              >
                {sessionEndedNotice.outcome === "EXPIRED_NO_BID" ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-stone-600" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                )}
                <span>{sessionEndedNotice.message}</span>
              </div>
            )}

            {/* PHÂN LUỒNG TƯƠNG TÁC THEO ĐÚNG VAI TRÒ */}
            {!user ? (
              /* 1. KHÁCH VÃNG LAI (SPECTATOR MODE) */
              <div className="p-5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] space-y-3 text-center">
                <div className="w-10 h-10 rounded-xl bg-white border border-stone-200 text-[#1F6A43] flex items-center justify-center mx-auto">
                  <Eye className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#143D28]">
                    Chế độ xem trực tiếp (Khách vãng lai)
                  </h3>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Bạn đang theo dõi diễn biến giá theo thời gian thực. Để tham
                    gia đặt giá lô hàng này, vui lòng đăng nhập bằng tài khoản{" "}
                    <strong>Thương lái</strong>.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <Link
                    href={`/login?redirect=${encodeURIComponent(`/auction/${session.sessionId}`)}`}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Đăng nhập Thương lái
                  </Link>
                  <Link
                    href="/register"
                    className="py-2.5 px-4 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-xs font-bold"
                  >
                    Đăng ký mới
                  </Link>
                </div>
              </div>
            ) : user.role === "Buyer" ? (
              /* 2. THƯƠNG LÁI (BUYER - FULL BIDDING CONSOLE) */
              <form onSubmit={handlePlaceBid} className="space-y-4">
                {isCurrentUserLeader && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">
                    Bạn đang dẫn đầu phiên này. Nếu nâng giá thêm, hệ thống chỉ
                    tạm khóa thêm phần chênh lệch cọc 10%.
                  </div>
                )}

                <div className="flex items-center justify-between text-xs">
                  <label className="font-bold text-stone-800">
                    Mức giá muốn đặt
                  </label>
                  <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        setBidMode("total");
                        setBidAmountInput(minimumNextBid);
                      }}
                      className={`px-2 py-1 rounded-md cursor-pointer ${
                        bidMode === "total"
                          ? "bg-white text-[#143D28] shadow-2xs"
                          : "text-stone-500"
                      }`}
                    >
                      Cả lô (VNĐ)
                    </button>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        setBidMode("perKg");
                        setBidAmountInput(
                          Math.ceil(minimumNextBid / Math.max(1, weightKg))
                        );
                      }}
                      className={`px-2 py-1 rounded-md cursor-pointer ${
                        bidMode === "perKg"
                          ? "bg-white text-[#143D28] shadow-2xs"
                          : "text-stone-500"
                      }`}
                    >
                      Theo đ/kg
                    </button>
                  </div>
                </div>

                <div className="flex items-center rounded-xl border border-stone-300 focus-within:border-[#1F6A43] bg-white overflow-hidden">
                  <input
                    type="number"
                    disabled={isLocked || placingBid}
                    value={bidAmountInput}
                    onChange={(e) =>
                      setBidAmountInput(Number(e.target.value || 0))
                    }
                    step={bidMode === "total" ? minStep : 500}
                    className="w-full px-3.5 py-2.5 text-lg font-bold text-[#143D28] focus:outline-none disabled:bg-stone-100"
                  />
                  <span className="px-3.5 py-2.5 bg-stone-100 border-l border-stone-200 text-xs font-bold text-stone-600 shrink-0">
                    {bidMode === "total" ? "VNĐ" : "đ/kg"}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[1, 2, 5].map((mult) => {
                    const targetTotal = session.currentHighestBid + minStep * mult;
                    return (
                      <button
                        key={mult}
                        type="button"
                        disabled={isLocked || placingBid}
                        onClick={() => {
                          setBidMode("total");
                          setBidAmountInput(targetTotal);
                        }}
                        className="py-2 px-2 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 disabled:opacity-40 text-[#143D28] text-xs font-bold transition cursor-pointer"
                      >
                        +{formatNumber(minStep * mult)} đ
                      </button>
                    );
                  })}
                </div>

                <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-stone-500">Tổng giá trị đặt:</span>
                    <strong className="text-stone-900">
                      {formatVnd(inputTotalBid)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">Bước giá tối thiểu:</span>
                    <strong className="text-stone-700">
                      {formatVnd(minStep)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">
                      Tiền cọc tạm khóa (10%):
                    </span>
                    <strong className="text-[#1F6A43]">
                      {formatVnd(requiredDeposit10)}
                    </strong>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-stone-200/70">
                    <span className="text-stone-500">
                      Số dư khả dụng trong ví:
                    </span>
                    <strong
                      className={
                        wallet.availableBalance >= requiredDeposit10
                          ? "text-emerald-700"
                          : "text-rose-600"
                      }
                    >
                      {formatVnd(wallet.availableBalance)}
                    </strong>
                  </div>
                </div>

                {feedback && (
                  <div
                    className={`p-3 rounded-xl text-xs font-medium flex items-start gap-2 border ${
                      feedback.type === "success"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : "bg-rose-50 border-rose-200 text-rose-800"
                    }`}
                  >
                    {feedback.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{feedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLocked || placingBid}
                  className="w-full py-3 px-4 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:bg-stone-400 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {placingBid ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang xử lý đặt giá...</span>
                    </>
                  ) : isLocked ? (
                    <span>Phiên đấu giá đã kết thúc</span>
                  ) : (
                    <>
                      <Gavel className="w-4 h-4" />
                      <span>Xác nhận đặt giá</span>
                    </>
                  )}
                </button>

                <div className="text-[11px] text-stone-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#1F6A43] shrink-0" />
                  <span>
                    Tiền cọc 10% tự động hoàn trả 100% khi có người trả giá cao
                    hơn.
                  </span>
                </div>
              </form>
            ) : (
              /* 3. NHÀ VƯỜN / VẬN CHUYỂN / QUẢN TRỊ VIÊN (MONITOR ONLY - NO BIDDING) */
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-2.5 text-xs text-stone-700">
                <div className="font-bold text-stone-900 flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-[#1F6A43]" />
                  <span>Chế độ giám sát ({getRoleLabel(user.role)})</span>
                </div>
                <p className="leading-relaxed">
                  {user.role === "Farmer"
                    ? "Tài khoản Nhà vườn chỉ được phép theo dõi trực tiếp diễn biến phiên đấu giá và không được tham gia đặt giá."
                    : user.role === "Admin"
                      ? "Tài khoản Quản trị viên giám sát công bằng phiên đấu giá và có quyền đóng khẩn cấp khi phát hiện sự cố."
                      : "Tài khoản Đơn vị vận chuyển chỉ xem thông tin lô hàng để chuẩn bị kế hoạch thu gom."}
                </p>
                <Link
                  href={getRoleHomePath(user.role)}
                  className="inline-block text-[#1F6A43] font-bold hover:underline"
                >
                  Quay lại trang làm việc của bạn
                </Link>
              </div>
            )}
          </div>

          {/* Bảng điều khiển Đóng khẩn cấp CHỈ hiển thị cho Admin */}
          {user?.role === "Admin" && !isLocked && (
            <div className="bg-rose-50 rounded-2xl border border-rose-300 p-5 space-y-3">
              <div className="flex items-center gap-2 text-rose-900">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                <h3 className="text-sm font-bold">
                  Đóng phiên đấu giá khẩn cấp
                </h3>
              </div>
              <input
                type="text"
                value={adminCancelReason}
                onChange={(e) => setAdminCancelReason(e.target.value)}
                placeholder="Nhập lý do đóng khẩn cấp..."
                className="w-full px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-xs focus:outline-none focus:border-rose-500"
              />
              {feedback && feedback.type === "error" && (
                <p className="text-xs text-rose-700 font-medium">
                  {feedback.text}
                </p>
              )}
              <button
                type="button"
                disabled={cancelling}
                onClick={handleAdminForceCancel}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
              >
                {cancelling
                  ? "Đang gửi lệnh đóng khẩn cấp..."
                  : "Xác nhận đóng khẩn cấp & Hoàn 100% cọc"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
