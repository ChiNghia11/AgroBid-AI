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
} from "lucide-react";
import { agrobidApi } from "@/lib/api";
import { getRoleLabel, useAuth } from "@/lib/auth-context";
import { formatDateTime, formatVnd } from "@/lib/format";

interface EscrowWalletPanelProps {
  roleHint?: "Buyer" | "Farmer";
}

export function EscrowWalletPanel({ roleHint }: EscrowWalletPanelProps) {
  const { user, refreshWallet } = useAuth();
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
              {roleHint === "Farmer"
                ? "Ví nhận thanh toán nhà vườn"
                : "Ví tạm giữ ký quỹ đấu giá"}
            </h1>
            {overview?.escrowReceivingBank?.mode && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold">
                Môi trường thử nghiệm ({overview.escrowReceivingBank.mode})
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            {roleHint === "Farmer"
              ? "Quản lý tiền bán nông sản được giải ngân sau khi bàn giao QR và rút về tài khoản ngân hàng."
              : "Quản lý số dư khả dụng, tiền đặt cọc 10% khi tham gia đấu giá và sao kê giao dịch."}
          </p>
        </div>

        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Làm mới số dư
        </button>
      </div>

      {/* Balance Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-[#143D28] text-white">
          <span className="text-xs font-semibold text-emerald-200 block">
            Số dư khả dụng
          </span>
          <span className="text-3xl font-black block my-1.5">
            {formatVnd(overview?.availableBalance)}
          </span>
          <span className="text-[11px] text-emerald-100/80">
            {roleHint === "Farmer"
              ? "Tiền bán nông sản đã giải ngân, sẵn sàng rút về ngân hàng"
              : "Có thể sử dụng để đặt cọc phiên đấu giá hoặc rút về ngân hàng"}
          </span>
        </div>

        <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200">
          <span className="text-xs font-semibold text-amber-900 block">
            {roleHint === "Farmer"
              ? "Số dư đang chờ đối soát"
              : "Tiền cọc đang tạm khóa (10%)"}
          </span>
          <span className="text-3xl font-black text-amber-800 block my-1.5">
            {formatVnd(overview?.lockedBalance)}
          </span>
          <span className="text-[11px] text-amber-800/85">
            {roleHint === "Farmer"
              ? "Tiền giải ngân sẽ cộng trực tiếp vào số dư khả dụng ngay sau khi hoàn tất bàn giao QR"
              : "Tự động hoàn trả về số dư khả dụng ngay khi bị vượt giá"}
          </span>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#DCE3D7] flex flex-col justify-between">
          <div>
            <span className="text-xs font-semibold text-stone-500 block">
              Chủ sở hữu ví
            </span>
            <span className="text-lg font-bold text-[#143D28] block mt-1">
              {user.fullName}
            </span>
          </div>
          <span className="text-xs text-stone-500 mt-2">
            {user.phoneNumber} • {getRoleLabel(user.role)}
          </span>
        </div>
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

      {/* Deposit & Withdraw Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Deposit Column */}
        <section className="lg:col-span-6 bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#143D28]">
              Nạp tiền vào ví tạm giữ
            </h2>
            {overview?.escrowReceivingBank?.mode === "Sandbox" && (
              <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                Ký quỹ doanh nghiệp • Sandbox
              </span>
            )}
          </div>

          {overview?.escrowReceivingBank && (
            <div className="p-3 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] text-[11px] text-stone-600 space-y-0.5">
              <div>
                <strong className="text-[#143D28]">Tài khoản chuyên thu ký quỹ:</strong>{" "}
                {overview.escrowReceivingBank.bankName}
              </div>
              <div>
                Số TK:{" "}
                <strong className="font-mono text-stone-900">
                  {overview.escrowReceivingBank.accountNo}
                </strong>{" "}
                • Chủ TK:{" "}
                <strong className="text-stone-900">
                  {overview.escrowReceivingBank.accountName}
                </strong>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
            {[
              { id: "VIETQR", label: "VietQR 24/7", icon: QrCode },
              { id: "VNPAY", label: "VNPay", icon: CreditCard },
              { id: "MOMO", label: "MoMo", icon: Smartphone },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setProvider(id as typeof provider)}
                className={`py-2.5 px-2 rounded-xl border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  provider === id
                    ? "bg-[#1F6A43] text-white border-[#1F6A43]"
                    : "bg-stone-50 text-stone-700 border-stone-200 hover:bg-emerald-50"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div>
            <label className="text-xs font-semibold text-stone-700 block mb-1.5">
              Số tiền nạp (VNĐ)
            </label>
            <input
              type="number"
              min={10000}
              step={1000000}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value || 0))}
              className="w-full px-4 py-2.5 rounded-xl border border-stone-300 text-lg font-bold text-[#1F6A43] focus:outline-none focus:border-[#1F6A43]"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {[5000000, 10000000, 20000000, 50000000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-emerald-50 text-stone-700 hover:text-[#1F6A43] text-[11px] font-semibold cursor-pointer"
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
            className="w-full py-2.5 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {creatingDeposit && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Tạo lệnh nạp tiền</span>
          </button>

          {activeOrder && (
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-300 space-y-3 text-xs">
              <div className="flex items-center justify-between font-bold text-[#143D28]">
                <span>{activeOrder.provider}</span>
                <span className="font-mono">{activeOrder.transactionCode}</span>
              </div>
              {activeOrder.transferContent && (
                <div className="text-stone-600">
                  Nội dung chuyển khoản:{" "}
                  <strong className="font-mono text-stone-900">
                    {activeOrder.transferContent}
                  </strong>
                </div>
              )}
              {activeOrder.vietQrImageUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={activeOrder.vietQrImageUrl}
                  alt="Mã VietQR nạp tiền"
                  className="w-52 mx-auto rounded-xl border border-stone-200 bg-white"
                />
              )}
              {activeOrder.paymentUrl && (
                <a
                  href={activeOrder.paymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-emerald-200 text-[#1F6A43] font-semibold hover:underline"
                >
                  <span className="truncate">
                    Mở trang thanh toán ({activeOrder.provider})
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              )}
              <button
                type="button"
                onClick={() => handleConfirmOrder(activeOrder.transactionId)}
                className="w-full py-2.5 rounded-xl bg-[#143D28] hover:bg-[#1F6A43] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Xác nhận đối soát giao dịch</span>
              </button>
            </div>
          )}
        </section>

        {/* Linked Banks & Withdraw Column */}
        <section className="lg:col-span-6 bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-5">
          <h2 className="text-base font-bold text-[#143D28] flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#1F6A43]" />
            Rút tiền về tài khoản ngân hàng
          </h2>

          {overview && overview.linkedBankAccounts.length > 0 ? (
            <>
              <div className="space-y-2">
                <span className="text-xs font-semibold text-stone-600 block">
                  Tài khoản ngân hàng đã liên kết
                </span>
                <div className="space-y-1.5">
                  {overview.linkedBankAccounts.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] text-xs"
                    >
                      <div>
                        <div className="font-bold text-[#143D28]">
                          {b.bankName} • <span className="font-mono">{b.accountNumber}</span>
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {b.accountHolderName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBank(b.id)}
                        title="Gỡ liên kết"
                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleWithdraw}
                className="space-y-3 text-xs pt-3 border-t border-stone-100"
              >
                <div>
                  <label className="font-semibold text-stone-700 block mb-1">
                    Chọn tài khoản nhận tiền
                  </label>
                  <select
                    value={withdrawBankId}
                    onChange={(e) => setWithdrawBankId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 font-semibold bg-white"
                  >
                    {overview.linkedBankAccounts.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} — {b.accountNumber} ({b.accountHolderName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-stone-700 block mb-1">
                    Số tiền muốn rút (VNĐ)
                  </label>
                  <input
                    type="number"
                    min={50000}
                    step={500000}
                    required
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(Number(e.target.value || 0))}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-base font-bold text-stone-900"
                  />
                  <p className="text-[11px] text-stone-500 mt-1">
                    Yêu cầu vượt hạn mức giải ngân tự động sẽ được chuyển quản trị viên kiểm duyệt trước khi chuyển khoản.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={withdrawing || !withdrawBankId}
                  className="w-full py-2.5 rounded-xl bg-[#143D28] hover:bg-[#1F6A43] disabled:opacity-60 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {withdrawing && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Gửi yêu cầu rút tiền</span>
                </button>
              </form>
            </>
          ) : (
            <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-600">
              Bạn chưa liên kết tài khoản ngân hàng nào. Vui lòng thêm tài khoản nhận tiền bên dưới để thực hiện rút tiền.
            </div>
          )}

          {/* Add New Linked Bank */}
          <form
            onSubmit={handleAddBank}
            className="space-y-2.5 text-xs pt-4 border-t border-stone-100"
          >
            <span className="font-bold text-stone-700 block">
              Liên kết tài khoản ngân hàng mới
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={`${bankCode}|${bankName}`}
                onChange={(e) => {
                  const [c, n] = e.target.value.split("|");
                  setBankCode(c);
                  setBankName(n);
                }}
                className="px-3 py-2 rounded-xl border border-stone-300 font-semibold bg-white"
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
                className="px-3 py-2 rounded-xl border border-stone-300 font-mono font-semibold"
              />
            </div>
            <input
              type="text"
              required
              value={accHolder}
              onChange={(e) => setAccHolder(e.target.value)}
              placeholder="Tên chủ tài khoản (không dấu, in hoa)"
              className="w-full px-3 py-2 rounded-xl border border-stone-300 uppercase font-semibold"
            />
            <button
              type="submit"
              disabled={addingBank}
              className="w-full py-2 rounded-xl border border-[#1F6A43] text-[#1F6A43] hover:bg-emerald-50 font-bold cursor-pointer"
            >
              {addingBank ? "Đang lưu..." : "Lưu tài khoản ngân hàng"}
            </button>
          </form>
        </section>
      </div>

      {/* Transaction History */}
      <section className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-[#143D28]">
            Sao kê giao dịch ví tạm giữ
          </h3>
          <span className="text-xs text-stone-500">
            {overview?.transactions.length ?? 0} giao dịch gần nhất
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#F6F8F4] border-b border-[#DCE3D7] text-stone-600">
                <th className="py-3 px-4 font-bold">Mã giao dịch</th>
                <th className="py-3 px-4 font-bold">Kênh thanh toán</th>
                <th className="py-3 px-4 font-bold">Nội dung</th>
                <th className="py-3 px-4 font-bold">Số tiền</th>
                <th className="py-3 px-4 font-bold">Trạng thái</th>
                <th className="py-3 px-4 font-bold">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {!overview || overview.transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-stone-400">
                    Chưa có giao dịch nạp hoặc rút tiền nào được ghi nhận.
                  </td>
                </tr>
              ) : (
                overview.transactions.map((tx) => {
                  const isDep = tx.txType.startsWith("DEPOSIT");
                  return (
                    <tr key={tx.id} className="hover:bg-stone-50/60">
                      <td className="py-3 px-4 font-mono font-bold text-stone-800">
                        {tx.transactionCode}
                      </td>
                      <td className="py-3 px-4 text-stone-700">{tx.bankName}</td>
                      <td className="py-3 px-4 text-stone-500 max-w-xs truncate">
                        {tx.transferContent}
                      </td>
                      <td
                        className={`py-3 px-4 font-bold whitespace-nowrap ${
                          isDep ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {isDep ? (
                          <ArrowDownLeft className="w-3.5 h-3.5 inline mr-1" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5 inline mr-1" />
                        )}
                        {isDep ? "+" : "-"}
                        {formatVnd(tx.amount)}
                      </td>
                      <td className="py-3 px-4">
                        {tx.status === "Completed" ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                            Hoàn tất
                          </span>
                        ) : tx.status === "Rejected" ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                            Từ chối
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleConfirmOrder(tx.id)}
                            className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold cursor-pointer"
                          >
                            Xác nhận đối soát
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-stone-500 whitespace-nowrap">
                        {formatDateTime(tx.createdAtUtc)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
