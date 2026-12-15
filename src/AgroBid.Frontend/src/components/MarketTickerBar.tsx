"use client";

import React from "react";
import Link from "next/link";
import { TrendingUp, ArrowRight, ThermometerSnowflake } from "lucide-react";
import { ActiveSession, CropReferencePrice } from "@/lib/api";
import { formatNumber } from "@/lib/format";

interface MarketTickerBarProps {
  sessions: ActiveSession[];
  referencePrices: CropReferencePrice[];
}

interface TickerEntry {
  key: string;
  href: string;
  tag: string;
  tagStyle: string;
  title: string;
  metric: string;
  sub: string;
}

/**
 * Dải nhịp thị trường nông sản chạy ngang.
 * 100% số liệu lấy trực tiếp từ SQL Server (phiên đang mở + bảng giá tham khảo HTX).
 */
export function MarketTickerBar({
  sessions,
  referencePrices,
}: MarketTickerBarProps) {
  const entries: TickerEntry[] = [];

  for (const s of sessions) {
    const unitPrice = Math.round(
      s.currentHighestBid / Math.max(1, s.estimatedWeightKg)
    );
    entries.push({
      key: `session-${s.sessionId}`,
      href: `/auction/${s.sessionId}`,
      tag: "Đang đấu giá",
      tagStyle: "bg-emerald-100 text-[#143D28] border-emerald-200",
      title: s.cropName,
      metric: `~${formatNumber(unitPrice)} đ/kg`,
      sub: `${s.customOrigin || "ĐBSCL"} • ${s.bidCount} lượt`,
    });
  }

  for (const r of referencePrices) {
    entries.push({
      key: `ref-${r.id}`,
      href: "/prices",
      tag: "Giá HTX",
      tagStyle: "bg-stone-100 text-stone-700 border-stone-200",
      title: r.cropName,
      metric: `${formatNumber(r.minPricePerKg)}–${formatNumber(r.maxPricePerKg)} đ/kg`,
      sub: `${r.growingRegion} • ${r.requiredColdTempCelsius}°C`,
    });
  }

  if (entries.length === 0) {
    return null;
  }

  const loopItems = [...entries, ...entries];

  return (
    <section
      aria-label="Nhịp thị trường nông sản ĐBSCL"
      className="bg-white rounded-2xl border border-[#DCE3D7] shadow-2xs overflow-hidden flex items-center"
    >
      <div className="shrink-0 bg-[#143D28] text-white px-4 py-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
        <span className="w-2 h-2 rounded-full bg-emerald-400 live-pulse shrink-0" />
        <TrendingUp className="w-4 h-4 text-emerald-300 hidden sm:block" />
        <span className="whitespace-nowrap">Nhịp giá ĐBSCL</span>
      </div>

      <div className="flex-1 overflow-hidden relative py-2.5">
        <div className="agro-ticker-track flex items-center gap-6 w-max px-4">
          {loopItems.map((item, idx) => (
            <Link
              key={`${item.key}-${idx}`}
              href={item.href}
              className="inline-flex items-center gap-2.5 text-sm whitespace-nowrap group hover:text-[#1F6A43] transition"
            >
              <span
                className={`px-2 py-0.5 rounded-md text-xs font-bold border ${item.tagStyle}`}
              >
                {item.tag}
              </span>
              <span className="font-bold text-[#143D28] group-hover:text-[#1F6A43]">
                {item.title}
              </span>
              <span className="font-extrabold text-[#1F6A43] tabular-nums">
                {item.metric}
              </span>
              <span className="text-xs text-stone-500 inline-flex items-center gap-1">
                {item.sub.includes("°C") && (
                  <ThermometerSnowflake className="w-3.5 h-3.5 text-sky-600" />
                )}
                {item.sub}
              </span>
              <span className="text-stone-300 pl-2" aria-hidden="true">
                •
              </span>
            </Link>
          ))}
        </div>
      </div>

      <Link
        href="/prices"
        className="hidden md:inline-flex shrink-0 items-center gap-1.5 px-4 py-3 border-l border-[#DCE3D7] bg-[#F8FAF6] hover:bg-emerald-50 text-xs font-bold text-[#143D28] whitespace-nowrap transition"
      >
        <span>Bảng giá HTX</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </section>
  );
}
