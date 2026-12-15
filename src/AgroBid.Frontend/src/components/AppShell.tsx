"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "./Navbar";
import { FloatingChatbot } from "./FloatingChatbot";
import { SiteFooter } from "./SiteFooter";

/**
 * Tách biệt hoàn toàn khung hiển thị (Shell):
 * - Các phân hệ nội bộ (/admin/*, /farmer/*, /logistics/*) tự dùng Sidebar Layout riêng, không dùng chung Header Chợ.
 * - Các trang công khai và Thương lái dùng Navbar chợ, Footer chuẩn tổ chức và hộp hỗ trợ trực tuyến.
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
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-20">
        {children}
      </main>
      <SiteFooter />
      <FloatingChatbot />
    </div>
  );
}
