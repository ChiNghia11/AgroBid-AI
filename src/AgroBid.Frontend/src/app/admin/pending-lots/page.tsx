"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ClipboardCheck,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { agrobidApi, PendingReviewLot } from "@/lib/api";
import { PendingLotCard } from "@/components/PendingLotCard";

export default function AdminPendingLotsPage() {
  const [lots, setLots] = useState<PendingReviewLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingLotId, setProcessingLotId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
    sessionId?: string;
  } | null>(null);

  const loadPendingLots = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await agrobidApi.getPendingReviewLots();
      setLots(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải danh sách lô hàng chờ hậu kiểm định."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPendingLots();
  }, [loadPendingLots]);

  async function handleApprove(lotId: string) {
    setProcessingLotId(lotId);
    setBanner(null);
    try {
      const res = await agrobidApi.approvePendingLot(lotId);
      setLots((prev) => prev.filter((item) => item.lotId !== lotId));
      setBanner({
        type: "success",
        text: res.message,
        sessionId: res.sessionId,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Phê duyệt lô hàng thất bại.",
      });
    } finally {
      setProcessingLotId(null);
    }
  }

  async function handleReject(lotId: string) {
    setProcessingLotId(lotId);
    setBanner(null);
    try {
      const res = await agrobidApi.rejectPendingLot(lotId);
      setLots((prev) => prev.filter((item) => item.lotId !== lotId));
      setBanner({
        type: "success",
        text: res.message,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Từ chối lô hàng thất bại.",
      });
    } finally {
      setProcessingLotId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Hàng đợi hậu kiểm định lô nông sản ({lots.length})
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Đối chiếu hình ảnh thực tế, điểm tin cậy, độ đồng đều và giá sàn đề xuất trước khi mở phiên đấu giá công khai.
          </p>
        </div>

        <button
          type="button"
          onClick={loadPendingLots}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Làm mới
        </button>
      </div>

      {banner && (
        <div
          className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs font-semibold ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-300 text-emerald-950"
              : "bg-rose-50 border-rose-300 text-rose-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          {banner.sessionId && (
            <Link
              href={`/auction/${banner.sessionId}`}
              className="px-3 py-1.5 rounded-lg bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <span>Mở phòng đấu giá</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
          <p className="text-xs font-semibold">Đang tải danh sách lô hàng chờ duyệt...</p>
        </div>
      ) : error ? (
        <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-center space-y-1">
          <p className="text-sm font-bold text-rose-800">{error}</p>
        </div>
      ) : lots.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-dashed border-stone-300 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-[#1F6A43] flex items-center justify-center mx-auto">
            <ClipboardCheck className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[#143D28]">
            Hàng đợi hậu kiểm hiện đang trống
          </h3>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            Tất cả các lô nông sản gửi từ nhà vườn đã được xử lý. Các lô mới đăng cần thẩm định sẽ tự động hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {lots.map((lot) => (
            <PendingLotCard
              key={lot.lotId}
              lot={lot}
              isProcessing={processingLotId === lot.lotId}
              onApprove={handleApprove}
              onReject={handleReject}
            />
          ))}
        </div>
      )}
    </div>
  );
}
