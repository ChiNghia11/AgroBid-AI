"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Loader2,
  ExternalLink,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  X,
} from "lucide-react";
import { agrobidApi, AdminSessionRow } from "@/lib/api";
import { formatDateTime, formatNumber, formatVnd } from "@/lib/format";

function getStatusBadge(status: string) {
  switch (status) {
    case "LiveBidding":
      return { text: "Đang đấu giá", cls: "bg-emerald-100 text-emerald-800" };
    case "SoftCloseExtended":
      return { text: "Đang gia hạn", cls: "bg-amber-100 text-amber-800" };
    case "Completed":
      return { text: "Đã chốt — Chờ bàn giao QR", cls: "bg-indigo-100 text-indigo-900" };
    case "Settled":
      return { text: "Đã bàn giao & giải ngân", cls: "bg-sky-100 text-sky-800" };
    case "Cancelled":
      return { text: "Đã hủy / Hết giờ", cls: "bg-rose-100 text-rose-800" };
    default:
      return { text: status, cls: "bg-stone-100 text-stone-700" };
  }
}

export default function AdminSessionsPage() {
  const [sessions, setSessions] = useState<AdminSessionRow[]>([]);
  const [filter, setFilter] = useState<"ALL" | "LIVE" | "SETTLED" | "CANCELLED">("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [cancelTarget, setCancelTarget] = useState<AdminSessionRow | null>(null);
  const [cancelReason, setCancelReason] = useState(
    "Phát hiện bất thường về thông tin lô hàng hoặc đặt giá."
  );
  const [cancelling, setCancelling] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await agrobidApi.getAdminSessions();
      setSessions(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tải danh sách phiên đấu giá."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const filtered = sessions.filter((s) => {
    if (filter === "LIVE") {
      return s.status === "LiveBidding" || s.status === "SoftCloseExtended";
    }
    if (filter === "SETTLED") {
      return s.status === "Settled" || s.status === "Completed";
    }
    if (filter === "CANCELLED") {
      return s.status === "Cancelled";
    }
    return true;
  });

  async function handleConfirmForceCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim()) return;
    setCancelling(true);
    setFeedback(null);
    try {
      const res = await agrobidApi.forceCancelSession(
        cancelTarget.sessionId,
        cancelReason.trim()
      );
      setFeedback({ type: "success", text: res.message });
      setCancelTarget(null);
      await loadSessions();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Đóng khẩn cấp phiên thất bại.",
      });
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Giám sát phiên đấu giá ({sessions.length})
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Theo dõi toàn bộ phiên đấu giá trên sàn và can thiệp đóng phiên khẩn cấp kèm hoàn cọc tự động khi cần thiết.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSessions}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Làm mới
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "ALL", label: "Tất cả" },
          { id: "LIVE", label: "Đang diễn ra" },
          { id: "SETTLED", label: "Đã chốt / Bàn giao" },
          { id: "CANCELLED", label: "Đã hủy" },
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

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
          <p className="text-xs font-semibold">Đang tải danh sách phiên đấu giá...</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F6F8F4] border-b border-[#DCE3D7] text-stone-600">
                  <th className="py-3 px-3 font-bold">Mã phiên / Nông sản</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">Sản lượng</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">Giá sàn</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">Giá cao nhất</th>
                  <th className="py-3 px-3 font-bold">Người dẫn đầu</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">Kết thúc</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">Trạng thái</th>
                  <th className="py-3 px-3 font-bold text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-stone-400">
                      Không có phiên đấu giá nào phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => {
                    const badge = getStatusBadge(s.status);
                    const isLive =
                      s.status === "LiveBidding" || s.status === "SoftCloseExtended";
                    return (
                      <tr key={s.sessionId} className="hover:bg-stone-50/70">
                        <td className="py-3 px-3">
                          <div className="font-bold text-[#143D28]">{s.cropName}</div>
                          <div className="font-mono text-[11px] text-stone-400">
                            #{s.sessionId.slice(0, 8).toUpperCase()}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-medium whitespace-nowrap tabular-nums">
                          {formatNumber(s.estimatedWeightKg)} kg
                        </td>
                        <td className="py-3 px-3 text-stone-600 whitespace-nowrap tabular-nums">
                          {formatVnd(s.floorPrice)}
                        </td>
                        <td className="py-3 px-3 font-bold text-[#1F6A43] whitespace-nowrap tabular-nums">
                          {s.currentHighestBid > 0
                            ? formatVnd(s.currentHighestBid)
                            : "Chưa có"}
                        </td>
                        <td className="py-3 px-3 text-stone-700">
                          {s.leaderBuyerName || "—"}
                        </td>
                        <td className="py-3 px-3 text-stone-500 whitespace-nowrap">
                          <div>{formatDateTime(s.endTimeUtc)}</div>
                          {s.softCloseExtensionCount > 0 && (
                            <span className="text-[10px] text-amber-700 font-semibold">
                              Gia hạn: {s.softCloseExtensionCount} lần
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${badge.cls}`}
                          >
                            {badge.text}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Link
                              href={`/auction/${s.sessionId}`}
                              title="Mở phòng đấu giá"
                              className="px-2 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-700 font-semibold inline-flex items-center gap-1"
                            >
                              <span>Xem</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                            {isLive && (
                              <button
                                type="button"
                                title="Đóng khẩn cấp phiên đấu giá"
                                aria-label="Đóng khẩn cấp phiên đấu giá"
                                onClick={() => setCancelTarget(s)}
                                className="px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                              >
                                <ShieldAlert className="w-3 h-3" />
                                <span>Đóng</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Force Cancel Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-stone-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-rose-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <ShieldAlert className="w-4 h-4" />
                <span>Xác nhận đóng khẩn cấp phiên đấu giá</span>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="p-1 rounded hover:bg-white/15"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmForceCancel} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                <div className="font-bold text-stone-900">
                  {cancelTarget.cropName} ({formatNumber(cancelTarget.estimatedWeightKg)} kg)
                </div>
                <div className="text-stone-500 font-mono">
                  Mã phiên: #{cancelTarget.sessionId.slice(0, 8).toUpperCase()}
                </div>
                <div className="text-stone-600">
                  Tiền cọc 10% của người dẫn đầu hiện tại (nếu có) sẽ được hoàn trả tự động ngay khi đóng phiên.
                </div>
              </div>

              <div>
                <label className="font-bold text-stone-700 block mb-1.5">
                  Lý do đóng phiên (hiển thị tới tất cả người tham gia)
                </label>
                <textarea
                  rows={3}
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 font-semibold cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={cancelling}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Xác nhận đóng phiên
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
