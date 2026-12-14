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
  CalendarClock,
  ArrowUpRight,
  WifiOff,
  Sprout,
} from "lucide-react";
import { ActiveSession, CropReferencePrice } from "@/lib/api";
import { formatDateTime, formatNumber, gradeLabel } from "@/lib/format";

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
 * Khối Thông báo nông sản sàn & Tin tức báo chí trực tiếp.
 * Tham khảo bố cục biên tập minh bạch của eNAM (What's New), Royal FloraHolland (Sector News) và Toyosu Market (Quy chuẩn giao dịch).
 */
export function AgriNewsAndBulletins({
  sessions,
  referencePrices,
}: AgriNewsAndBulletinsProps) {
  const [bulletinTab, setBulletinTab] = useState<"FLOOR" | "SEASONAL">("FLOOR");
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
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Cột trái: Thông báo nông sản & khuyến cáo mùa vụ (dữ liệu thật từ SQL Server) */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-[#DCE3D7] shadow-xs overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-[#DCE3D7] bg-[#F8FAF6] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#1F6A43] text-white flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-black text-[#143D28] uppercase tracking-wide">
                Thông Báo Nông Sản &amp; Sàn
              </h2>
              <p className="text-[11px] text-stone-500">
                Cập nhật trực tiếp từ hệ thống điều phối HTX ĐBSCL
              </p>
            </div>
          </div>
        </div>

        {/* Thanh chuyển tab Thông báo phiên / Mùa vụ & Chuỗi lạnh */}
        <div className="px-4 pt-3 pb-2 border-b border-stone-100 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setBulletinTab("FLOOR")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              bulletinTab === "FLOOR"
                ? "bg-[#143D28] text-white"
                : "bg-stone-100 text-stone-600 hover:bg-emerald-50 hover:text-[#143D28]"
            }`}
          >
            Thông báo mở phiên ({sessions.length})
          </button>
          <button
            type="button"
            onClick={() => setBulletinTab("SEASONAL")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              bulletinTab === "SEASONAL"
                ? "bg-[#143D28] text-white"
                : "bg-stone-100 text-stone-600 hover:bg-emerald-50 hover:text-[#143D28]"
            }`}
          >
            Mùa vụ &amp; Chuỗi lạnh ({referencePrices.length})
          </button>
        </div>

        <div className="p-4 space-y-3">
          {bulletinTab === "FLOOR" ? (
            <>
              {/* Thông báo quy chuẩn vận hành cố định của sàn */}
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#143D28] bg-white px-2 py-0.5 rounded border border-emerald-200">
                    <ShieldCheck className="w-3 h-3 text-[#1F6A43]" />
                    Thông báo điều hành
                  </span>
                  <span className="text-[10px] font-semibold text-stone-500">
                    Áp dụng toàn sàn
                  </span>
                </div>
                <p className="text-xs font-bold text-[#143D28]">
                  Cơ chế bảo vệ phiên: Ký quỹ 10% tự động &amp; Gia hạn Soft-Close +30 giây
                </p>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  Mọi lượt đặt giá hợp lệ trong 15 giây cuối tự động gia hạn thêm 30 giây.
                  Thương lái tham gia được ẩn danh dạng{" "}
                  <span className="font-mono font-semibold text-[#143D28]">TL-***XXXX</span>{" "}
                  trong suốt thời gian mở phiên.
                </p>
              </div>

              {/* Thông báo các lô nông sản thực tế vừa hậu kiểm & đang mở phiên */}
              {sessions.length > 0 ? (
                <div className="divide-y divide-stone-100 border border-stone-200/80 rounded-xl overflow-hidden">
                  {sessions.slice(0, 4).map((s) => {
                    const g = gradeLabel(s.aiGrade);
                    return (
                      <Link
                        key={s.sessionId}
                        href={`/auction/${s.sessionId}`}
                        className="block p-3.5 hover:bg-[#F8FAF6] transition group"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#1F6A43] text-white">
                                ĐÃ HẬU KIỂM AI
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${g.badgeClass}`}
                              >
                                {g.text}
                              </span>
                            </div>
                            <p className="text-xs font-bold text-[#143D28] group-hover:text-[#1F6A43] truncate">
                              Mở phiên lô {s.cropName} ({formatNumber(s.estimatedWeightKg)} kg)
                            </p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-stone-500">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-stone-400" />
                                {s.customOrigin || "ĐBSCL"}
                              </span>
                              <span className="inline-flex items-center gap-1 text-sky-700">
                                <ThermometerSnowflake className="w-3 h-3" />
                                {s.requiredColdTempCelsius ?? 12.5}°C
                              </span>
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-stone-400 group-hover:text-[#1F6A43] shrink-0 mt-0.5" />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-stone-500 text-center py-6 bg-stone-50 rounded-xl border border-dashed border-stone-200">
                  Chưa có thông báo phiên mới từ máy chủ.
                </p>
              )}
            </>
          ) : (
            <div className="space-y-2.5 max-h-[370px] overflow-y-auto pr-1">
              {referencePrices.length > 0 ? (
                referencePrices.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-stone-200/80 p-3.5 hover:border-emerald-300 transition space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-[#143D28] flex items-center gap-1.5">
                          <Sprout className="w-3.5 h-3.5 text-[#1F6A43]" />
                          {r.cropName}
                        </h3>
                        <p className="text-[11px] text-stone-500">
                          {r.growingRegion} • {r.cooperativeSource}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-bold whitespace-nowrap shrink-0">
                        <ThermometerSnowflake className="w-3 h-3" />
                        {r.requiredColdTempCelsius}°C
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-600 leading-relaxed">
                      <strong className="text-stone-700">Mùa vụ:</strong>{" "}
                      {r.harvestSeasonInfo}
                    </p>
                    <div className="flex items-center justify-between pt-1 text-[11px]">
                      <span className="text-stone-500 truncate max-w-[60%]">
                        {r.qualitySpec}
                      </span>
                      <span className="font-bold text-[#1F6A43] whitespace-nowrap tabular-nums">
                        {formatNumber(r.minPricePerKg)} – {formatNumber(r.maxPricePerKg)} đ/kg
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-stone-500 text-center py-6">
                  Đang tải khuyến cáo mùa vụ từ bảng giá HTX...
                </p>
              )}
            </div>
          )}

          <div className="pt-1 flex items-center justify-between text-[11px]">
            <Link
              href="/guide"
              className="font-bold text-[#1F6A43] hover:text-[#143D28] inline-flex items-center gap-1"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              Xem quy chế &amp; tiêu chuẩn phân hạng
            </Link>
            <Link
              href="/prices"
              className="font-semibold text-stone-500 hover:text-[#143D28]"
            >
              Bảng giá đầy đủ →
            </Link>
          </div>
        </div>
      </div>

      {/* Cột phải: Tin tức nông sản trực tiếp từ cơ quan báo chí chính thống (RSS thật) */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-[#DCE3D7] shadow-xs overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-[#DCE3D7] bg-[#F8FAF6] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#143D28] text-white flex items-center justify-center shrink-0">
              <Newspaper className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-black text-[#143D28] uppercase tracking-wide flex items-center gap-2">
                Tin Tức Nông Sản Từ Báo Chí
                {isLiveFeed && !newsLoading && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-[#143D28] text-[10px] font-bold normal-case">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#1F6A43]" />
                    RSS Trực tiếp
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-stone-500">
                Tổng hợp tự động từ Báo Nông nghiệp &amp; Môi trường, Báo Dân Việt và VnExpress
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchPressNews(true)}
            disabled={newsLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-[11px] font-bold text-stone-700 cursor-pointer disabled:opacity-60"
            title="Cập nhật bản tin báo chí mới nhất"
          >
            <RefreshCw className={`w-3 h-3 ${newsLoading ? "animate-spin" : ""}`} />
            <span>Cập nhật</span>
          </button>
        </div>

        {/* Bộ lọc nguồn báo chí */}
        {sources.length > 0 && (
          <div className="px-5 pt-3 pb-2 border-b border-stone-100 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSource("ALL")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                selectedSource === "ALL"
                  ? "bg-[#1F6A43] text-white"
                  : "bg-stone-100 text-stone-600 hover:bg-emerald-50 hover:text-[#143D28]"
              }`}
            >
              Tất cả nguồn ({news.length})
            </button>
            {sources.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSelectedSource(src)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  selectedSource === src
                    ? "bg-[#1F6A43] text-white"
                    : "bg-stone-100 text-stone-600 hover:bg-emerald-50 hover:text-[#143D28]"
                }`}
              >
                {src}
              </button>
            ))}
          </div>
        )}

        <div className="p-5 space-y-4">
          {newsLoading ? (
            <div className="space-y-4 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-5 h-36 bg-stone-200 rounded-xl" />
                <div className="sm:col-span-7 space-y-2.5 py-1">
                  <div className="h-3 w-32 bg-stone-200 rounded" />
                  <div className="h-4 w-full bg-stone-200 rounded" />
                  <div className="h-4 w-5/6 bg-stone-200 rounded" />
                  <div className="h-3 w-full bg-stone-100 rounded" />
                </div>
              </div>
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 bg-stone-100 rounded-lg" />
              ))}
            </div>
          ) : !leadArticle ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-8 text-center space-y-2">
              <WifiOff className="w-7 h-7 text-stone-400 mx-auto" />
              <p className="text-xs font-bold text-stone-700">
                Hiện không thể đồng bộ bản tin báo chí trực tuyến
              </p>
              <p className="text-[11px] text-stone-500 max-w-md mx-auto">
                Hệ thống đang ở chế độ mạng cục bộ hoặc cổng RSS báo chí tạm gián đoạn.
                Bản tin sẽ tự động hiển thị lại ngay khi có kết nối Internet.
              </p>
              <button
                type="button"
                onClick={() => fetchPressNews(true)}
                className="mt-2 px-3.5 py-1.5 rounded-lg bg-[#1F6A43] text-white text-xs font-bold cursor-pointer"
              >
                Thử kết nối lại
              </button>
            </div>
          ) : (
            <>
              {/* Bài tiêu điểm nổi bật */}
              <a
                href={leadArticle.link}
                target="_blank"
                rel="noopener noreferrer"
                className="grid grid-cols-1 sm:grid-cols-12 gap-4 p-3.5 rounded-xl border border-[#DCE3D7] bg-[#FAFCF9] hover:border-[#1F6A43] hover:shadow-xs transition group"
              >
                <div className="sm:col-span-5 h-40 sm:h-full min-h-[144px] rounded-lg overflow-hidden bg-stone-200 relative">
                  {leadArticle.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={leadArticle.imageUrl}
                      alt={leadArticle.title}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-300"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-emerald-950/10 text-[#143D28]">
                      <Newspaper className="w-8 h-8 opacity-40" />
                    </div>
                  )}
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-[#143D28]/90 text-white text-[10px] font-bold">
                    {leadArticle.category}
                  </span>
                </div>

                <div className="sm:col-span-7 flex flex-col justify-between space-y-2">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-bold text-[#1F6A43]">
                        {leadArticle.source}
                      </span>
                      <span className="text-stone-300">•</span>
                      <span className="text-stone-500">
                        {formatNewsTime(leadArticle.publishedAt)}
                      </span>
                    </div>
                    <h3 className="text-sm md:text-base font-bold text-[#143D28] group-hover:text-[#1F6A43] leading-snug line-clamp-2">
                      {leadArticle.title}
                    </h3>
                    {leadArticle.summary && (
                      <p className="text-xs text-stone-600 leading-relaxed line-clamp-3">
                        {leadArticle.summary}
                      </p>
                    )}
                  </div>

                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1F6A43] pt-1">
                    <span>Đọc bài gốc tại {leadArticle.sourceDomain}</span>
                    <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </a>

              {/* Danh sách tin mới tiếp theo */}
              {secondaryArticles.length > 0 && (
                <div className="divide-y divide-stone-100">
                  {secondaryArticles.map((article, idx) => (
                    <a
                      key={`${article.id}-${idx}`}
                      href={article.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-3 first:pt-1 last:pb-0 flex items-start justify-between gap-3 group"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                            {article.source}
                          </span>
                          <span className="text-stone-400">
                            {formatNewsTime(article.publishedAt)}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-stone-800 group-hover:text-[#1F6A43] leading-snug line-clamp-2">
                          {article.title}
                        </h4>
                      </div>

                      {article.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={article.imageUrl}
                          alt=""
                          className="w-16 h-12 rounded-lg object-cover shrink-0 bg-stone-100 border border-stone-200"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <ExternalLink className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#1F6A43] shrink-0 mt-1" />
                      )}
                    </a>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-[10px] text-stone-500">
                <span>
                  Nguồn RSS chính thống: Báo Nông nghiệp &amp; Môi trường, Báo Dân Việt, VnExpress.
                </span>
                {fetchedAt && (
                  <span>Đồng bộ lúc {formatDateTime(fetchedAt)}</span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
