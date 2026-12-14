"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Clock,
  Scale,
  MapPin,
  ThermometerSnowflake,
  RefreshCw,
  ArrowRight,
  Search,
  Gavel,
} from "lucide-react";
import { ActiveSession, agrobidApi } from "@/lib/api";
import {
  formatCountdown,
  formatNumber,
  formatVnd,
  gradeLabel,
  parseUtcMs,
  resolveImageUrl,
} from "@/lib/format";
import { useAuth } from "@/lib/auth-context";

export default function MarketplaceHomePage() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("Tất cả");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [sortBy, setSortBy] = useState<"ENDING_SOON" | "PRICE_ASC" | "PRICE_DESC">(
    "ENDING_SOON"
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const active = await agrobidApi.getActiveSessions();
      setSessions(active);
    } catch {
      // Backend unreachable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [loadData]);

  const categories = ["Tất cả", "Sầu riêng", "Xoài", "Bưởi", "Cam", "Dưa hấu"];

  const filtered = sessions
    .filter((s) => {
      const matchCat =
        category === "Tất cả" ||
        s.cropName.toLowerCase().includes(category.toLowerCase());
      const kw = searchKeyword.trim().toLowerCase();
      const matchKw =
        !kw ||
        s.cropName.toLowerCase().includes(kw) ||
        (s.customOrigin || "").toLowerCase().includes(kw);
      return matchCat && matchKw;
    })
    .sort((a, b) => {
      if (sortBy === "PRICE_ASC") return a.currentHighestBid - b.currentHighestBid;
      if (sortBy === "PRICE_DESC") return b.currentHighestBid - a.currentHighestBid;
      return parseUtcMs(a.endTimeUtc) - parseUtcMs(b.endTimeUtc);
    });

  return (
    <div className="space-y-8 pb-24">
      {/* Banner tổng quan Chợ đấu giá */}
      <section className="rounded-2xl bg-gradient-to-br from-[#143D28] to-[#1F6A43] text-white p-7 md:p-9 shadow-xs">
        <div className="max-w-3xl space-y-3.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
            Sàn Giao Dịch Nông Sản Hợp Tác Xã Đồng Bằng Sông Cửu Long
          </p>
          <h1 className="text-2xl md:text-4xl font-black tracking-tight leading-tight">
            Đấu giá nông sản tươi tại vườn minh bạch theo thời gian thực
          </h1>
          <p className="text-sm text-emerald-100/90 leading-relaxed max-w-2xl">
            Kết nối trực tiếp Nhà vườn, Thương lái và Đơn vị vận chuyển xe lạnh.
            Mọi lô hàng đều có hồ sơ kiểm định chất lượng ngoại quan và cơ chế
            tạm giữ cọc 10% bảo đảm quyền lợi hai phía.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {!user ? (
              <>
                <Link
                  href="/register"
                  className="px-5 py-2.5 rounded-xl bg-white text-[#143D28] hover:bg-emerald-50 text-xs font-bold transition"
                >
                  Đăng ký tham gia giao dịch
                </Link>
                <Link
                  href="/prices"
                  className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs font-bold transition"
                >
                  Xem bảng giá tham khảo HTX
                </Link>
              </>
            ) : user.role === "Buyer" ? (
              <>
                <Link
                  href="/buyer/my-bids"
                  className="px-5 py-2.5 rounded-xl bg-white text-[#143D28] hover:bg-emerald-50 text-xs font-bold transition"
                >
                  Xem các phiên tôi đang tham gia
                </Link>
                <Link
                  href="/buyer/wallet"
                  className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs font-bold transition"
                >
                  Quản lý Ví tạm giữ
                </Link>
              </>
            ) : (
              <Link
                href="/prices"
                className="px-5 py-2.5 rounded-xl bg-white text-[#143D28] hover:bg-emerald-50 text-xs font-bold transition"
              >
                Tra cứu bảng giá tham khảo
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Thanh tìm kiếm & lọc */}
      <section className="bg-white rounded-2xl border border-[#DCE3D7] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                category === c
                  ? "bg-[#1F6A43] text-white"
                  : "bg-stone-100 text-stone-600 hover:bg-emerald-50 hover:text-[#1F6A43]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="Tìm nông sản, vùng trồng..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-stone-300 text-xs w-52 focus:border-[#1F6A43] focus:outline-none"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-700"
          >
            <option value="ENDING_SOON">Sắp kết thúc</option>
            <option value="PRICE_ASC">Giá thấp đến cao</option>
            <option value="PRICE_DESC">Giá cao đến thấp</option>
          </select>

          <button
            type="button"
            onClick={loadData}
            className="p-2 rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-600 cursor-pointer"
            title="Làm mới danh sách"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </section>

      {/* Danh sách phiên đấu giá */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#143D28]">
            Lô nông sản đang mở phiên ({filtered.length})
          </h2>
          {!user && (
            <span className="text-xs text-stone-500">
              Khách có thể xem trực tiếp diễn biến phiên. Đăng nhập tài khoản
              Thương lái để tham gia đặt giá.
            </span>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-stone-300 p-12 text-center space-y-2.5">
            <Gavel className="w-9 h-9 text-stone-400 mx-auto" />
            <h3 className="text-base font-bold text-stone-800">
              Hiện chưa có lô nông sản nào phù hợp bộ lọc
            </h3>
            <p className="text-xs text-stone-500">
              Các phiên mới sẽ hiển thị ngay khi lô hàng hoàn tất kiểm định và
              được mở phiên.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((s) => {
              const img =
                s.uploadedImages && s.uploadedImages.length > 0
                  ? s.uploadedImages[0]
                  : resolveImageUrl(s.boundingBoxImageUrl, s.cropName);
              const g = gradeLabel(s.aiGrade);
              const remSec = Math.max(
                0,
                Math.floor((parseUtcMs(s.endTimeUtc) - nowMs) / 1000)
              );
              const unitPrice = Math.round(
                s.currentHighestBid / Math.max(1, s.estimatedWeightKg)
              );
              const isSettled = s.status === "Settled" || s.status === "Completed";

              return (
                <article
                  key={s.sessionId}
                  className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden shadow-xs hover:shadow-md hover:border-[#1F6A43] transition flex flex-col"
                >
                  <div className="relative h-52 bg-stone-100 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img}
                      alt={s.cropName}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          resolveImageUrl(null, s.cropName);
                      }}
                    />
                    <span
                      className={`absolute top-3 left-3 px-2.5 py-1 rounded-md text-[11px] font-bold text-white ${
                        isSettled ? "bg-stone-700" : "bg-[#1F6A43]"
                      }`}
                    >
                      {isSettled ? "Đã chốt phiên" : "Đang đấu giá"}
                    </span>
                    <span
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-md text-[11px] font-bold border ${g.badgeClass}`}
                    >
                      {g.text}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-[#143D28]">
                        {s.cropName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                        <span className="inline-flex items-center gap-1">
                          <Scale className="w-3.5 h-3.5 text-[#1F6A43]" />
                          {formatNumber(s.estimatedWeightKg)} kg
                        </span>
                        <span className="inline-flex items-center gap-1 text-sky-700">
                          <ThermometerSnowflake className="w-3.5 h-3.5" />
                          {s.requiredColdTempCelsius ?? 12.5}°C
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-stone-400" />
                          {s.customOrigin || "ĐBSCL"}
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-stone-100 flex items-end justify-between gap-2">
                      <div>
                        <span className="text-[11px] text-stone-500 block">
                          Giá hiện tại
                        </span>
                        <span className="text-lg font-black text-[#1F6A43]">
                          {formatVnd(s.currentHighestBid)}
                        </span>
                        <span className="block text-[11px] text-stone-500">
                          ~{formatNumber(unitPrice)} đ/kg • {s.bidCount} lượt
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-rose-700 bg-rose-50 px-2 py-1 rounded-md border border-rose-200">
                          <Clock className="w-3.5 h-3.5" />
                          {isSettled ? "00:00:00" : formatCountdown(remSec)}
                        </span>
                      </div>
                    </div>

                    <Link
                      href={`/auction/${s.sessionId}`}
                      className="w-full py-2.5 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    >
                      <span>
                        {user?.role === "Buyer"
                          ? "Vào phòng đấu giá"
                          : "Theo dõi phiên đấu giá"}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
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
