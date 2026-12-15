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
  X,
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
import { SectionHeader } from "@/components/SectionHeader";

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

  // 100% số liệu thật từ SQL Server (tuyệt đối không dùng số liệu giả lập)
  const totalWeightKg = sessions.reduce(
    (sum, s) => sum + (s.estimatedWeightKg || 0),
    0
  );
  const totalBids = sessions.reduce((sum, s) => sum + (s.bidCount || 0), 0);
  const highestCurrentBid = sessions.reduce(
    (max, s) => Math.max(max, s.currentHighestBid || 0),
    0
  );

  // Phiên nổi bật hiển thị bên phải Hero (ưu tiên phiên có giá trị cao nhất đang mở)
  const featuredSession =
    sessions.length > 0
      ? [...sessions].sort((a, b) => b.currentHighestBid - a.currentHighestBid)[0]
      : null;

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

  const featuredImg = featuredSession
    ? featuredSession.uploadedImages && featuredSession.uploadedImages.length > 0
      ? featuredSession.uploadedImages[0]
      : resolveImageUrl(
          featuredSession.boundingBoxImageUrl,
          featuredSession.cropName
        )
    : null;
  const featuredRemSec = featuredSession
    ? Math.max(
        0,
        Math.floor((parseUtcMs(featuredSession.endTimeUtc) - nowMs) / 1000)
      )
    : 0;
  const featuredGrade = featuredSession
    ? gradeLabel(featuredSession.aiGrade)
    : null;

  return (
    <div className="space-y-10 pb-6">
      {/* CỤM 1: HERO BẤT ĐỐI XỨNG (PRODUCEPAY) + DẢI 4 KPI NIỀM TIN (SELINA WAMUCII) */}
      <section className="rounded-2xl overflow-hidden shadow-sm border border-[#143D28]/20 bg-[#143D28] text-white">
        <div className="p-6 sm:p-8 lg:p-10 bg-gradient-to-br from-[#0F3120] via-[#143D28] to-[#1E623E]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Trái: Thông điệp & CTA chính phụ phân cấp rõ ràng */}
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex flex-wrap items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-emerald-100">
                <span className="w-2 h-2 rounded-full bg-emerald-400 live-pulse shrink-0" />
                <span>Sàn Nông Sản HTX ĐBSCL</span>
                <span className="text-white/35">•</span>
                <span className="font-mono tabular-nums text-emerald-50">
                  {formattedClock}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight leading-[1.18]">
                Đấu giá nông sản tươi tại vườn minh bạch theo thời gian thực
              </h1>

              <p className="text-sm sm:text-base text-emerald-50/90 leading-relaxed max-w-2xl">
                Kết nối trực tiếp Nhà vườn, Thương lái và Xe lạnh ĐBSCL. Mọi lô
                hàng đều qua kiểm định ngoại quan AI thị giác sâu, bảo lãnh ký
                quỹ 10% tự động và quyết toán bàn giao QR hai phía.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!user ? (
                  <>
                    <Link
                      href="/register"
                      className="px-6 min-h-[46px] rounded-xl bg-[#E58A1E] hover:bg-[#CC7614] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs btn-tactile"
                    >
                      <span>Đăng ký tham gia giao dịch</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      href="/prices"
                      className="px-5 min-h-[46px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/30 text-white text-sm font-semibold inline-flex items-center justify-center btn-tactile"
                    >
                      Xem bảng giá HTX
                    </Link>
                  </>
                ) : user.role === "Buyer" ? (
                  <>
                    <Link
                      href="/buyer/my-bids"
                      className="px-6 min-h-[46px] rounded-xl bg-[#E58A1E] hover:bg-[#CC7614] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs btn-tactile"
                    >
                      <span>Phiên tôi đang đấu giá</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      href="/buyer/wallet"
                      className="px-5 min-h-[46px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/30 text-white text-sm font-semibold inline-flex items-center justify-center btn-tactile"
                    >
                      Ví tạm giữ 10%
                    </Link>
                  </>
                ) : user.role === "Farmer" ? (
                  <>
                    <Link
                      href="/farmer/create-lot"
                      className="px-6 min-h-[46px] rounded-xl bg-[#E58A1E] hover:bg-[#CC7614] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs btn-tactile"
                    >
                      <span>Đăng lô kiểm định AI</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      href="/farmer/lots"
                      className="px-5 min-h-[46px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/30 text-white text-sm font-semibold inline-flex items-center justify-center btn-tactile"
                    >
                      Lô hàng của tôi
                    </Link>
                  </>
                ) : user.role === "Logistics" ? (
                  <>
                    <Link
                      href="/logistics"
                      className="px-6 min-h-[46px] rounded-xl bg-[#E58A1E] hover:bg-[#CC7614] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs btn-tactile"
                    >
                      <span>Mở danh sách thu gom</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      href="/prices"
                      className="px-5 min-h-[46px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/30 text-white text-sm font-semibold inline-flex items-center justify-center btn-tactile"
                    >
                      Bảng giá HTX
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href="/admin"
                      className="px-6 min-h-[46px] rounded-xl bg-[#E58A1E] hover:bg-[#CC7614] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs btn-tactile"
                    >
                      <span>Vào Cổng Quản trị</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      href="/admin/pending-lots"
                      className="px-5 min-h-[46px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/30 text-white text-sm font-semibold inline-flex items-center justify-center btn-tactile"
                    >
                      Hàng đợi hậu kiểm AI
                    </Link>
                  </>
                )}
              </div>
            </div>

            {/* Phải: Thẻ Phiên Nổi Bật (dữ liệu thật 100% từ SQL Server) */}
            <div className="lg:col-span-5">
              {loading && !featuredSession ? (
                <div className="rounded-2xl bg-white/10 border border-white/15 p-4 space-y-3 animate-pulse">
                  <div className="aspect-[16/10] rounded-xl bg-white/10" />
                  <div className="h-5 w-2/3 rounded bg-white/15" />
                  <div className="h-8 w-full rounded bg-white/10" />
                </div>
              ) : featuredSession && featuredImg && featuredGrade ? (
                <Link
                  href={`/auction/${featuredSession.sessionId}`}
                  className="block rounded-2xl bg-[#0C2619]/85 border border-white/15 overflow-hidden hover:border-emerald-300/60 transition group"
                >
                  <div className="relative aspect-[16/10] bg-stone-900 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={featuredImg}
                      alt={featuredSession.cropName}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          resolveImageUrl(null, featuredSession.cropName);
                      }}
                    />
                    <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 to-transparent" />
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#E58A1E] text-white text-xs font-bold shadow-xs">
                      Phiên nổi bật
                    </span>
                    <span
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-md text-xs font-bold border ${featuredGrade.badgeClass}`}
                    >
                      {featuredGrade.text}
                    </span>
                    <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-base font-extrabold text-white truncate">
                          {featuredSession.cropName}
                        </p>
                        <p className="text-xs text-emerald-100/90 truncate">
                          {formatNumber(featuredSession.estimatedWeightKg)} kg •{" "}
                          {featuredSession.customOrigin || "ĐBSCL"}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-2 bg-[#0C2619]">
                    <div>
                      <span className="text-xs text-emerald-200/80 block">
                        Giá dẫn đầu hiện tại
                      </span>
                      <span className="text-lg font-black text-amber-300 tabular-nums whitespace-nowrap">
                        {formatVnd(featuredSession.currentHighestBid)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-emerald-50 text-xs font-mono font-bold tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-amber-300" />
                        {formatCountdown(featuredRemSec)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-white group-hover:text-amber-300 transition">
                        Xem <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              ) : (
                <div className="rounded-2xl bg-[#0C2619]/75 border border-white/15 p-6 space-y-3">
                  <p className="text-sm font-bold text-emerald-200">
                    Chuẩn vận hành giao dịch nông sản ĐBSCL
                  </p>
                  <ul className="space-y-2.5 text-sm text-emerald-50/90">
                    <li className="flex items-center gap-2.5">
                      <ScanEye className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>Kiểm định ngoại quan AI Deep Vision v3.0</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                      <span>Bảo lãnh cọc 10% tự động &amp; Soft-Close +30s</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <QrCode className="w-4 h-4 text-sky-300 shrink-0" />
                      <span>Bàn giao xe lạnh &amp; đối soát mã QR hai phía</span>
                    </li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Dải 4 KPI niềm tin toàn chiều rộng (Selina Wamucii style — 100% SQL Server) */}
        <div className="bg-[#0C2619] border-t border-white/10 px-6 sm:px-8 lg:px-10 py-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            <div>
              <span className="text-xs font-medium text-emerald-200/80 block">
                Phiên đang mở
              </span>
              <span className="text-lg sm:text-2xl font-black text-white tabular-nums whitespace-nowrap">
                {sessions.length} phiên
              </span>
            </div>
            <div>
              <span className="text-xs font-medium text-emerald-200/80 block">
                Sản lượng chào sàn
              </span>
              <span className="text-lg sm:text-2xl font-black text-white tabular-nums whitespace-nowrap">
                {formatNumber(totalWeightKg)} kg
              </span>
            </div>
            <div>
              <span className="text-xs font-medium text-emerald-200/80 block">
                Lượt trả giá phiên mở
              </span>
              <span className="text-lg sm:text-2xl font-black text-emerald-300 tabular-nums whitespace-nowrap">
                {formatNumber(totalBids)} lượt
              </span>
            </div>
            <div>
              <span className="text-xs font-medium text-emerald-200/80 block">
                Giá lô cao nhất
              </span>
              <span className="text-lg sm:text-2xl font-black text-amber-300 tabular-nums whitespace-nowrap">
                {highestCurrentBid > 0 ? formatVnd(highestCurrentBid) : "—"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* CỤM 2: NHỊP GIÁ THỊ TRƯỜNG ĐBSCL */}
      <MarketTickerBar sessions={sessions} referencePrices={referencePrices} />

      {/* CỤM 3: CHỢ ĐẤU GIÁ TRỰC TIẾP (BRING A TRAILER + RITCHIE BROS. + TRIDGE) */}
      <section className="space-y-5">
        <SectionHeader
          eyebrow="Phiên trực tuyến"
          title="Chợ đấu giá nông sản đang mở"
          count={filtered.length}
          subtitle={
            !user
              ? "Khách có thể xem trực tiếp giá nhảy qua SignalR. Đăng nhập tài khoản Thương lái để tham gia đặt giá."
              : "Theo dõi diễn biến giá theo thời gian thực và vào phòng đấu giá chỉ với một chạm."
          }
          size="lg"
        />

        {/* Thanh lọc 1 hàng thoáng, tìm kiếm rộng chuẩn Ritchie Bros. */}
        <div className="bg-white rounded-2xl border border-[#DCE3D7] p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={`px-4 min-h-[40px] rounded-xl text-sm font-bold transition cursor-pointer btn-tactile ${
                  category === c
                    ? "bg-[#1F6A43] text-white shadow-2xs"
                    : "bg-[#F3F6F1] text-stone-700 hover:bg-emerald-50 hover:text-[#1F6A43]"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="Tìm sầu riêng Ri6, xoài Hòa Lộc, Cai Lậy..."
                className="pl-10 pr-8 min-h-[42px] rounded-xl border border-stone-300 text-sm w-full sm:w-72 focus:border-[#1F6A43] focus:ring-2 focus:ring-[#1F6A43]/15 focus:outline-none"
              />
              {searchKeyword && (
                <button
                  type="button"
                  onClick={() => setSearchKeyword("")}
                  aria-label="Xóa từ khóa"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sắp xếp phiên đấu giá"
              className="px-3.5 min-h-[42px] rounded-xl border border-stone-300 bg-white text-sm font-semibold text-stone-700 focus:border-[#1F6A43] focus:outline-none"
            >
              <option value="ENDING_SOON">Sắp kết thúc</option>
              <option value="PRICE_ASC">Giá thấp đến cao</option>
              <option value="PRICE_DESC">Giá cao đến thấp</option>
            </select>

            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="min-h-[42px] min-w-[42px] px-3 rounded-xl border border-stone-300 hover:bg-stone-50 text-stone-700 inline-flex items-center justify-center cursor-pointer btn-tactile"
              title="Làm mới danh sách"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Lưới thẻ đấu giá: Skeleton Shimmer -> Empty State -> Bring a Trailer 4-Tier Cards */}
        {loading && sessions.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden animate-pulse"
              >
                <div className="aspect-[16/10] bg-stone-200" />
                <div className="p-5 space-y-4">
                  <div className="space-y-2">
                    <div className="h-5 w-3/4 bg-stone-200 rounded" />
                    <div className="h-4 w-1/2 bg-stone-100 rounded" />
                  </div>
                  <div className="h-16 bg-stone-100 rounded-xl" />
                  <div className="h-11 bg-stone-200 rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-stone-300 p-12 text-center space-y-3">
            <Gavel className="w-10 h-10 text-stone-400 mx-auto" />
            <h3 className="text-lg font-bold text-[#143D28]">
              Hiện chưa có lô nông sản nào phù hợp bộ lọc
            </h3>
            <p className="text-sm text-stone-600 max-w-md mx-auto">
              Các phiên mới sẽ hiển thị ngay khi lô hàng hoàn tất kiểm định AI
              và được mở phiên trên sàn.
            </p>
            {(category !== "Tất cả" || searchKeyword.trim() !== "") && (
              <button
                type="button"
                onClick={() => {
                  setCategory("Tất cả");
                  setSearchKeyword("");
                }}
                className="mt-1 px-5 py-2.5 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-sm font-bold cursor-pointer btn-tactile"
              >
                Đặt lại bộ lọc
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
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
              const isCritical = !isSettled && remSec > 0 && remSec <= 60;
              const isUrgent = !isSettled && remSec > 60 && remSec <= 3600;

              return (
                <article
                  key={s.sessionId}
                  className="agro-card-interactive bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden shadow-xs hover:shadow-md hover:border-[#1F6A43] flex flex-col group"
                >
                  {/* Tầng 1: Ảnh sạch + tối đa 2 nhãn góc trên */}
                  <div className="relative aspect-[16/10] bg-stone-100 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img}
                      alt={s.cropName}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          resolveImageUrl(null, s.cropName);
                      }}
                    />
                    <span
                      className={`absolute top-3 left-3 px-2.5 py-1 rounded-md text-xs font-bold text-white inline-flex items-center gap-1.5 shadow-2xs ${
                        isSettled ? "bg-stone-700" : "bg-[#1F6A43]"
                      }`}
                    >
                      {!isSettled && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 live-pulse" />
                      )}
                      {isSettled ? "Đã chốt phiên" : "Đang đấu giá"}
                    </span>
                    <span
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-md text-xs font-bold border shadow-2xs ${g.badgeClass}`}
                    >
                      {g.text}
                    </span>
                  </div>

                  {/* Tầng 2–4: Thông tin gọn 4 tầng chuẩn Bring a Trailer */}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    {/* Tầng 2: Tên giống quả + 1 dòng tóm tắt */}
                    <div className="space-y-1.5">
                      <h3 className="text-lg font-extrabold text-[#143D28] leading-snug line-clamp-1 group-hover:text-[#1F6A43] transition">
                        {s.cropName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-stone-800">
                          <Scale className="w-4 h-4 text-[#1F6A43]" />
                          {formatNumber(s.estimatedWeightKg)} kg
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-4 h-4 text-stone-400" />
                          {s.customOrigin || "ĐBSCL"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-sky-700 font-medium">
                          <ThermometerSnowflake className="w-4 h-4" />
                          {s.requiredColdTempCelsius ?? 12.5}°C
                        </span>
                      </div>
                    </div>

                    {/* Tầng 3: Viên nang Giá hiện tại & Đồng hồ đếm ngược (chống đụng nhau nhờ flex-wrap) */}
                    <div className="rounded-xl bg-[#F6F8F4] border border-[#E3EAE0] p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-medium text-stone-500 block">
                          Giá hiện tại
                        </span>
                        <span className="text-lg sm:text-xl font-black text-[#1F6A43] tabular-nums whitespace-nowrap block">
                          {formatVnd(s.currentHighestBid)}
                        </span>
                        <span className="text-xs font-medium text-stone-600 tabular-nums">
                          ~{formatNumber(unitPrice)} đ/kg • {s.bidCount} lượt
                        </span>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 text-sm font-mono font-bold px-3 py-1.5 rounded-lg border tabular-nums whitespace-nowrap shrink-0 ${
                          isCritical
                            ? "bg-rose-600 text-white border-rose-600 urgency-pulse"
                            : isUrgent
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-white text-[#143D28] border-[#DCE3D7]"
                        }`}
                      >
                        <Clock className="w-4 h-4" />
                        {isSettled ? "00:00:00" : formatCountdown(remSec)}
                      </span>
                    </div>

                    {/* Tầng 4: Nút hành động chính */}
                    <Link
                      href={`/auction/${s.sessionId}`}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-sm font-bold flex items-center justify-center gap-2 btn-tactile"
                    >
                      <span>
                        {user?.role === "Buyer"
                          ? "Vào phòng đấu giá"
                          : "Theo dõi phiên đấu giá"}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* CỤM 4: THÔNG BÁO PHIÊN, MÙA VỤ & TIN BÁO CHÍ (GỌN TRONG 1 KHỐI 2 TAB) */}
      <AgriNewsAndBulletins
        sessions={sessions}
        referencePrices={referencePrices}
      />

      {/* CỤM 5: 3 TRỤ CỘT QUY CHUẨN VẬN HÀNH SÀN */}
      <section className="space-y-4">
        <SectionHeader
          eyebrow="Tiêu chuẩn giao dịch"
          title="Quy trình bảo đảm chất lượng & dòng tiền"
          size="md"
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
              <ScanEye className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-[#143D28]">
              Kiểm định ngoại quan AI 2 tầng
            </h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Mọi lô trái cây đi qua AI thị giác sâu chấm độ đồng đều, tỷ lệ lỗi
              và được Quản trị viên hậu kiểm trước khi mở phiên.
            </p>
            <Link
              href="/guide"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1F6A43] hover:text-[#143D28]"
            >
              Xem tiêu chuẩn phân hạng <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-[#143D28]">
              Khớp lệnh SignalR &amp; Cọc 10%
            </h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Giá nhảy trực tiếp theo thời gian thực, ẩn danh mã thương lái và
              tự động hoàn cọc 10% ngay khi có người vượt giá.
            </p>
            <Link
              href="/prices"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1F6A43] hover:text-[#143D28]"
            >
              Đối chiếu bảng giá HTX <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-[#143D28]">
              Xe lạnh &amp; Tất toán QR hai phía
            </h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Nhà vườn cấp mã QR bàn giao có thời hạn; đơn vị vận chuyển kiểm
              đếm tại vườn và đối soát mã để giải ngân minh bạch.
            </p>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1F6A43] hover:text-[#143D28]"
            >
              Đăng ký tài khoản tham gia <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
