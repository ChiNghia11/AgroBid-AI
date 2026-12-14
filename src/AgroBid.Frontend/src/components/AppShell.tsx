"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, ThermometerSnowflake, Clock } from "lucide-react";
import { Navbar } from "./Navbar";
import { FloatingChatbot } from "./FloatingChatbot";
import { SiteFooter } from "./SiteFooter";

/**
 * Tách biệt hoàn toàn khung hiển thị (Shell):
 * - Các phân hệ nội bộ (/admin/*, /farmer/*, /logistics/*) tự dùng Sidebar Layout riêng, không dùng chung Header Chợ.
 * - Các trang công khai và Thương lái dùng thanh thông tin sàn (kiểu eNAM/FloraHolland), Navbar chợ, Footer chuẩn tổ chức và hộp hỗ trợ trực tuyến.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";

  const isDedicatedPortal =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/farmer") ||
    pathname.startsWith("/logistics");

  if (isDedicatedPortal) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Thanh tiện ích đầu trang chuẩn sàn giao dịch (eNAM / Royal FloraHolland) */}
      <div className="bg-[#113120] text-emerald-100/90 border-b border-emerald-900/70 text-[11px]">
        <div className="max-w-7xl mx-auto px-4 py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <span className="font-semibold text-white truncate">
              Sàn Giao Dịch Nông Sản Trực Tuyến HTX ĐBSCL
            </span>
            <span className="hidden lg:inline text-emerald-300/70">•</span>
            <span className="hidden lg:inline-flex items-center gap-1 text-emerald-200/85">
              <Clock className="w-3 h-3 text-emerald-300" />
              Mở phiên liên tục 24/7
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-3 text-emerald-200/90 shrink-0">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <ShieldCheck className="w-3 h-3 text-emerald-300" />
              Ký quỹ 10% (Sandbox)
            </span>
            <span className="text-emerald-400/40">|</span>
            <span className="hidden md:inline-flex items-center gap-1 whitespace-nowrap">
              <ThermometerSnowflake className="w-3 h-3 text-sky-300" />
              Chuỗi lạnh 10–14°C
            </span>
            <span className="hidden md:inline text-emerald-400/40">|</span>
            <Link
              href="/prices"
              className="hover:text-white font-semibold whitespace-nowrap transition"
            >
              Bảng giá HTX
            </Link>
            <Link
              href="/guide"
              className="hover:text-white font-semibold whitespace-nowrap transition"
            >
              Quy chế sàn
            </Link>
          </div>
        </div>
      </div>

      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-7">
        {children}
      </main>
      <SiteFooter />
      <FloatingChatbot />
    </div>
  );
}
