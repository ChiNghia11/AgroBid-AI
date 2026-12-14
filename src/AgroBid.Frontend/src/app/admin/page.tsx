"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Gavel,
  ClipboardCheck,
  Banknote,
  Users,
  CheckCircle2,
  XCircle,
  MessageSquare,
  RefreshCw,
  Loader2,
  Server,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import {
  agrobidApi,
  AdminDashboardStats,
  SystemStatusReport,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [status, setStatus] = useState<SystemStatusReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsData, statusData] = await Promise.all([
        agrobidApi.getAdminDashboardStats(),
        agrobidApi.getSystemStatus(),
      ]);
      setStats(statsData);
      setStatus(statusData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải số liệu tổng quan từ cơ sở dữ liệu."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Tổng quan vận hành sàn
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Số liệu thống kê trực tiếp từ cơ sở dữ liệu SQL Server
            {stats?.generatedAtUtc
              ? ` • Cập nhật lúc ${formatDateTime(stats.generatedAtUtc)}`
              : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Làm mới số liệu
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !stats ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
          <p className="text-xs font-semibold">Đang tổng hợp dữ liệu thực tế...</p>
        </div>
      ) : (
        stats && (
          <>
            {/* Primary Operational KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Link
                href="/admin/sessions"
                className="p-5 rounded-2xl bg-white border border-[#DCE3D7] hover:border-[#1F6A43] transition space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">
                    Phiên đang đấu giá
                  </span>
                  <Gavel className="w-4 h-4 text-[#1F6A43]" />
                </div>
                <div className="text-3xl font-black text-[#143D28]">
                  {stats.activeSessions}
                </div>
                <div className="text-[11px] font-semibold text-[#1F6A43] inline-flex items-center gap-1">
                  Xem danh sách phiên <ArrowRight className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/admin/pending-lots"
                className="p-5 rounded-2xl bg-white border border-[#DCE3D7] hover:border-amber-500 transition space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">
                    Lô hàng chờ hậu kiểm
                  </span>
                  <ClipboardCheck className="w-4 h-4 text-amber-600" />
                </div>
                <div className="text-3xl font-black text-amber-700">
                  {stats.pendingReviewLots}
                </div>
                <div className="text-[11px] font-semibold text-amber-700 inline-flex items-center gap-1">
                  Mở hàng đợi duyệt <ArrowRight className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/admin/withdrawals"
                className="p-5 rounded-2xl bg-white border border-[#DCE3D7] hover:border-sky-600 transition space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">
                    Lệnh rút tiền chờ duyệt
                  </span>
                  <Banknote className="w-4 h-4 text-sky-700" />
                </div>
                <div className="text-3xl font-black text-sky-800">
                  {stats.pendingWithdrawals}
                </div>
                <div className="text-[11px] font-semibold text-sky-700 inline-flex items-center gap-1">
                  Kiểm tra lệnh rút <ArrowRight className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/admin/users"
                className="p-5 rounded-2xl bg-white border border-[#DCE3D7] hover:border-[#1F6A43] transition space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">
                    Tổng tài khoản hệ thống
                  </span>
                  <Users className="w-4 h-4 text-stone-600" />
                </div>
                <div className="text-3xl font-black text-stone-900">
                  {stats.totalUsers}
                </div>
                <div className="text-[11px] font-semibold text-stone-600 inline-flex items-center gap-1">
                  Danh sách thành viên <ArrowRight className="w-3 h-3" />
                </div>
              </Link>
            </div>

            {/* Secondary Counters */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-white border border-[#DCE3D7] flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-stone-500 block">
                    Đã bàn giao / Chờ bàn giao QR
                  </span>
                  <strong className="text-2xl font-black text-emerald-700">
                    {stats.settledSessions}
                    <span className="text-sm font-semibold text-indigo-700 ml-2">
                      ({stats.awaitingHandoverSessions ?? 0} chờ QR)
                    </span>
                  </strong>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-white border border-[#DCE3D7] flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-stone-500 block">
                    Phiên đã hủy khẩn cấp
                  </span>
                  <strong className="text-2xl font-black text-rose-700">
                    {stats.cancelledSessions}
                  </strong>
                </div>
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
                  <XCircle className="w-5 h-5" />
                </div>
              </div>

              <Link
                href="/admin/support"
                className="p-5 rounded-2xl bg-white border border-[#DCE3D7] hover:border-[#1F6A43] transition flex items-center justify-between"
              >
                <div>
                  <span className="text-xs font-semibold text-stone-500 block">
                    Hội thoại hỗ trợ khách hàng
                  </span>
                  <strong className="text-2xl font-black text-[#143D28]">
                    {stats.supportThreads}
                  </strong>
                </div>
                <div className="w-10 h-10 rounded-xl bg-stone-100 text-stone-700 flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" />
                </div>
              </Link>
            </div>

            {/* Live Infrastructure Health */}
            {status && (
              <section className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden">
                <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#143D28] flex items-center gap-2">
                    <Server className="w-4 h-4 text-[#1F6A43]" />
                    Trạng thái dịch vụ kỹ thuật
                  </h2>
                  <span className="text-[11px] text-stone-400">
                    Kiểm tra lúc {formatDateTime(status.checkedAtUtc)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-stone-100 text-xs">
                  <div className="p-4 space-y-1">
                    <span className="text-stone-500 font-medium block">
                      Cơ sở dữ liệu
                    </span>
                    <strong className="text-stone-900 block">
                      {status.database}
                    </strong>
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Đang kết nối
                    </span>
                  </div>

                  <div className="p-4 space-y-1">
                    <span className="text-stone-500 font-medium block">
                      Khóa đồng thời phiên đấu giá
                    </span>
                    <strong className="text-stone-900 block">
                      {status.redisConnected ? "Redis phân tán" : "Khóa nội bộ máy chủ"}
                    </strong>
                    <span className="text-stone-500 block">
                      Trạng thái: Sẵn sàng
                    </span>
                  </div>

                  <div className="p-4 space-y-1">
                    <span className="text-stone-500 font-medium block">
                      Hàng đợi sự kiện giao dịch
                    </span>
                    <strong className="text-stone-900 block">
                      {status.rabbitMqConnected ? "RabbitMQ" : "Xử lý nội bộ"}
                    </strong>
                    <span className="text-stone-500 block">
                      Đã xử lý: {status.outboxProcessed} • Chờ: {status.outboxPending}
                    </span>
                  </div>

                  <div className="p-4 space-y-1">
                    <span className="text-stone-500 font-medium block">
                      Dịch vụ kiểm định hình ảnh
                    </span>
                    <strong className="text-stone-900 block">
                      {status.aiServiceHealthy ? "Đang hoạt động" : "Tạm ngắt kết nối"}
                    </strong>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        status.aiServiceHealthy ? "text-emerald-700" : "text-amber-700"
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          status.aiServiceHealthy ? "bg-emerald-500" : "bg-amber-500"
                        }`}
                      />
                      {status.aiServiceHealthy ? "Sẵn sàng phân tích" : "Kiểm tra tiến trình cổng 8000"}
                    </span>
                  </div>
                </div>
              </section>
            )}
          </>
        )
      )}
    </div>
  );
}
