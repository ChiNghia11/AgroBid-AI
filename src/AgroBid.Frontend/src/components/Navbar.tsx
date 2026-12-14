"use client";

import React from "react";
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
} from "lucide-react";
import { getRoleHomePath, getRoleLabel, useAuth } from "@/lib/auth-context";
import { formatNumber } from "@/lib/format";

/**
 * Thanh điều hướng cho Cổng Công Khai (Khách vãng lai) và Cổng Thương lái (Buyer).
 * Phân tách chặt chẽ theo vai trò: Khách vãng lai tuyệt đối không thấy menu Admin / Nhà vườn / Ví.
 */
export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, wallet, logout } = useAuth();

  const publicLinks = [
    { href: "/", label: "Chợ đấu giá", icon: Gavel },
    { href: "/prices", label: "Bảng giá tham khảo", icon: TrendingUp },
    { href: "/guide", label: "Quy chế & Hướng dẫn", icon: BookOpen },
  ];

  const buyerLinks = [
    { href: "/buyer/my-bids", label: "Phiên đã tham gia", icon: ClipboardList },
    { href: "/buyer/wallet", label: "Ví tạm giữ", icon: Wallet },
  ];

  const navLinks =
    user?.role === "Buyer" ? [...publicLinks, ...buyerLinks] : publicLinks;

  function handleLogout() {
    logout();
    router.push("/");
  }

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-[#DCE3D7]">
      <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4 min-w-0">
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="w-9 h-9 rounded-xl bg-[#1F6A43] text-white flex items-center justify-center shadow-xs shrink-0">
              <Leaf className="w-5 h-5" />
            </div>
            <div className="leading-tight whitespace-nowrap">
              <span className="font-black text-lg text-[#143D28] block whitespace-nowrap">
                AgroBid
              </span>
              <span className="text-[10px] font-semibold text-stone-500 uppercase tracking-wider whitespace-nowrap block">
                Sàn Nông Sản ĐBSCL
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1 shrink-0">
            {navLinks.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/"
                  ? pathname === "/" || pathname.startsWith("/auction/")
                  : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                    active
                      ? "bg-[#1F6A43] text-white"
                      : "text-stone-600 hover:bg-emerald-50 hover:text-[#1F6A43]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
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
                className="px-4 py-2 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-xs font-bold whitespace-nowrap shrink-0 transition"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="px-4 py-2 rounded-lg bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold whitespace-nowrap shrink-0 transition"
              >
                Đăng ký
              </Link>
            </>
          ) : (
            <>
              {user.role === "Buyer" && (
                <Link
                  href="/buyer/wallet"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[#1F6A43] text-xs font-bold whitespace-nowrap shrink-0 hover:bg-emerald-100 transition"
                >
                  <Wallet className="w-3.5 h-3.5 shrink-0" />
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
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#143D28] hover:bg-[#1F6A43] text-white text-xs font-bold transition"
                >
                  <span>
                    {user.role === "Admin"
                      ? "Trang Quản trị"
                      : user.role === "Farmer"
                        ? "Kênh Nhà vườn"
                        : "Điều phối Vận chuyển"}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}

              <div className="hidden lg:flex flex-col items-end leading-tight px-2">
                <span className="text-xs font-bold text-stone-800 max-w-[150px] truncate">
                  {user.fullName}
                </span>
                <span className="text-[10px] font-medium text-stone-500">
                  {getRoleLabel(user.role)}
                </span>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                title="Đăng xuất"
                className="p-2 rounded-lg bg-stone-100 hover:bg-rose-50 text-stone-600 hover:text-rose-700 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
