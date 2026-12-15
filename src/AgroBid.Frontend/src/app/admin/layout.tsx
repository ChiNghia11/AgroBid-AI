"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Leaf,
  LayoutDashboard,
  ClipboardCheck,
  Gavel,
  Banknote,
  TrendingUp,
  Users,
  MessageSquare,
  SlidersHorizontal,
  ExternalLink,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { useAuth } from "@/lib/auth-context";

const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "Tổng quan hệ thống", icon: LayoutDashboard, exact: true },
  { href: "/admin/pending-lots", label: "Hậu kiểm định lô hàng", icon: ClipboardCheck },
  { href: "/admin/sessions", label: "Giám sát phiên đấu giá", icon: Gavel },
  { href: "/admin/withdrawals", label: "Duyệt lệnh rút tiền", icon: Banknote },
  { href: "/admin/reference-prices", label: "Bảng giá tham khảo", icon: TrendingUp },
  { href: "/admin/users", label: "Quản lý tài khoản", icon: Users },
  { href: "/admin/support", label: "Hỗ trợ trực tuyến", icon: MessageSquare },
  { href: "/admin/configs", label: "Cấu hình hệ thống", icon: SlidersHorizontal },
];

export default function AdminPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/admin";
  const router = useRouter();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  function handleLogout() {
    logout();
    router.push("/login");
  }

  return (
    <RoleGuard allowedRoles={["Admin"]}>
      <div className="min-h-screen flex bg-[#F6F8F4] text-stone-900">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#143D28] text-white border-r border-emerald-950">
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-white/10">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
              <Leaf className="w-4 h-4 text-emerald-200" />
            </div>
            <div className="leading-tight">
              <span className="font-black text-base tracking-tight block">
                AgroBid Quản trị
              </span>
              <span className="text-xs text-emerald-200/85 block">
                Hệ thống vận hành sàn
              </span>
            </div>
          </div>

          <nav className="flex-1 p-3.5 space-y-1.5 overflow-y-auto">
            {ADMIN_NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
              const active = exact ? pathname === href : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold transition ${
                    active
                      ? "bg-white text-[#143D28] shadow-xs"
                      : "text-emerald-100/90 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="p-3.5 border-t border-white/10 space-y-1.5">
            <Link
              href="/"
              className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-emerald-100/90 hover:bg-white/10 transition"
            >
              <span>Xem Chợ công khai</span>
              <ExternalLink className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-rose-200 hover:bg-rose-500/20 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="w-64 bg-[#143D28] text-white flex flex-col h-full shadow-xl">
              <div className="h-14 px-4 flex items-center justify-between border-b border-white/10">
                <span className="font-bold text-sm">AgroBid Quản trị</span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 p-3.5 space-y-1.5 overflow-y-auto">
                {ADMIN_NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
                  const active = exact ? pathname === href : pathname.startsWith(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold ${
                        active
                          ? "bg-white text-[#143D28]"
                          : "text-emerald-100/90 hover:bg-white/10"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="p-3.5 border-t border-white/10 space-y-1.5">
                <Link
                  href="/"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm text-emerald-100 hover:bg-white/10"
                >
                  <span>Xem Chợ công khai</span>
                  <ExternalLink className="w-4 h-4" />
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm text-rose-200 hover:bg-rose-500/20"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            </div>
            <div
              className="flex-1 bg-black/40"
              onClick={() => setMobileOpen(false)}
            />
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-16 bg-white border-b border-[#DCE3D7] px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-stone-200 text-stone-700"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div>
                <p className="text-sm font-bold text-[#143D28]">
                  Cổng Quản trị Sàn AgroBid
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right leading-tight">
                <span className="text-sm font-bold text-stone-900 block">
                  {user?.fullName}
                </span>
                <span className="text-xs text-stone-500">
                  {user?.phoneNumber} • Quản trị viên
                </span>
              </div>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-16 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>
    </RoleGuard>
  );
}
