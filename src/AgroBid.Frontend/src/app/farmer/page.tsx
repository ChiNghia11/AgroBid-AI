"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  UploadCloud,
  Package,
  Clock,
  Gavel,
  CheckCircle2,
  Wallet,
  ArrowRight,
  RefreshCw,
  Loader2,
} from "lucide-react";
import { agrobidApi, FarmerLotItem } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime, formatNumber, formatVnd } from "@/lib/format";

export default function FarmerDashboardPage() {
  const { user, wallet, refreshWallet } = useAuth();
  const [lots, setLots] = useState<FarmerLotItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [lotData] = await Promise.all([
        agrobidApi.getMyLots(),
        refreshWallet(),
      ]);
      setLots(lotData);
    } catch {
      // Handled gracefully
    } finally {
      setLoading(false);
    }
  }, [refreshWallet]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pendingCount = lots.filter(
    (l) => l.lotStatus === "PendingAdminReview"
  ).length;
  const liveCount = lots.filter(
    (l) =>
      l.sessionStatus === "LiveBidding" || l.sessionStatus === "SoftCloseExtended"
  ).length;
  const settledCount = lots.filter(
    (l) => l.sessionStatus === "Settled" || l.sessionStatus === "Completed"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Xin chào, {user?.fullName}
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Theo dõi tình trạng kiểm định lô nông sản, phiên đấu giá đang diễn ra và doanh thu giải ngân.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/farmer/create-lot"
            className="px-4 py-2 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Đăng lô nông sản mới</span>
          </Link>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* Real SQL KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white border border-[#DCE3D7] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">
              Tổng lô đã đăng
            </span>
            <Package className="w-4 h-4 text-[#1F6A43]" />
          </div>
          <div className="text-3xl font-black text-[#143D28]">{lots.length}</div>
          <Link
            href="/farmer/lots"
            className="text-[11px] font-semibold text-[#1F6A43] inline-flex items-center gap-1"
          >
            Quản lý lô hàng <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#DCE3D7] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">
              Chờ quản trị hậu kiểm
            </span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-3xl font-black text-amber-700">{pendingCount}</div>
          <span className="text-[11px] text-stone-500 block">
            Đang đối chiếu ảnh và giá sàn
          </span>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#DCE3D7] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">
              Đang đấu giá trực tiếp
            </span>
            <Gavel className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-3xl font-black text-emerald-700">{liveCount}</div>
          <span className="text-[11px] text-stone-500 block">
            Đã chốt / bàn giao: {settledCount} lô
          </span>
        </div>

        <Link
          href="/farmer/wallet"
          className="p-5 rounded-2xl bg-[#143D28] text-white space-y-1.5 hover:bg-[#1F6A43] transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-200">
              Số dư khả dụng trong ví
            </span>
            <Wallet className="w-4 h-4 text-emerald-200" />
          </div>
          <div className="text-2xl font-black">
            {formatVnd(wallet.availableBalance)}
          </div>
          <span className="text-[11px] text-emerald-100 inline-flex items-center gap-1">
            Mở ví rút tiền <ArrowRight className="w-3 h-3" />
          </span>
        </Link>
      </div>

      {/* Recent Lots */}
      <section className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#143D28]">
            Các lô nông sản gần đây
          </h2>
          <Link
            href="/farmer/lots"
            className="text-xs font-semibold text-[#1F6A43] hover:underline"
          >
            Xem toàn bộ
          </Link>
        </div>

        {loading ? (
          <div className="py-12 text-center text-stone-400 text-xs">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-1 text-[#1F6A43]" />
            Đang tải dữ liệu...
          </div>
        ) : lots.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-xs text-stone-500">
              Bạn chưa đăng lô nông sản nào lên sàn.
            </p>
            <Link
              href="/farmer/create-lot"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1F6A43] text-white text-xs font-bold"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              Đăng lô đầu tiên
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F6F8F4] border-b border-[#DCE3D7] text-stone-600">
                  <th className="py-3 px-4 font-bold">Nông sản</th>
                  <th className="py-3 px-4 font-bold">Sản lượng</th>
                  <th className="py-3 px-4 font-bold">Giá sàn</th>
                  <th className="py-3 px-4 font-bold">Giá cao nhất</th>
                  <th className="py-3 px-4 font-bold">Bàn giao QR</th>
                  <th className="py-3 px-4 font-bold">Thời gian gửi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {lots.slice(0, 6).map((lot) => (
                  <tr key={lot.lotId} className="hover:bg-stone-50/70">
                    <td className="py-3 px-4 font-bold text-[#143D28]">
                      {lot.cropName}
                    </td>
                    <td className="py-3 px-4">
                      {formatNumber(lot.estimatedWeightKg)} kg
                    </td>
                    <td className="py-3 px-4 text-stone-600">
                      {formatVnd(lot.suggestedFloorPrice)}
                    </td>
                    <td className="py-3 px-4 font-bold text-[#1F6A43]">
                      {lot.currentHighestBid && lot.currentHighestBid > 0
                        ? formatVnd(lot.currentHighestBid)
                        : "—"}
                    </td>
                    <td className="py-3 px-4">
                      {lot.handoverSettledAtUtc ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Đã bàn giao
                        </span>
                      ) : lot.isFarmerConfirmedHandover ? (
                        <span className="font-mono font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                          {lot.handoverQrCode}
                        </span>
                      ) : (
                        <span className="text-stone-400">Chưa xác nhận</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-stone-500">
                      {formatDateTime(lot.createdAtUtc)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
