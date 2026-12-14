"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Banknote,
  RefreshCw,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  QrCode,
  Building2,
} from "lucide-react";
import { agrobidApi, WithdrawalRequestItem } from "@/lib/api";
import { formatDateTime, formatVnd } from "@/lib/format";

export default function AdminWithdrawalsPage() {
  const [items, setItems] = useState<WithdrawalRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Maker-Checker Approval Modal State
  const [approveTarget, setApproveTarget] =
    useState<WithdrawalRequestItem | null>(null);
  const [disbursementRef, setDisbursementRef] = useState("");

  // Reject Modal State
  const [rejectTarget, setRejectTarget] =
    useState<WithdrawalRequestItem | null>(null);
  const [rejectReason, setRejectReason] = useState(
    "Thông tin tài khoản nhận không khớp hoặc cần bổ sung đối soát."
  );

  const loadPending = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await agrobidApi.getPendingWithdrawals();
      setItems(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải danh sách lệnh rút tiền chờ duyệt."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  function openApproveModal(item: WithdrawalRequestItem) {
    setApproveTarget(item);
    setDisbursementRef("");
  }

  async function handleApproveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!approveTarget) return;
    const cleanRef = disbursementRef.trim();
    if (cleanRef.length < 3) {
      setFeedback({
        type: "error",
        text: "Vui lòng nhập Mã giao dịch ngân hàng / Mã UNC hợp lệ (tối thiểu 3 ký tự).",
      });
      return;
    }

    setProcessingId(approveTarget.id);
    setFeedback(null);
    try {
      const res = await agrobidApi.approveWithdrawal(approveTarget.id, cleanRef);
      setItems((prev) => prev.filter((item) => item.id !== approveTarget.id));
      setFeedback({ type: "success", text: res.message });
      setApproveTarget(null);
      setDisbursementRef("");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Phê duyệt lệnh rút thất bại.",
      });
    } finally {
      setProcessingId(null);
    }
  }

  async function handleRejectSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    setProcessingId(rejectTarget.id);
    setFeedback(null);
    try {
      const res = await agrobidApi.rejectWithdrawal(
        rejectTarget.id,
        rejectReason.trim()
      );
      setItems((prev) => prev.filter((item) => item.id !== rejectTarget.id));
      setFeedback({ type: "success", text: res.message });
      setRejectTarget(null);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Từ chối lệnh rút thất bại.",
      });
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
              Duyệt lệnh rút tiền vượt hạn mức ({items.length})
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold">
              Quy trình Maker–Checker • Sandbox
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Đối chiếu thông tin tài khoản thụ hưởng, quét mã VietQR chi trả và bắt buộc nhập Mã giao dịch ngân hàng (UNC) trước khi chốt duyệt.
          </p>
        </div>

        <button
          type="button"
          onClick={loadPending}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Làm mới
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
          <p className="text-xs font-semibold">Đang tải yêu cầu rút tiền...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-dashed border-stone-300 text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center mx-auto">
            <Banknote className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[#143D28]">
            Không có lệnh rút tiền nào đang chờ duyệt
          </h3>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            Các yêu cầu rút tiền vượt hạn mức giải ngân tự động từ Nhà vườn hoặc Thương lái sẽ hiển thị tại đây kèm thông tin ngân hàng thụ hưởng và mã VietQR chi trả.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F6F8F4] border-b border-[#DCE3D7] text-stone-600">
                  <th className="py-3 px-4 font-bold">Mã yêu cầu / Người rút</th>
                  <th className="py-3 px-4 font-bold">Tài khoản ngân hàng nhận</th>
                  <th className="py-3 px-4 font-bold">Số tiền rút</th>
                  <th className="py-3 px-4 font-bold">Thời điểm tạo</th>
                  <th className="py-3 px-4 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((w) => {
                  const busy = processingId === w.id;
                  return (
                    <tr key={w.id} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#143D28]">
                          {w.ownerFullName || "Thành viên AgroBid"}
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {w.ownerPhone || "—"} •{" "}
                          <span className="font-mono">
                            #{w.id.slice(0, 8).toUpperCase()}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-stone-800 inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-[#1F6A43]" />
                          <span>{w.bankName || "Ngân hàng liên kết"}</span>
                        </div>
                        <div className="text-[11px] text-stone-600 font-mono">
                          {w.accountNumber || w.linkedBankAccountId.slice(0, 8)} •{" "}
                          <span className="font-sans uppercase font-semibold">
                            {w.accountHolderName || "—"}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-black text-rose-700 text-sm whitespace-nowrap">
                        {formatVnd(w.amount)}
                      </td>
                      <td className="py-3 px-4 text-stone-500 whitespace-nowrap">
                        {formatDateTime(w.requestedAtUtc)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openApproveModal(w)}
                            className="px-3 py-1.5 rounded-lg bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>Đối chiếu &amp; Duyệt</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setRejectTarget(w)}
                            className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 disabled:opacity-60 font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Từ chối</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Maker-Checker Approval & VietQR Payout Modal */}
      {approveTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white rounded-2xl border border-stone-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-[#143D28] text-white flex items-center justify-between">
              <span className="font-bold text-sm">
                Xác nhận chi trả rút tiền #{approveTarget.id.slice(0, 8).toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleApproveSubmit} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-stone-500">Người yêu cầu:</span>
                  <strong className="text-stone-900">
                    {approveTarget.ownerFullName} ({approveTarget.ownerPhone})
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Ngân hàng thụ hưởng:</span>
                  <strong className="text-[#143D28]">
                    {approveTarget.bankName} ({approveTarget.bankCode})
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Số tài khoản nhận:</span>
                  <strong className="font-mono text-stone-900">
                    {approveTarget.accountNumber} — {approveTarget.accountHolderName}
                  </strong>
                </div>
                <div className="flex justify-between pt-1 border-t border-stone-200">
                  <span className="text-stone-600 font-semibold">Số tiền chi trả:</span>
                  <strong className="text-base font-black text-rose-700">
                    {formatVnd(approveTarget.amount)}
                  </strong>
                </div>
              </div>

              {approveTarget.payoutVietQrUrl && (
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-center space-y-2">
                  <div className="text-[11px] font-bold text-amber-900">
                    Mã VietQR chi trả ({approveTarget.payoutMode || "Sandbox"})
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={approveTarget.payoutVietQrUrl}
                    alt="Mã VietQR chi trả cho người nhận"
                    className="w-48 mx-auto rounded-xl border border-stone-200 bg-white"
                  />
                  {approveTarget.payoutTransferContent && (
                    <div className="text-[11px] text-stone-600">
                      Nội dung chuyển khoản:{" "}
                      <strong className="font-mono text-stone-900">
                        {approveTarget.payoutTransferContent}
                      </strong>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="font-bold text-stone-700 block mb-1.5">
                  Mã giao dịch ngân hàng / Mã UNC (Bắt buộc)
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={disbursementRef}
                  onChange={(e) => setDisbursementRef(e.target.value)}
                  placeholder="Ví dụ: FT263480019283 hoặc UNC-20261214-01"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 font-mono font-bold uppercase focus:outline-none focus:border-[#1F6A43]"
                />
                <p className="text-[11px] text-stone-500 mt-1">
                  Hệ thống lưu vết mã UNC vào cơ sở dữ liệu và tự động chặn duyệt trùng đối với lệnh đã hoàn tất.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApproveTarget(null)}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    processingId === approveTarget.id ||
                    disbursementRef.trim().length < 3
                  }
                  className="px-4 py-2 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {processingId === approveTarget.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Xác nhận đã chi trả &amp; Lưu mã UNC</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-stone-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-stone-900 text-white flex items-center justify-between">
              <span className="font-bold text-sm">
                Từ chối yêu cầu rút {formatVnd(rejectTarget.amount)}
              </span>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRejectSubmit} className="p-5 space-y-4 text-xs">
              <p className="text-stone-600">
                Khi từ chối, toàn bộ số tiền rút sẽ được hoàn lại vào số dư khả dụng trong ví tạm giữ của người dùng.
              </p>
              <div>
                <label className="font-bold text-stone-700 block mb-1.5">
                  Lý do từ chối
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#1F6A43]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 font-semibold cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={processingId === rejectTarget.id}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                >
                  Xác nhận từ chối &amp; hoàn tiền
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
