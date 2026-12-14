"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, ShieldAlert, ArrowLeft } from "lucide-react";
import { getRoleHomePath, getRoleLabel, useAuth } from "@/lib/auth-context";
import { UserRole } from "@/lib/api";

interface RoleGuardProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (hydrated && !user) {
      const target = encodeURIComponent(pathname || "/");
      router.replace(`/login?redirect=${target}`);
    }
  }, [hydrated, user, pathname, router]);

  if (!hydrated) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-stone-500">
        <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
        <p className="text-xs font-semibold">Đang xác thực quyền truy cập...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-stone-500">
        <Loader2 className="w-6 h-6 animate-spin text-[#1F6A43]" />
        <p className="text-xs font-semibold">Đang chuyển đến trang đăng nhập...</p>
      </div>
    );
  }

  if (!allowedRoles.includes(user.role as UserRole)) {
    const homePath = getRoleHomePath(user.role);
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-stone-900">
              Không có quyền truy cập phân hệ này
            </h1>
            <p className="text-xs text-stone-600 leading-relaxed">
              Tài khoản <strong>{user.fullName}</strong> đang thuộc vai trò{" "}
              <strong>{getRoleLabel(user.role)}</strong>, không được cấp quyền
              vào khu vực này.
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
            <Link
              href={homePath}
              className="px-4 py-2.5 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Về trang làm việc của bạn
            </Link>
            <Link
              href="/"
              className="px-4 py-2.5 rounded-xl border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-bold"
            >
              Về Chợ nông sản
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
