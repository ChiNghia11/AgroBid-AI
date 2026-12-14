"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, Lock, ArrowLeft, CheckCircle2 } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { useAuth } from "@/lib/auth-context";

export interface EmergencyClosedInfo {
  sessionId: string;
  reason: string;
  adminName?: string;
  closedAtUtc?: string;
}

interface EmergencyClosedModalProps {
  info: EmergencyClosedInfo;
}

export function EmergencyClosedModal({ info }: EmergencyClosedModalProps) {
  const { user } = useAuth();

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="emergency-closed-title"
      className="fixed inset-0 z-[100] bg-stone-950/85 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="max-w-lg w-full bg-white rounded-2xl border-2 border-rose-500 shadow-2xl overflow-hidden">
        <div className="bg-rose-700 px-6 py-5 text-white flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6 text-white" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-rose-100">
              <Lock className="w-3 h-3" /> Thông báo đóng phiên khẩn cấp
            </span>
            <h2
              id="emergency-closed-title"
              className="text-lg font-bold leading-tight mt-0.5"
            >
              Phiên đấu giá bị Admin đóng khẩn cấp
            </h2>
          </div>
        </div>

        <div className="p-6 space-y-4 text-sm text-stone-700">
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700 block">
              Lý do đóng phiên
            </span>
            <p className="text-sm font-semibold text-rose-950 leading-relaxed">
              {info.reason || "Phiên đấu giá đã bị quản trị viên đóng khẩn cấp."}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
              <span className="text-stone-500 block">Quản trị viên xử lý</span>
              <strong className="text-stone-900 font-bold">
                {info.adminName || "Quản trị viên sàn"}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
              <span className="text-stone-500 block">Thời điểm đóng phiên</span>
              <strong className="text-stone-900 font-bold">
                {formatDateTime(info.closedAtUtc || new Date().toISOString())}
              </strong>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Mọi khoản tiền cọc 10% đang tạm khóa của người dẫn đầu đã được tự
              động hoàn trả 100% về số dư khả dụng trong Ví tạm giữ. Toàn bộ
              chức năng đặt giá đã bị khóa.
            </span>
          </div>

          <div className="pt-2 flex flex-wrap gap-2.5">
            <Link
              href={user?.role === "Admin" ? "/admin/sessions" : "/"}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white font-bold text-xs flex items-center justify-center gap-2 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>
                {user?.role === "Admin"
                  ? "Quay về Quản lý phiên"
                  : "Quay về Chợ nông sản"}
              </span>
            </Link>
            {user?.role === "Buyer" && (
              <Link
                href="/buyer/wallet"
                className="py-2.5 px-4 rounded-xl border border-stone-300 hover:bg-stone-50 text-stone-800 font-bold text-xs transition"
              >
                Kiểm tra Ví tạm giữ
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
