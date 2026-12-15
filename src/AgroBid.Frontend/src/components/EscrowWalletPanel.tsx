"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  QrCode,
  CreditCard,
  Smartphone,
  CheckCircle2,
  Building2,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Trash2,
  AlertCircle,
  Loader2,
  ExternalLink,
  Wallet,
  ReceiptText,
} from "lucide-react";
import { agrobidApi } from "@/lib/api";
import { getRoleLabel, useAuth } from "@/lib/auth-context";
import { formatDateTime, formatVnd } from "@/lib/format";
import { SectionHeader } from "@/components/SectionHeader";

interface EscrowWalletPanelProps {
  roleHint?: "Buyer" | "Farmer";
}

type WalletTab = "DEPOSIT" | "WITHDRAW" | "LEDGER";

export function EscrowWalletPanel({ roleHint }: EscrowWalletPanelProps) {
  const { user, refreshWallet } = useAuth();
  const [activeTab, setActiveTab] = useState<WalletTab>(
    roleHint === "Farmer" ? "WITHDRAW" : "DEPOSIT"
  );
  const [overview, setOverview] = useState<Awaited<
    ReturnType<typeof agrobidApi.getWalletOverview>
  > | null>(null);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState(10000000);
  const [provider, setProvider] = useState<"VIETQR" | "VNPAY" | "MOMO">("VIETQR");
  const [creatingDeposit, setCreatingDeposit] = useState(false);
  const [activeOrder, setActiveOrder] = useState<{
    transactionId: string;
    transactionCode: string;
    provider: string;
    amount: number;
    vietQrImageUrl?: string;
    paymentUrl?: string;
    transferContent?: string;
  } | null>(null);

  const [bankCode, setBankCode] = useState("VCB");
  const [bankName, setBankName] = useState("Vietcombank");
  const [accNo, setAccNo] = useState("");
  const [accHolder, setAccHolder] = useState("");
  const [addingBank, setAddingBank] = useState(false);

  const [withdrawBankId, setWithdrawBankId] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState(5000000);
  const [withdrawing, setWithdrawing] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const data = await agrobidApi.getWalletOverview(user.id);
      setOverview(data);
      if (data.linkedBankAccounts.length > 0) {
        setWithdrawBankId((prev) =>
          data.linkedBankAccounts.some((b) => b.id === prev)
            ? prev
            : data.linkedBankAccounts[0].id
        );
      } else {
        setWithdrawBankId("");
      }
      await refreshWallet();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể tải thông tin ví tạm giữ.",
      });
    } finally {
      setLoading(false);
    }
  }, [user?.id, refreshWallet]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function handleCreateDeposit() {
    if (!user?.id) return;
    setCreatingDeposit(true);
    setFeedback(null);
    try {
      if (provider === "VIETQR") {
        const res = await agrobidApi.createVietQrDeposit(user.id, amount);
        setActiveOrder({ ...res, provider: "Chuyển khoản VietQR 24/7" });
      } else if (provider === "VNPAY") {
        const res = await agrobidApi.createVnPayDeposit(user.id, amount);
        setActiveOrder(res);
      } else {
        const res = await agrobidApi.createMoMoDeposit(user.id, amount);
        setActiveOrder(res);
      }
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Tạo lệnh nạp tiền thất bại.",
      });
    } finally {
      setCreatingDeposit(false);
    }
  }

  async function handleConfirmOrder(txId: string) {
    setFeedback(null);
    try {
      const res = await agrobidApi.confirmDeposit(txId);
      setActiveOrder(null);
      setFeedback({ type: "success", text: res.message });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Xác nhận giao dịch thất bại.",
      });
    }
  }

  async function handleAddBank(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.id) return;
    setAddingBank(true);
    setFeedback(null);
    try {
      const res = await agrobidApi.addBankAccount(user.id, {
        bankCode,
        bankName,
        accountNumber: accNo.trim(),
        accountHolderName: accHolder.trim(),
        isDefault: true,
      });
      setAccNo("");
      setAccHolder("");
      setFeedback({ type: "success", text: res.message });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Liên kết tài khoản ngân hàng thất bại.",
      });
    } finally {
      setAddingBank(false);
    }
  }

  async function handleDeleteBank(accountId: string) {
    if (!user?.id) return;
    setFeedback(null);
    try {
      const res = await agrobidApi.deleteBankAccount(user.id, accountId);
      setFeedback({ type: "success", text: res.message });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gỡ liên kết thất bại.",
      });
    }
  }

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.id || !withdrawBankId) return;
    setWithdrawing(true);
    setFeedback(null);
    try {
      const res = await agrobidApi.withdrawToBank(user.id, {
        amount: withdrawAmount,
        linkedBankAccountId: withdrawBankId,
        note: "Rút tiền từ ví tạm giữ AgroBid",
      });
      setFeedback({ type: "success", text: res.message });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gửi lệnh rút tiền thất bại.",
      });
    } finally {
      setWithdrawing(false);
    }
  }

  if (!user) return null;

  const totalAssets =
    (overview?.availableBalance || 0) + (overview?.lockedBalance || 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={
          overview?.escrowReceivingBank?.mode
            ? `Ví ký quỹ • Môi trường thử nghiệm (${overview.escrowReceivingBank.mode})`
            : "Ví ký quỹ AgroBid"
        }
        title={
          roleHint === "Farmer"
            ? "Ví nhận thanh toán nhà vườn"
            : "Ví tạm giữ ký quỹ đấu giá"
        }
        subtitle={
          roleHint === "Farmer"
            ? "Theo dõi tiền bán nông sản sau khi bàn giao QR và rút về tài khoản ngân hàng liên kết."
            : "Quản lý số dư khả dụng, tiền đặt cọc 10% theo thời gian thực và sao kê giao dịch."
        }
        size="lg"
        action={
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="px-4 min-h-[42px] rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-sm font-bold inline-flex items-center gap-2 cursor-pointer btn-tactile"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới số dư</span>
          </button>
        }
      />

      {/* CỤM 1: 3 THẺ TỔNG QUAN SỐ DƯ */}
      {loading && !overview ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 rounded-2xl bg-stone-200" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-[#0F3120] to-[#1F6A43] text-white shadow-xs">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-200 block">
              Số dư khả dụng
            </span>
            <span className="text-2xl sm:text-3xl font-black block my-2 tabular-nums whitespace-nowrap">
              {formatVnd(overview?.availableBalance)}
            </span>
            <span className="text-xs text-emerald-100/90 leading-relaxed block">
              {roleHint === "Farmer"
                ? "Tiền bán nông sản đã giải ngân, sẵn sàng rút về ngân hàng"
                : "Dùng để đặt cọc 10% khi đấu giá hoặc rút về ngân hàng"}
            </span>
          </div>

          <div className="p-5 sm:p-6 rounded-2xl bg-amber-50 border border-amber-200">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-900 block">
              {roleHint === "Farmer"
                ? "Số dư chờ đối soát"
                : "Tiền cọc tạm khóa (10%)"}
            </span>
            <span className="text-2xl sm:text-3xl font-black text-amber-800 block my-2 tabular-nums whitespace-nowrap">
              {formatVnd(overview?.lockedBalance)}
            </span>
            <span className="text-xs text-amber-900/85 leading-relaxed block">
              {roleHint === "Farmer"
                ? "Tự động chuyển sang khả dụng ngay khi hoàn tất đối chiếu QR"
                : "Tự động hoàn trả 100% về số dư khả dụng khi bị vượt giá"}
            </span>
          </div>

          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#DCE3D7] flex flex-col justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 block">
                Tổng tài sản ký quỹ
              </span>
              <span className="text-2xl sm:text-3xl font-black text-[#143D28] block my-2 tabular-nums whitespace-nowrap">
                {formatVnd(totalAssets)}
              </span>
            </div>
            <div className="text-xs text-stone-600 font-medium truncate pt-2 border-t border-stone-100">
              {user.fullName} • {user.phoneNumber} ({getRoleLabel(user.role)})
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm font-semibold flex items-start gap-2.5 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-950"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* CỤM 2: BẢNG TÁC NGHIỆP 3 TAB (DÙNG CSS hidden/block ĐỂ KHÔNG BAO GIỜ MẤT STATE / DOM VIETQR) */}
      <section className="bg-white rounded-2xl border border-[#DCE3D7] shadow-xs overflow-hidden">
        {/* Thanh chuyển Tab rõ ràng */}
        <div
          role="tablist"
          aria-label="Chức năng ví tạm giữ"
          className="p-2 sm:p-3 bg-[#F6F8F4] border-b border-[#DCE3D7] flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "DEPOSIT"}
            onClick={() => setActiveTab("DEPOSIT")}
            className={`px-4 min-h-[44px] rounded-xl text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer ${
              activeTab === "DEPOSIT"
                ? "bg-[#143D28] text-white shadow-xs"
                : "bg-white text-stone-700 border border-[#DCE3D7] hover:bg-emerald-50"
            }`}
          >
            <QrCode className="w-4 h-4" />
            <span>Nạp tiền VietQR</span>
            {activeOrder && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 text-xs font-extrabold">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-950 animate-pulse" />
                Đang chờ
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "WITHDRAW"}
            onClick={() => setActiveTab("WITHDRAW")}
            className={`px-4 min-h-[44px] rounded-xl text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer ${
              activeTab === "WITHDRAW"
                ? "bg-[#143D28] text-white shadow-xs"
                : "bg-white text-stone-700 border border-[#DCE3D7] hover:bg-emerald-50"
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>Rút tiền ngân hàng</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "LEDGER"}
            onClick={() => setActiveTab("LEDGER")}
            className={`px-4 min-h-[44px] rounded-xl text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer ${
              activeTab === "LEDGER"
                ? "bg-[#143D28] text-white shadow-xs"
                : "bg-white text-stone-700 border border-[#DCE3D7] hover:bg-emerald-50"
            }`}
          >
            <ReceiptText className="w-4 h-4" />
            <span>Ngân hàng &amp; Sao kê</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                activeTab === "LEDGER"
                  ? "bg-white/20 text-white"
                  : "bg-stone-100 text-stone-700"
              }`}
            >
              {overview?.transactions.length ?? 0}
            </span>
          </button>
        </div>

        {/* TAB 1: NẠP TIỀN VIETQR / VNPAY / MOMO (GIỮ NGUYÊN DOM BẰNG CSS hidden/block) */}
        <div className={activeTab === "DEPOSIT" ? "block p-5 sm:p-6" : "hidden"}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-[#143D28]">
                  Tạo lệnh nạp tiền vào ví tạm giữ
                </h2>
                {overview?.escrowReceivingBank?.mode && (
                  <span className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                    Ký quỹ doanh nghiệp • {overview.escrowReceivingBank.mode}
                  </span>
                )}
              </div>

              {overview?.escrowReceivingBank && (
                <div className="p-4 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] text-sm text-stone-700 space-y-1">
                  <div>
                    <strong className="text-[#143D28]">Tài khoản chuyên thu ký quỹ:</strong>{" "}
                    {overview.escrowReceivingBank.bankName}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs sm:text-sm">
                    <span>
                      Số TK:{" "}
                      <strong className="font-mono text-stone-900">
                        {overview.escrowReceivingBank.accountNo}
                      </strong>
                    </span>
                    <span>
                      Chủ TK:{" "}
                      <strong className="text-stone-900">
                        {overview.escrowReceivingBank.accountName}
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              <div>
                <span className="text-sm font-bold text-[#143D28] block mb-2">
                  Chọn phương thức thanh toán
                </span>
                <div className="grid grid-cols-3 gap-2.5 text-sm font-bold">
                  {[
                    { id: "VIETQR", label: "VietQR 24/7", icon: QrCode },
                    { id: "VNPAY", label: "VNPay", icon: CreditCard },
                    { id: "MOMO", label: "MoMo", icon: Smartphone },
                  ].map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setProvider(id as typeof provider)}
                      className={`min-h-[46px] px-2 rounded-xl border flex items-center justify-center gap-1.5 transition cursor-pointer btn-tactile ${
                        provider === id
                          ? "bg-[#1F6A43] text-white border-[#1F6A43] shadow-xs"
                          : "bg-stone-50 text-stone-700 border-stone-200 hover:bg-emerald-50"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-sm font-bold text-[#143D28] block mb-2">
                  Số tiền nạp (VNĐ)
                </label>
                <input
                  type="number"
                  min={10000}
                  step={1000}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value || 0))}
                  className="w-full px-4 min-h-[48px] rounded-xl border-2 border-stone-300 text-xl font-black text-[#1F6A43] tabular-nums focus:outline-none focus:border-[#1F6A43]"
                />
                <div className="flex flex-wrap gap-2 mt-2.5">
                  {[5000000, 10000000, 20000000, 50000000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmount(preset)}
                      className="px-3 min-h-[36px] rounded-lg bg-stone-100 hover:bg-emerald-50 text-stone-700 hover:text-[#1F6A43] text-xs font-bold tabular-nums cursor-pointer btn-tactile"
                    >
                      {formatVnd(preset)}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={creatingDeposit || amount < 10000}
                onClick={handleCreateDeposit}
                className="w-full min-h-[48px] rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer btn-tactile"
              >
                {creatingDeposit ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <QrCode className="w-4 h-4" />
                )}
                <span>Tạo lệnh nạp tiền</span>
              </button>
            </div>

            {/* Cột phải Tab 1: Khung hiển thị mã VietQR đang chờ đối soát */}
            <div className="lg:col-span-6">
              {activeOrder ? (
                <div className="p-5 rounded-2xl bg-emerald-50/80 border-2 border-emerald-300 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-emerald-200">
                    <span className="text-base font-extrabold text-[#143D28]">
                      {activeOrder.provider}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 font-mono text-xs font-bold text-[#143D28]">
                      {activeOrder.transactionCode}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-stone-600">Số tiền nạp:</span>
                    <strong className="text-lg font-black text-[#1F6A43] tabular-nums">
                      {formatVnd(activeOrder.amount)}
                    </strong>
                  </div>

                  {activeOrder.transferContent && (
                    <div className="p-3 rounded-xl bg-white border border-emerald-200 text-sm text-stone-700">
                      Nội dung chuyển khoản:{" "}
                      <strong className="font-mono text-[#143D28]">
                        {activeOrder.transferContent}
                      </strong>
                    </div>
                  )}

                  {activeOrder.vietQrImageUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={activeOrder.vietQrImageUrl}
                      alt="Mã VietQR nạp tiền"
                      className="w-56 mx-auto rounded-2xl border border-stone-200 bg-white shadow-xs"
                    />
                  )}

                  {activeOrder.paymentUrl && (
                    <a
                      href={activeOrder.paymentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white border border-emerald-200 text-sm text-[#1F6A43] font-bold hover:underline"
                    >
                      <span className="truncate">
                        Mở cổng thanh toán ({activeOrder.provider})
                      </span>
                      <ExternalLink className="w-4 h-4 shrink-0" />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => handleConfirmOrder(activeOrder.transactionId)}
                    className="w-full min-h-[46px] rounded-xl bg-[#143D28] hover:bg-[#1F6A43] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer btn-tactile"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Xác nhận đối soát giao dịch</span>
                  </button>
                </div>
              ) : (
                <div className="h-full min-h-[280px] p-8 rounded-2xl bg-[#F6F8F4] border border-dashed border-[#C5D2BC] flex flex-col items-center justify-center text-center space-y-2.5">
                  <QrCode className="w-10 h-10 text-[#1F6A43]/60" />
                  <h3 className="text-base font-bold text-[#143D28]">
                    Mã QR thanh toán sẽ hiển thị tại đây
                  </h3>
                  <p className="text-sm text-stone-600 max-w-sm">
                    Nhập số tiền nạp và nhấn <strong>Tạo lệnh nạp tiền</strong>.
                    Bạn có thể chuyển sang tab khác mà không bị mất mã QR đang chờ đối soát.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* TAB 2: RÚT TIỀN NGÂN HÀNG */}
        <div className={activeTab === "WITHDRAW" ? "block p-5 sm:p-6" : "hidden"}>
          <div className="max-w-2xl space-y-5">
            <div>
              <h2 className="text-lg font-extrabold text-[#143D28] flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#1F6A43]" />
                <span>Yêu cầu rút tiền về tài khoản ngân hàng</span>
              </h2>
              <p className="text-sm text-stone-600 mt-1">
                Lệnh rút trong hạn mức tự động được xử lý ngay qua cổng chi hộ Sandbox; lệnh vượt hạn mức sẽ chuyển Quản trị viên duyệt kèm mã UNC.
              </p>
            </div>

            {overview && overview.linkedBankAccounts.length > 0 ? (
              <form onSubmit={handleWithdraw} className="space-y-4">
                <div>
                  <label className="text-sm font-bold text-[#143D28] block mb-1.5">
                    Chọn tài khoản nhận tiền
                  </label>
                  <select
                    value={withdrawBankId}
                    onChange={(e) => setWithdrawBankId(e.target.value)}
                    className="w-full px-4 min-h-[46px] rounded-xl border border-stone-300 text-sm font-bold bg-white focus:border-[#1F6A43] focus:outline-none"
                  >
                    {overview.linkedBankAccounts.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} — {b.accountNumber} ({b.accountHolderName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-sm font-bold text-[#143D28] block mb-1.5">
                    Số tiền muốn rút (VNĐ)
                  </label>
                  <input
                    type="number"
                    min={50000}
                    step={1000}
                    required
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(Number(e.target.value || 0))}
                    className="w-full px-4 min-h-[48px] rounded-xl border-2 border-stone-300 text-xl font-black text-[#143D28] tabular-nums focus:border-[#1F6A43] focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2 mt-2">
                    {[1000000, 5000000, 20000000, 60000000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setWithdrawAmount(preset)}
                        className="px-3 min-h-[36px] rounded-lg bg-stone-100 hover:bg-emerald-50 text-stone-700 hover:text-[#1F6A43] text-xs font-bold tabular-nums cursor-pointer"
                      >
                        {formatVnd(preset)}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={withdrawing || !withdrawBankId}
                  className="w-full sm:w-auto px-8 min-h-[48px] rounded-xl bg-[#143D28] hover:bg-[#1F6A43] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer btn-tactile"
                >
                  {withdrawing && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Gửi yêu cầu rút tiền</span>
                </button>
              </form>
            ) : (
              <div className="p-6 rounded-2xl bg-[#F6F8F4] border border-dashed border-[#C5D2BC] space-y-3">
                <p className="text-sm font-semibold text-[#143D28]">
                  Bạn chưa liên kết tài khoản ngân hàng nào để nhận tiền rút.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("LEDGER")}
                  className="px-4 min-h-[42px] rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-sm font-bold cursor-pointer btn-tactile"
                >
                  Thêm tài khoản ngân hàng ngay →
                </button>
              </div>
            )}
          </div>
        </div>

        {/* TAB 3: TÀI KHOẢN NGÂN HÀNG LIÊN KẾT & SAO KÊ GIAO DỊCH */}
        <div className={activeTab === "LEDGER" ? "block p-5 sm:p-6 space-y-8" : "hidden"}>
          {/* Quản lý tài khoản ngân hàng liên kết */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 space-y-3">
              <h3 className="text-base font-extrabold text-[#143D28]">
                Tài khoản ngân hàng đã liên kết ({overview?.linkedBankAccounts.length ?? 0})
              </h3>
              {overview && overview.linkedBankAccounts.length > 0 ? (
                <div className="space-y-2.5">
                  {overview.linkedBankAccounts.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#143D28] truncate">
                          {b.bankName} • <span className="font-mono">{b.accountNumber}</span>
                        </div>
                        <div className="text-xs text-stone-600 mt-0.5">
                          {b.accountHolderName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBank(b.id)}
                        title="Gỡ liên kết"
                        className="p-2 rounded-lg text-stone-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-stone-500 p-4 rounded-xl bg-stone-50 border border-dashed border-stone-200">
                  Chưa có tài khoản ngân hàng nào được lưu.
                </p>
              )}
            </div>

            <form
              onSubmit={handleAddBank}
              className="lg:col-span-6 p-5 rounded-2xl bg-[#FAFCF9] border border-[#DCE3D7] space-y-3.5"
            >
              <h3 className="text-base font-extrabold text-[#143D28]">
                Liên kết tài khoản ngân hàng mới
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={`${bankCode}|${bankName}`}
                  onChange={(e) => {
                    const [c, n] = e.target.value.split("|");
                    setBankCode(c);
                    setBankName(n);
                  }}
                  className="px-3.5 min-h-[44px] rounded-xl border border-stone-300 text-sm font-bold bg-white"
                >
                  <option value="VCB|Vietcombank">Vietcombank</option>
                  <option value="MB|MB Bank">MB Bank</option>
                  <option value="BIDV|BIDV">BIDV</option>
                  <option value="VBA|Agribank">Agribank</option>
                  <option value="CTG|VietinBank">VietinBank</option>
                  <option value="TCB|Techcombank">Techcombank</option>
                </select>
                <input
                  type="text"
                  required
                  value={accNo}
                  onChange={(e) => setAccNo(e.target.value)}
                  placeholder="Số tài khoản"
                  className="px-3.5 min-h-[44px] rounded-xl border border-stone-300 font-mono text-sm font-bold bg-white"
                />
              </div>
              <input
                type="text"
                required
                value={accHolder}
                onChange={(e) => setAccHolder(e.target.value)}
                placeholder="Tên chủ tài khoản (không dấu, in hoa)"
                className="w-full px-3.5 min-h-[44px] rounded-xl border border-stone-300 uppercase text-sm font-bold bg-white"
              />
              <button
                type="submit"
                disabled={addingBank}
                className="w-full min-h-[44px] rounded-xl border-2 border-[#1F6A43] text-[#1F6A43] hover:bg-emerald-50 text-sm font-bold cursor-pointer btn-tactile"
              >
                {addingBank ? "Đang lưu..." : "Lưu tài khoản ngân hàng"}
              </button>
            </form>
          </div>

          {/* Bảng sao kê có overflow-x-auto + min-w-[680px] an toàn cho mobile 390px */}
          <div className="space-y-3 pt-6 border-t border-stone-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-[#143D28]">
                Sao kê giao dịch ví tạm giữ
              </h3>
              <span className="text-xs font-semibold text-stone-500">
                {overview?.transactions.length ?? 0} giao dịch gần nhất (vuốt ngang trên di động)
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#DCE3D7]">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="bg-[#F6F8F4] border-b border-[#DCE3D7] text-stone-700 text-xs uppercase tracking-wider">
                    <th className="py-3.5 px-4 font-bold">Mã giao dịch</th>
                    <th className="py-3.5 px-4 font-bold">Kênh thanh toán</th>
                    <th className="py-3.5 px-4 font-bold">Nội dung</th>
                    <th className="py-3.5 px-4 font-bold">Số tiền</th>
                    <th className="py-3.5 px-4 font-bold">Trạng thái</th>
                    <th className="py-3.5 px-4 font-bold">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {!overview || overview.transactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-stone-500">
                        Chưa có giao dịch nạp hoặc rút tiền nào được ghi nhận.
                      </td>
                    </tr>
                  ) : (
                    overview.transactions.map((tx) => {
                      const isDep = tx.txType.startsWith("DEPOSIT");
                      return (
                        <tr key={tx.id} className="hover:bg-stone-50/70">
                          <td className="py-3.5 px-4 font-mono font-bold text-stone-800 whitespace-nowrap">
                            {tx.transactionCode}
                          </td>
                          <td className="py-3.5 px-4 text-stone-700 whitespace-nowrap">
                            {tx.bankName}
                          </td>
                          <td className="py-3.5 px-4 text-stone-600 max-w-xs truncate">
                            {tx.transferContent}
                          </td>
                          <td
                            className={`py-3.5 px-4 font-bold whitespace-nowrap tabular-nums ${
                              isDep ? "text-emerald-700" : "text-rose-700"
                            }`}
                          >
                            {isDep ? (
                              <ArrowDownLeft className="w-4 h-4 inline mr-1" />
                            ) : (
                              <ArrowUpRight className="w-4 h-4 inline mr-1" />
                            )}
                            {isDep ? "+" : "-"}
                            {formatVnd(tx.amount)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {tx.status === "Completed" ? (
                              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold">
                                Hoàn tất
                              </span>
                            ) : tx.status === "Rejected" ? (
                              <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-900 text-xs font-bold">
                                Từ chối
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleConfirmOrder(tx.id)}
                                className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold cursor-pointer"
                              >
                                Xác nhận đối soát
                              </button>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-stone-500 text-xs whitespace-nowrap tabular-nums">
                            {formatDateTime(tx.createdAtUtc)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
