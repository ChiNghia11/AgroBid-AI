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
  ShieldCheck,
  QrCode,
  ScanEye,
  Radio,
} from "lucide-react";
import { ActiveSession, agrobidApi, CropReferencePrice } from "@/lib/api";
import {
  formatCountdown,
  formatNumber,
  formatVnd,
  gradeLabel,
  parseUtcMs,
  resolveImageUrl,
} from "@/lib/format";
import { useAuth } from "@/lib/auth-context";
import { MarketTickerBar } from "@/components/MarketTickerBar";
import { AgriNewsAndBulletins } from "@/components/AgriNewsAndBulletins";

export default function MarketplaceHomePage() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [referencePrices, setReferencePrices] = useState<CropReferencePrice[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("Tất cả");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [sortBy, setSortBy] = useState<"ENDING_SOON" | "PRICE_ASC" | "PRICE_DESC">(
    "ENDING_SOON"
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [mounted, setMounted] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [activeRes, refRes] = await Promise.allSettled([
        agrobidApi.getActiveSessions(),
        agrobidApi.getReferencePrices(),
      ]);
      if (activeRes.status === "fulfilled") {
        setSessions(activeRes.value);
      }
      if (refRes.status === "fulfilled") {
        setReferencePrices(refRes.value);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setMounted(true);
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

  // Thống kê thực từ SQL Server (tuyệt đối không dùng số liệu giả lập)
  const totalWeightKg = sessions.reduce(
    (sum, s) => sum + (s.estimatedWeightKg || 0),
    0
  );
  const totalBids = sessions.reduce((sum, s) => sum + (s.bidCount || 0), 0);
  const highestCurrentBid = sessions.reduce(
    (max, s) => Math.max(max, s.currentHighestBid || 0),
    0
  );
  const formattedClock = mounted
    ? new Intl.DateTimeFormat("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(new Date(nowMs))
    : "Đang đồng bộ giờ sàn...";

  return (
    <div className="space-y-7 pb-12">
      {/* Banner tổng quan Chợ đấu giá + Bảng điều hành phiên trực tiếp (eNAM / FloraHolland style) */}
      <section className="rounded-2xl bg-gradient-to-br from-[#143D28] to-[#1F6A43] text-white p-6 md:p-8 shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-3.5">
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

            <div className="flex flex-wrap items-center gap-3 pt-1.5">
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

          {/* Bảng thông số phiên trực tuyến lấy 100% từ dữ liệu thật */}
          <div className="lg:col-span-5 rounded-xl bg-[#0F2F1F]/70 border border-white/15 p-4 md:p-5 space-y-3.5 backdrop-blur-xs">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/15">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                <Radio className="w-3.5 h-3.5 text-emerald-400" />
                Trạng thái sàn trực tiếp
              </span>
              <span className="text-[11px] font-mono text-emerald-100/90 tabular-nums">
                {formattedClock}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-white/8 border border-white/10 p-3">
                <span className="text-[10px] uppercase tracking-wider text-emerald-200/80 block">
                  Phiên đang mở
                </span>
                <span className="text-xl font-black text-white tabular-nums">
                  {sessions.length} phiên
                </span>
              </div>
              <div className="rounded-lg bg-white/8 border border-white/10 p-3">
                <span className="text-[10px] uppercase tracking-wider text-emerald-200/80 block">
                  Sản lượng chào sàn
                </span>
                <span className="text-xl font-black text-white tabular-nums">
                  {formatNumber(totalWeightKg)} kg
                </span>
              </div>
              <div className="rounded-lg bg-white/8 border border-white/10 p-3">
                <span className="text-[10px] uppercase tracking-wider text-emerald-200/80 block">
                  Lượt trả giá phiên mở
                </span>
                <span className="text-lg font-black text-emerald-200 tabular-nums">
                  {formatNumber(totalBids)} lượt
                </span>
              </div>
              <div className="rounded-lg bg-white/8 border border-white/10 p-3">
                <span className="text-[10px] uppercase tracking-wider text-emerald-200/80 block">
                  Giá lô cao nhất
                </span>
                <span className="text-base font-black text-emerald-200 tabular-nums whitespace-nowrap">
                  {highestCurrentBid > 0 ? formatVnd(highestCurrentBid) : "—"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100/80 pt-0.5">
              <span>Bảo lãnh Escrow 10% • Soft-Close +30s</span>
              <Link
                href="/guide"
                className="text-emerald-200 hover:text-white font-bold underline underline-offset-2"
              >
                Quy chuẩn phiên
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Dải nhịp thị trường nông sản chạy ngang (dữ liệu thật từ API sàn & HTX) */}
      <MarketTickerBar sessions={sessions} referencePrices={referencePrices} />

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
        <div className="flex flex-wrap items-center justify-between gap-2">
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
                        <span className="text-lg font-black text-[#1F6A43] tabular-nums whitespace-nowrap">
                          {formatVnd(s.currentHighestBid)}
                        </span>
                        <span className="block text-[11px] text-stone-500 tabular-nums">
                          ~{formatNumber(unitPrice)} đ/kg • {s.bidCount} lượt
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-rose-700 bg-rose-50 px-2 py-1 rounded-md border border-rose-200 tabular-nums">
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

      {/* Thông báo nông sản sàn & Tin tức trực tiếp từ báo chí chính thống */}
      <AgriNewsAndBulletins
        sessions={sessions}
        referencePrices={referencePrices}
      />

      {/* Khối Quy chuẩn & Minh bạch Sàn (tham khảo chuẩn vận hành Toyosu Market / Royal FloraHolland / eNAM) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#DCE3D7] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
            <ScanEye className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#143D28]">
            Kiểm định ngoại quan &amp; Hậu kiểm AI
          </h3>
          <p className="text-xs text-stone-600 leading-relaxed">
            Mọi lô trái cây trước khi lên sàn đều đi qua phân tích thị giác máy tính
            để chấm độ đồng đều, vết lỗi và được Quản trị viên duyệt mở phiên.
          </p>
          <Link
            href="/guide"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#1F6A43] hover:text-[#143D28]"
          >
            Xem tiêu chuẩn phân hạng <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE3D7] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#143D28]">
            Khớp lệnh thời gian thực &amp; Ẩn danh
          </h3>
          <p className="text-xs text-stone-600 leading-relaxed">
            Khách vãng lai xem giá nhảy trực tiếp qua SignalR; Thương lái tham gia
            đặt giá được ẩn danh mã định danh và tự động hoàn cọc 10% khi bị vượt giá.
          </p>
          <Link
            href="/prices"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#1F6A43] hover:text-[#143D28]"
          >
            Đối chiếu bảng giá HTX <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE3D7] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
            <QrCode className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#143D28]">
            Điều phối xe lạnh &amp; Tất toán QR 2 phía
          </h3>
          <p className="text-xs text-stone-600 leading-relaxed">
            Sau khi chốt phiên, Nhà vườn phát hành mã QR bàn giao có thời hạn; đơn vị
            vận chuyển kiểm hàng thực tế tại vườn và xác nhận mã để giải ngân.
          </p>
          <Link
            href="/register"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#1F6A43] hover:text-[#143D28]"
          >
            Đăng ký tài khoản tham gia <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}
