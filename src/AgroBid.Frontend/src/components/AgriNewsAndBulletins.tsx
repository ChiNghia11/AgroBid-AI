"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Newspaper,
  Bell,
  ExternalLink,
  RefreshCw,
  ThermometerSnowflake,
  MapPin,
  ShieldCheck,
  ArrowUpRight,
  WifiOff,
  Sprout,
  ArrowRight,
} from "lucide-react";
import { ActiveSession, CropReferencePrice } from "@/lib/api";
import { formatDateTime, formatNumber, gradeLabel } from "@/lib/format";
import { SectionHeader } from "@/components/SectionHeader";

interface AgriNewsItem {
  id: string;
  title: string;
  summary: string;
  link: string;
  imageUrl: string | null;
  source: string;
  sourceDomain: string;
  category: string;
  publishedAt: string;
}

interface AgriNewsResponse {
  items: AgriNewsItem[];
  fetchedAt: string;
  live: boolean;
  sources: string[];
}

interface AgriNewsAndBulletinsProps {
  sessions: ActiveSession[];
  referencePrices: CropReferencePrice[];
}

function formatNewsTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin >= 0 && diffMin < 60) {
    return `${Math.max(1, diffMin)} phút trước`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours >= 1 && diffHours < 24) {
    return `${diffHours} giờ trước`;
  }
  return formatDateTime(iso);
}

/**
 * Khối Thông tin thị trường 2 Tab (gọn mắt, dễ đọc chuẩn Tridge / FloraHolland).
 * - Tab 1: Thông báo mở phiên & Bảng giá mùa vụ HTX (100% SQL Server)
 * - Tab 2: Tin tức báo chí nông sản trực tiếp (RSS thật)
 * Dùng CSS hidden/block để chuyển tab tức thì không mất state nguồn lọc.
 */
export function AgriNewsAndBulletins({
  sessions,
  referencePrices,
}: AgriNewsAndBulletinsProps) {
  const [activeTab, setActiveTab] = useState<"MARKET" | "PRESS">("MARKET");
  const [news, setNews] = useState<AgriNewsItem[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [selectedSource, setSelectedSource] = useState<string>("ALL");
  const [newsLoading, setNewsLoading] = useState<boolean>(true);
  const [isLiveFeed, setIsLiveFeed] = useState<boolean>(true);
  const [fetchedAt, setFetchedAt] = useState<string>("");

  const fetchPressNews = useCallback(async (force = false) => {
    setNewsLoading(true);
    try {
      const res = await fetch(force ? "/api/agri-news?force=1" : "/api/agri-news", {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("RSS_FETCH_FAILED");
      const data = (await res.json()) as AgriNewsResponse;
      setNews(data.items || []);
      setSources(data.sources || []);
      setIsLiveFeed(Boolean(data.live));
      setFetchedAt(data.fetchedAt || "");
    } catch {
      setIsLiveFeed(false);
    } finally {
      setNewsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPressNews(false);
  }, [fetchPressNews]);

  const filteredNews =
    selectedSource === "ALL"
      ? news
      : news.filter((item) => item.source === selectedSource);

  const leadArticle = filteredNews[0] || null;
  const secondaryArticles = filteredNews.slice(1, 5);

  return (
    <section className="space-y-4">
      <SectionHeader
        eyebrow="Dữ liệu & Bản tin ĐBSCL"
        title="Thông báo phiên, Mùa vụ & Tin báo chí"
        subtitle="Tổng hợp trực tiếp từ dữ liệu điều phối sàn HTX và nguồn RSS báo chí nông nghiệp chính thống."
        action={
          <div className="inline-flex rounded-xl bg-white border border-[#DCE3D7] p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab("MARKET")}
              className={`px-4 py-2 rounded-lg text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer ${
                activeTab === "MARKET"
                  ? "bg-[#143D28] text-white shadow-2xs"
                  : "text-stone-600 hover:text-[#143D28] hover:bg-stone-50"
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>Thông báo &amp; Mùa vụ</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("PRESS")}
              className={`px-4 py-2 rounded-lg text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer ${
                activeTab === "PRESS"
                  ? "bg-[#143D28] text-white shadow-2xs"
                  : "text-stone-600 hover:text-[#143D28] hover:bg-stone-50"
              }`}
            >
              <Newspaper className="w-4 h-4" />
              <span>Tin báo chí</span>
              {isLiveFeed && news.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold tabular-nums">
                  {news.length}
                </span>
              )}
            </button>
          </div>
        }
      />

      <div className="bg-white rounded-2xl border border-[#DCE3D7] shadow-xs overflow-hidden">
        {/* TAB 1: THÔNG BÁO PHIÊN & GIÁ MÙA VỤ HTX */}
        <div className={activeTab === "MARKET" ? "block p-5 sm:p-6" : "hidden"}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Cột trái: Thông báo điều hành & Lô vừa mở phiên */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#143D28] bg-white px-2.5 py-1 rounded-md border border-emerald-200">
                    <ShieldCheck className="w-4 h-4 text-[#1F6A43]" />
                    Quy chuẩn bảo vệ phiên
                  </span>
                  <span className="text-xs font-semibold text-stone-500">
                    Toàn sàn
                  </span>
                </div>
                <p className="text-sm font-bold text-[#143D28]">
                  Ký quỹ 10% tự động &amp; Gia hạn Soft-Close +30 giây
                </p>
                <p className="text-sm text-stone-600 leading-relaxed">
                  Lượt đặt giá hợp lệ trong 15 giây cuối tự động cộng thêm 30 giây.
                  Thương lái được ẩn danh dạng{" "}
                  <span className="font-mono font-bold text-[#143D28]">TL-***XXXX</span>{" "}
                  trong suốt phiên mở.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#143D28]">
                    Lô nông sản vừa hậu kiểm mở phiên ({sessions.length})
                  </h3>
                  <Link
                    href="/guide"
                    className="text-xs font-bold text-[#1F6A43] hover:underline"
                  >
                    Quy chế sàn →
                  </Link>
                </div>

                {sessions.length > 0 ? (
                  <div className="divide-y divide-stone-100 border border-[#DCE3D7] rounded-xl overflow-hidden">
                    {sessions.slice(0, 4).map((s) => {
                      const g = gradeLabel(s.aiGrade);
                      return (
                        <Link
                          key={s.sessionId}
                          href={`/auction/${s.sessionId}`}
                          className="flex items-center justify-between gap-3 p-3.5 hover:bg-[#F8FAF6] transition group"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md text-xs font-bold border ${g.badgeClass}`}
                              >
                                {g.text}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-[#143D28] group-hover:text-[#1F6A43] truncate">
                              {s.cropName} • {formatNumber(s.estimatedWeightKg)} kg
                            </p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-stone-400" />
                                {s.customOrigin || "ĐBSCL"}
                              </span>
                              <span className="inline-flex items-center gap-1 text-sky-700 font-medium">
                                <ThermometerSnowflake className="w-3.5 h-3.5" />
                                {s.requiredColdTempCelsius ?? 12.5}°C
                              </span>
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-stone-400 group-hover:text-[#1F6A43] shrink-0" />
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-stone-500 text-center py-6 bg-stone-50 rounded-xl border border-dashed border-stone-200">
                    Chưa có phiên mới được mở từ máy chủ.
                  </p>
                )}
              </div>
            </div>

            {/* Cột phải: Bảng tham chiếu mùa vụ & Chuỗi lạnh HTX */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#143D28]">
                  Khung giá tham khảo &amp; Chuẩn chuỗi lạnh HTX ({referencePrices.length})
                </h3>
                <Link
                  href="/prices"
                  className="inline-flex items-center gap-1 text-sm font-bold text-[#1F6A43] hover:text-[#143D28]"
                >
                  <span>Xem bảng giá đầy đủ</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              {referencePrices.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {referencePrices.slice(0, 6).map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-[#DCE3D7] bg-[#FAFCF9] p-4 hover:border-[#1F6A43] transition flex flex-col justify-between space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-[#143D28] flex items-center gap-1.5">
                            <Sprout className="w-4 h-4 text-[#1F6A43] shrink-0" />
                            <span className="truncate">{r.cropName}</span>
                          </h4>
                          <p className="text-xs text-stone-500 mt-0.5 truncate">
                            {r.growingRegion}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold whitespace-nowrap shrink-0">
                          <ThermometerSnowflake className="w-3.5 h-3.5" />
                          {r.requiredColdTempCelsius}°C
                        </span>
                      </div>

                      <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed">
                        {r.harvestSeasonInfo}
                      </p>

                      <div className="pt-2 border-t border-stone-200/70 flex items-center justify-between gap-2">
                        <span className="text-xs text-stone-500 truncate">
                          {r.cooperativeSource}
                        </span>
                        <span className="text-sm font-extrabold text-[#1F6A43] whitespace-nowrap tabular-nums">
                          {formatNumber(r.minPricePerKg)}–{formatNumber(r.maxPricePerKg)} đ/kg
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-pulse">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-32 rounded-xl bg-stone-100" />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* TAB 2: TIN TỨC NÔNG SẢN TỪ BÁO CHÍ (RSS THẬT) */}
        <div className={activeTab === "PRESS" ? "block p-5 sm:p-6 space-y-5" : "hidden"}>
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedSource("ALL")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  selectedSource === "ALL"
                    ? "bg-[#1F6A43] text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-emerald-50 hover:text-[#143D28]"
                }`}
              >
                Tất cả nguồn ({news.length})
              </button>
              {sources.map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSelectedSource(src)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    selectedSource === src
                      ? "bg-[#1F6A43] text-white"
                      : "bg-stone-100 text-stone-700 hover:bg-emerald-50 hover:text-[#143D28]"
                  }`}
                >
                  {src}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              {fetchedAt && (
                <span className="text-xs text-stone-500 hidden sm:inline">
                  Đồng bộ lúc {formatDateTime(fetchedAt)}
                </span>
              )}
              <button
                type="button"
                onClick={() => fetchPressNews(true)}
                disabled={newsLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-xs font-bold text-stone-700 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${newsLoading ? "animate-spin" : ""}`} />
                <span>Cập nhật tin</span>
              </button>
            </div>
          </div>

          {newsLoading ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
              <div className="lg:col-span-6 h-64 bg-stone-100 rounded-xl" />
              <div className="lg:col-span-6 space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-14 bg-stone-100 rounded-xl" />
                ))}
              </div>
            </div>
          ) : !leadArticle ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-10 text-center space-y-3">
              <WifiOff className="w-8 h-8 text-stone-400 mx-auto" />
              <p className="text-sm font-bold text-stone-700">
                Hiện không thể đồng bộ bản tin báo chí trực tuyến
              </p>
              <p className="text-sm text-stone-500 max-w-md mx-auto">
                Hệ thống đang ở chế độ mạng cục bộ hoặc cổng RSS tạm gián đoạn.
              </p>
              <button
                type="button"
                onClick={() => fetchPressNews(true)}
                className="px-4 py-2 rounded-xl bg-[#1F6A43] text-white text-sm font-bold cursor-pointer"
              >
                Thử kết nối lại
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Bài tiêu điểm nổi bật */}
              <a
                href={leadArticle.link}
                target="_blank"
                rel="noopener noreferrer"
                className="lg:col-span-6 rounded-xl border border-[#DCE3D7] bg-[#FAFCF9] hover:border-[#1F6A43] overflow-hidden flex flex-col transition group"
              >
                <div className="h-52 bg-stone-200 relative overflow-hidden">
                  {leadArticle.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={leadArticle.imageUrl}
                      alt={leadArticle.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-emerald-950/10 text-[#143D28]">
                      <Newspaper className="w-9 h-9 opacity-40" />
                    </div>
                  )}
                  <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-[#143D28]/90 text-white text-xs font-bold">
                    {leadArticle.category}
                  </span>
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-[#1F6A43]">
                      {leadArticle.source}
                    </span>
                    <span className="text-stone-300">•</span>
                    <span className="text-stone-500">
                      {formatNewsTime(leadArticle.publishedAt)}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#143D28] group-hover:text-[#1F6A43] leading-snug line-clamp-2">
                    {leadArticle.title}
                  </h3>
                  {leadArticle.summary && (
                    <p className="text-sm text-stone-600 leading-relaxed line-clamp-3">
                      {leadArticle.summary}
                    </p>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1F6A43] pt-1">
                    <span>Đọc bài gốc tại {leadArticle.sourceDomain}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </span>
                </div>
              </a>

              {/* 4 tin phụ rõ ràng, chữ 14px */}
              <div className="lg:col-span-6 divide-y divide-stone-100 border border-[#DCE3D7] rounded-xl px-4">
                {secondaryArticles.map((article, idx) => (
                  <a
                    key={`${article.id}-${idx}`}
                    href={article.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-4 flex items-start justify-between gap-4 group"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                          {article.source}
                        </span>
                        <span className="text-stone-500">
                          {formatNewsTime(article.publishedAt)}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-stone-800 group-hover:text-[#1F6A43] leading-snug line-clamp-2">
                        {article.title}
                      </h4>
                    </div>

                    {article.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={article.imageUrl}
                        alt=""
                        className="w-20 h-14 rounded-lg object-cover shrink-0 bg-stone-100 border border-stone-200"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    ) : (
                      <ExternalLink className="w-4 h-4 text-stone-400 group-hover:text-[#1F6A43] shrink-0 mt-1" />
                    )}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
