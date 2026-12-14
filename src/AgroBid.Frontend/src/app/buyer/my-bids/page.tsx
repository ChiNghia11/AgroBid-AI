"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Gavel,
  RefreshCw,
  Loader2,
  ExternalLink,
  Trophy,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { agrobidApi, BuyerBidSummaryItem } from "@/lib/api";
import { formatDateTime, formatNumber, formatVnd } from "@/lib/format";

export default function BuyerMyBidsPage() {
  const [items, setItems] = useState<BuyerBidSummaryItem[]>([]);
  const [filter, setFilter] = useState<"ALL" | "LEADING" | "OUTBID" | "CLOSED">(
    "ALL"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMyBids = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await agrobidApi.getMyBids();
      setItems(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải danh sách phiên bạn đã tham gia đặt giá."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMyBids();
  }, [loadMyBids]);

  const isClosedStatus = (status: string) =>
    status === "Settled" || status === "Completed" || status === "Cancelled";

  const leadingCount = items.filter(
    (i) => !isClosedStatus(i.status) && i.isLeading
  ).length;
  const outbidCount = items.filter(
    (i) => !isClosedStatus(i.status) && !i.isLeading
  ).length;
  const closedCount = items.filter((i) => isClosedStatus(i.status)).length;

  const filtered = items.filter((item) => {
    const closed = isClosedStatus(item.status);
    if (filter === "LEADING") return !closed && item.isLeading;
    if (filter === "OUTBID") return !closed && !item.isLeading;
    if (filter === "CLOSED") return closed;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Phiên đấu giá đã tham gia
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Theo dõi trạng thái dẫn đầu, mức giá cao nhất hiện tại và tiến độ chốt đơn của các lô bạn đã đặt giá.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="px-3.5 py-2 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Gavel className="w-3.5 h-3.5" />
            <span>Xem thêm phiên đang mở</span>
          </Link>
          <button
            type="button"
            onClick={loadMyBids}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* Real SQL Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white border border-[#DCE3D7]">
          <span className="text-xs text-stone-500 font-medium block">
            Tổng phiên đã tham gia
          </span>
          <strong className="text-2xl font-black text-[#143D28]">
            {items.length}
          </strong>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
          <span className="text-xs text-emerald-900 font-medium block">
            Đang dẫn đầu
          </span>
          <strong className="text-2xl font-black text-emerald-700">
            {leadingCount}
          </strong>
        </div>
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
          <span className="text-xs text-amber-900 font-medium block">
            Đã bị vượt giá
          </span>
          <strong className="text-2xl font-black text-amber-700">
            {outbidCount}
          </strong>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-[#DCE3D7]">
          <span className="text-xs text-stone-500 font-medium block">
            Đã kết thúc / Chốt phiên
          </span>
          <strong className="text-2xl font-black text-stone-800">
            {closedCount}
          </strong>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "ALL", label: "Tất cả" },
          { id: "LEADING", label: `Đang dẫn đầu (${leadingCount})` },
          { id: "OUTBID", label: `Bị vượt giá (${outbidCount})` },
          { id: "CLOSED", label: `Đã kết thúc (${closedCount})` },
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

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
          <p className="text-xs font-semibold">Đang tải lịch sử đấu giá của bạn...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-dashed border-stone-300 text-center space-y-3">
          <Gavel className="w-8 h-8 text-stone-400 mx-auto" />
          <h3 className="text-base font-bold text-[#143D28]">
            Chưa có phiên đấu giá nào trong danh mục này
          </h3>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            Khám phá các lô nông sản đang mở trên chợ đấu giá và đặt mức giá phù hợp để thu mua trực tiếp tại vườn.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1F6A43] text-white text-xs font-bold"
          >
            Đi tới Chợ đấu giá
          </Link>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F6F8F4] border-b border-[#DCE3D7] text-stone-600">
                  <th className="py-3 px-4 font-bold">Lô nông sản</th>
                  <th className="py-3 px-4 font-bold">Mức giá bạn đặt</th>
                  <th className="py-3 px-4 font-bold">Giá cao nhất hiện tại</th>
                  <th className="py-3 px-4 font-bold">Trạng thái</th>
                  <th className="py-3 px-4 font-bold">Lần đặt gần nhất</th>
                  <th className="py-3 px-4 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((item) => {
                  const closed = isClosedStatus(item.status);
                  return (
                    <tr key={item.sessionId} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#143D28]">
                          {item.cropName}
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {formatNumber(item.estimatedWeightKg)} kg • {item.myBidCount} lượt trả giá
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-stone-800">
                        {formatVnd(item.myHighestBid)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#1F6A43]">
                        {formatVnd(item.currentHighestBid)}
                      </td>
                      <td className="py-3 px-4">
                        {item.status === "Cancelled" ? (
                          <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-bold">
                            Phiên đã hủy (Đã hoàn cọc)
                          </span>
                        ) : closed ? (
                          item.isLeading ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {item.status === "Settled"
                                ? "Đã bàn giao & hoàn tất"
                                : "Trúng phiên — Chờ bàn giao QR"}
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-600 font-semibold">
                              Không trúng phiên
                            </span>
                          )
                        ) : item.isLeading ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                            <Trophy className="w-3.5 h-3.5" />
                            Đang dẫn đầu
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Đã bị vượt giá
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-stone-500">
                        {formatDateTime(item.lastBidAtUtc)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          href={`/auction/${item.sessionId}`}
                          className="px-3 py-1.5 rounded-lg bg-[#1F6A43] hover:bg-[#143D28] text-white font-bold inline-flex items-center gap-1"
                        >
                          <span>{closed ? "Xem chi tiết" : "Vào phòng đấu giá"}</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
