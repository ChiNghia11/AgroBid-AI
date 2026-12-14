"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "./Navbar";
import { FloatingChatbot } from "./FloatingChatbot";

/**
 * Tách biệt hoàn toàn khung hiển thị (Shell):
 * - Các phân hệ nội bộ (/admin/*, /farmer/*, /logistics/*) tự dùng Sidebar Layout riêng, không dùng chung Header Chợ.
 * - Các trang công khai và Thương lái dùng Navbar chợ, Footer và hộp hỗ trợ trực tuyến.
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
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-7">
        {children}
      </main>
      <footer className="border-t border-[#DCE3D7] bg-white mt-14 py-6 px-4 text-xs text-stone-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <span>
            © 2026 <strong className="text-[#143D28]">AgroBid</strong> — Sàn đấu
            giá nông sản ngắn hạn &amp; điều phối chuỗi cung ứng lạnh ĐBSCL
          </span>
          <span>
            Hỗ trợ vận hành: <strong>Trung tâm Điều phối Sàn AgroBid ĐBSCL</strong>{" "}
            (Hỗ trợ trực tuyến 24/7)
          </span>
        </div>
      </footer>
      <FloatingChatbot />
    </div>
  );
}
