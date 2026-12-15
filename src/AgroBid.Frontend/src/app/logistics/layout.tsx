"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Truck, ExternalLink, LogOut } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { useAuth } from "@/lib/auth-context";

export default function LogisticsPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user, logout } = useAuth();

  function handleLogout() {
    logout();
    router.push("/login");
  }

  return (
    <RoleGuard allowedRoles={["Logistics"]}>
      <div className="min-h-screen flex flex-col bg-[#F6F8F4] text-stone-900">
        <header className="h-16 bg-white border-b border-[#DCE3D7] sticky top-0 z-30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#143D28] text-white flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div className="leading-tight min-w-0">
                <span className="font-black text-base sm:text-lg text-[#143D28] block truncate">
                  Điều phối Vận chuyển Lạnh
                </span>
                <span className="text-xs font-medium text-stone-500 block truncate">
                  Cổng Logistics • AgroBid ĐBSCL
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Link
                href="/"
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-sm font-semibold text-stone-700 whitespace-nowrap"
              >
                <span>Chợ công khai</span>
                <ExternalLink className="w-4 h-4" />
              </Link>
              <div className="hidden sm:block text-right leading-tight">
                <span className="text-sm font-bold text-stone-900 block">
                  {user?.fullName}
                </span>
                <span className="text-xs text-stone-500">
                  {user?.phoneNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-stone-100 hover:bg-rose-50 text-stone-700 hover:text-rose-700 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-7 pb-16">
          {children}
        </main>
      </div>
    </RoleGuard>
  );
}
