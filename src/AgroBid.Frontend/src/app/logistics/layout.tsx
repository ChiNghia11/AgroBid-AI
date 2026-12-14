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
          <div className="max-w-7xl mx-auto px-4 lg:px-8 h-full flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#143D28] text-white flex items-center justify-center">
                <Truck className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <span className="font-black text-base text-[#143D28] block">
                  Điều phối Vận chuyển Lạnh
                </span>
                <span className="text-[10px] font-semibold text-stone-500 uppercase tracking-wider">
                  Cổng Đơn vị Logistics • AgroBid
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-700"
              >
                <span>Chợ công khai</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              <div className="text-right leading-tight">
                <span className="text-xs font-bold text-stone-800 block">
                  {user?.fullName}
                </span>
                <span className="text-[11px] text-stone-500">
                  {user?.phoneNumber}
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
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-8 py-7">
          {children}
        </main>
      </div>
    </RoleGuard>
  );
}
