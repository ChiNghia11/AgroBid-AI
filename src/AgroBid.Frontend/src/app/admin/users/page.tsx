"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Loader2, Search, CheckCircle2, Clock } from "lucide-react";
import { agrobidApi, AdminUserRow } from "@/lib/api";
import { getRoleLabel } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";

function roleBadgeClass(role: string) {
  switch (role) {
    case "Admin":
      return "bg-stone-900 text-white";
    case "Farmer":
      return "bg-emerald-100 text-emerald-900";
    case "Buyer":
      return "bg-sky-100 text-sky-900";
    case "Logistics":
      return "bg-amber-100 text-amber-900";
    default:
      return "bg-stone-100 text-stone-700";
  }
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await agrobidApi.getAdminUsers();
      setUsers(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải danh sách tài khoản từ cơ sở dữ liệu."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filtered = users.filter((u) => {
    const matchRole = roleFilter === "ALL" || u.role === roleFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      u.fullName.toLowerCase().includes(q) ||
      u.phoneNumber.toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q);
    return matchRole && matchSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Quản lý tài khoản hệ thống ({users.length})
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Danh sách thành viên đã đăng ký theo từng vai trò trong bảng dữ liệu tài khoản.
          </p>
        </div>

        <button
          type="button"
          onClick={loadUsers}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Làm mới
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "ALL", label: "Tất cả" },
            { id: "Farmer", label: "Nhà vườn / HTX" },
            { id: "Buyer", label: "Thương lái" },
            { id: "Logistics", label: "Vận chuyển" },
            { id: "Admin", label: "Quản trị viên" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                roleFilter === tab.id
                  ? "bg-[#1F6A43] text-white"
                  : "bg-white border border-stone-200 text-stone-600 hover:bg-stone-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên, SĐT, email..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-300 bg-white text-xs focus:outline-none focus:border-[#1F6A43]"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
          <p className="text-xs font-semibold">Đang tải danh sách tài khoản...</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F6F8F4] border-b border-[#DCE3D7] text-stone-600">
                  <th className="py-3 px-4 font-bold">Họ và tên</th>
                  <th className="py-3 px-4 font-bold">Số điện thoại</th>
                  <th className="py-3 px-4 font-bold">Email</th>
                  <th className="py-3 px-4 font-bold">Vai trò</th>
                  <th className="py-3 px-4 font-bold">Điểm uy tín</th>
                  <th className="py-3 px-4 font-bold">Xác thực</th>
                  <th className="py-3 px-4 font-bold">Ngày đăng ký</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-stone-400">
                      Không tìm thấy tài khoản nào phù hợp.
                    </td>
                  </tr>
                ) : (
                  filtered.map((u) => (
                    <tr key={u.id} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4 font-bold text-[#143D28]">
                        {u.fullName}
                      </td>
                      <td className="py-3 px-4 font-mono text-stone-700">
                        {u.phoneNumber}
                      </td>
                      <td className="py-3 px-4 text-stone-600">
                        {u.email || "—"}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-bold ${roleBadgeClass(
                            u.role
                          )}`}
                        >
                          {getRoleLabel(u.role)}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-stone-800">
                        {u.reputationScore}
                      </td>
                      <td className="py-3 px-4">
                        {u.isKycVerified ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Đã xác thực
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-stone-500 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            Chưa xác thực
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-stone-500">
                        {formatDateTime(u.createdAtUtc)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
