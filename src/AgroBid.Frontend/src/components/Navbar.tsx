"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Leaf,
  Gavel,
  TrendingUp,
  BookOpen,
  Wallet,
  LogOut,
  ArrowUpRight,
  ClipboardList,
  Menu,
  X,
} from "lucide-react";
import { getRoleHomePath, getRoleLabel, useAuth } from "@/lib/auth-context";
import { formatNumber } from "@/lib/format";

/**
 * Thanh điều hướng cho Cổng Công Khai (Khách vãng lai) và Cổng Thương lái (Buyer).
 * Phân tách chặt chẽ theo vai trò, tối ưu chống vỡ hàng ở 1024px–1280px và bổ sung menu kéo gọn trên mobile (390px).
 */
export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, wallet, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const publicLinks = [
    { href: "/", label: "Chợ đấu giá", icon: Gavel },
    { href: "/prices", label: "Bảng giá", icon: TrendingUp },
    { href: "/guide", label: "Quy chế", icon: BookOpen },
  ];

  const buyerLinks = [
    { href: "/buyer/my-bids", label: "Phiên của tôi", icon: ClipboardList },
    { href: "/buyer/wallet", label: "Ví tạm giữ", icon: Wallet },
  ];

  const navLinks =
    user?.role === "Buyer" ? [...publicLinks, ...buyerLinks] : publicLinks;

  function handleLogout() {
    setMobileMenuOpen(false);
    logout();
    router.push("/");
  }

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-[#DCE3D7]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 xl:gap-5 min-w-0">
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2 group shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-[#1F6A43] text-white flex items-center justify-center shadow-xs shrink-0">
              <Leaf className="w-5 h-5" />
            </div>
            <div className="leading-tight whitespace-nowrap">
              <span className="font-black text-lg text-[#143D28] block whitespace-nowrap tracking-tight">
                AgroBid
              </span>
              <span className="text-xs font-semibold text-stone-500 whitespace-nowrap block">
                Sàn Nông Sản ĐBSCL
              </span>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1 shrink-0">
            {navLinks.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/"
                  ? pathname === "/" || pathname.startsWith("/auction/")
                  : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`px-2.5 xl:px-3 py-2 rounded-xl text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                    active
                      ? "bg-[#1F6A43] text-white shadow-2xs"
                      : "text-stone-700 hover:bg-emerald-50 hover:text-[#1F6A43]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!user ? (
            <>
              <Link
                href="/login"
                className="px-3.5 sm:px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-sm font-bold whitespace-nowrap shrink-0 transition"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="hidden sm:inline-flex items-center px-4 py-2 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-sm font-bold whitespace-nowrap shrink-0 transition"
              >
                Đăng ký
              </Link>
            </>
          ) : (
            <>
              {user.role === "Buyer" && (
                <Link
                  href="/buyer/wallet"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[#143D28] text-sm font-bold tabular-nums whitespace-nowrap shrink-0 hover:bg-emerald-100 transition"
                >
                  <Wallet className="w-4 h-4 text-[#1F6A43] shrink-0" />
                  <span className="whitespace-nowrap">
                    {formatNumber(wallet.availableBalance)} đ
                  </span>
                </Link>
              )}

              {(user.role === "Farmer" ||
                user.role === "Logistics" ||
                user.role === "Admin") && (
                <Link
                  href={getRoleHomePath(user.role)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#143D28] hover:bg-[#1F6A43] text-white text-sm font-bold whitespace-nowrap shrink-0 transition"
                >
                  <span>
                    {user.role === "Admin"
                      ? "Quản trị"
                      : user.role === "Farmer"
                        ? "Kênh Nhà vườn"
                        : "Vận chuyển"}
                  </span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                </Link>
              )}

              <div className="hidden xl:flex flex-col items-end leading-tight pl-1 pr-1.5">
                <span className="text-sm font-bold text-stone-800 max-w-[160px] truncate">
                  {user.fullName}
                </span>
                <span className="text-xs font-medium text-stone-500">
                  {getRoleLabel(user.role)}
                </span>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="hidden lg:inline-flex items-center justify-center w-10 h-10 rounded-xl bg-stone-100 hover:bg-rose-50 text-stone-700 hover:text-rose-700 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Nút mở menu trên thiết bị di động & máy tính bảng (< 1024px) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? "Đóng menu" : "Mở menu điều hướng"}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 transition cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      {/* Menu xổ xuống cho màn hình nhỏ (< 1024px) */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#DCE3D7] bg-white px-4 py-4 space-y-3 shadow-md">
          {user && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7]">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#143D28] truncate">
                  {user.fullName}
                </p>
                <p className="text-xs text-stone-600">
                  {getRoleLabel(user.role)}
                </p>
              </div>
              {user.role === "Buyer" && (
                <Link
                  href="/buyer/wallet"
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-100 text-[#143D28] text-sm font-bold tabular-nums whitespace-nowrap shrink-0"
                >
                  {formatNumber(wallet.availableBalance)} đ
                </Link>
              )}
            </div>
          )}

          <nav className="grid grid-cols-1 gap-1.5">
            {navLinks.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/"
                  ? pathname === "/" || pathname.startsWith("/auction/")
                  : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold transition ${
                    active
                      ? "bg-[#1F6A43] text-white"
                      : "text-stone-700 hover:bg-emerald-50 hover:text-[#1F6A43]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}

            {user &&
              (user.role === "Farmer" ||
                user.role === "Logistics" ||
                user.role === "Admin") && (
                <Link
                  href={getRoleHomePath(user.role)}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#143D28] text-white text-sm font-bold"
                >
                  <span>
                    {user.role === "Admin"
                      ? "Vào Trang Quản trị"
                      : user.role === "Farmer"
                        ? "Vào Kênh Nhà vườn"
                        : "Vào Điều phối Vận chuyển"}
                  </span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                </Link>
              )}
          </nav>

          <div className="pt-2 border-t border-stone-200 flex items-center gap-2">
            {!user ? (
              <Link
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full py-2.5 min-h-[44px] rounded-xl bg-[#1F6A43] text-white text-sm font-bold flex items-center justify-center"
              >
                Đăng ký tài khoản mới
              </Link>
            ) : (
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 min-h-[44px] rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
