"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Leaf,
  LayoutDashboard,
  UploadCloud,
  Package,
  Wallet,
  ExternalLink,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { useAuth } from "@/lib/auth-context";
import { formatNumber } from "@/lib/format";

const FARMER_NAV_ITEMS = [
  { href: "/farmer", label: "Tổng quan nhà vườn", icon: LayoutDashboard, exact: true },
  { href: "/farmer/create-lot", label: "Đăng lô nông sản", icon: UploadCloud },
  { href: "/farmer/lots", label: "Lô hàng & Bàn giao QR", icon: Package },
  { href: "/farmer/wallet", label: "Ví nhận thanh toán", icon: Wallet },
];

export default function FarmerPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/farmer";
  const router = useRouter();
  const { user, wallet, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  function handleLogout() {
    logout();
    router.push("/login");
  }

  return (
    <RoleGuard allowedRoles={["Farmer"]}>
      <div className="min-h-screen flex bg-[#F6F8F4] text-stone-900">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-[#DCE3D7]">
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-[#DCE3D7]">
            <div className="w-8 h-8 rounded-lg bg-[#1F6A43] text-white flex items-center justify-center">
              <Leaf className="w-4 h-4" />
            </div>
            <div className="leading-tight">
              <span className="font-black text-base text-[#143D28] block">
                Kênh Nhà vườn
              </span>
              <span className="text-xs text-stone-500 block">
                AgroBid ĐBSCL
              </span>
            </div>
          </div>

          <nav className="flex-1 p-3.5 space-y-1.5">
            {FARMER_NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
              const active = exact ? pathname === href : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold transition ${
                    active
                      ? "bg-[#1F6A43] text-white shadow-xs"
                      : "text-stone-700 hover:bg-emerald-50 hover:text-[#1F6A43]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="p-3.5 border-t border-[#DCE3D7] space-y-1.5">
            <Link
              href="/"
              className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-stone-700 hover:bg-stone-100 transition"
            >
              <span>Xem Chợ đấu giá</span>
              <ExternalLink className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-rose-700 hover:bg-rose-50 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="w-64 bg-white flex flex-col h-full shadow-xl border-r border-[#DCE3D7]">
              <div className="h-14 px-4 flex items-center justify-between border-b border-[#DCE3D7]">
                <span className="font-bold text-sm text-[#143D28]">Kênh Nhà vườn</span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-stone-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 p-3.5 space-y-1.5">
                {FARMER_NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
                  const active = exact ? pathname === href : pathname.startsWith(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold ${
                        active
                          ? "bg-[#1F6A43] text-white"
                          : "text-stone-700 hover:bg-emerald-50"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="p-3.5 border-t border-[#DCE3D7] space-y-1.5">
                <Link
                  href="/"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm text-stone-700 hover:bg-stone-100"
                >
                  <span>Xem Chợ đấu giá</span>
                  <ExternalLink className="w-4 h-4" />
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm text-rose-700 hover:bg-rose-50"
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
              <p className="text-sm font-bold text-[#143D28]">
                Cổng Nhà vườn &amp; Hợp tác xã
              </p>
            </div>

            <div className="flex items-center gap-3.5">
              <Link
                href="/farmer/wallet"
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[#143D28] text-sm font-bold tabular-nums whitespace-nowrap hover:bg-emerald-100 transition"
              >
                <Wallet className="w-4 h-4 text-[#1F6A43]" />
                <span>{formatNumber(wallet.availableBalance)} đ</span>
              </Link>
              <div className="text-right leading-tight">
                <span className="text-sm font-bold text-stone-900 block">
                  {user?.fullName}
                </span>
                <span className="text-xs text-stone-500">
                  {user?.phoneNumber}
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
