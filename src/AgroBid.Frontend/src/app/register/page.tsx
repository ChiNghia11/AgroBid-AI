"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Leaf, Loader2, AlertCircle } from "lucide-react";
import { agrobidApi } from "@/lib/api";
import { getRoleHomePath, useAuth } from "@/lib/auth-context";

type RegistrableRole = "Buyer" | "Farmer" | "Logistics";

const ROLE_OPTIONS: Array<{
  value: RegistrableRole;
  title: string;
  desc: string;
}> = [
  {
    value: "Buyer",
    title: "Thương lái / Đơn vị thu mua",
    desc: "Tham gia trả giá trực tiếp và quản lý ví ký quỹ",
  },
  {
    value: "Farmer",
    title: "Nhà vườn / Hợp tác xã",
    desc: "Đăng bán lô nông sản, kiểm định hình ảnh và bàn giao tại vườn",
  },
  {
    value: "Logistics",
    title: "Đơn vị vận chuyển xe lạnh",
    desc: "Tiếp nhận chuyến thu gom và đối soát bàn giao mã QR",
  },
];

export default function RegisterPage() {
  const router = useRouter();
  const { setSessionFromAuth } = useAuth();

  const [role, setRole] = useState<RegistrableRole>("Buyer");
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (password.length < 6) {
      setErrorMsg("Mật khẩu phải có tối thiểu 6 ký tự.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Mật khẩu xác nhận không trùng khớp.");
      return;
    }

    setSubmitting(true);
    try {
      const auth = await agrobidApi.register({
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
        email: email.trim() || `${phoneNumber.trim()}@agrobid.vn`,
        password,
        role,
      });
      setSessionFromAuth(auth);
      router.replace(getRoleHomePath(auth.role));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Đăng ký không thành công."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto py-6">
      <div className="bg-white rounded-2xl border border-[#DCE3D7] p-7 shadow-xs space-y-6">
        <div className="space-y-1.5 text-center">
          <div className="w-11 h-11 rounded-xl bg-[#1F6A43] text-white flex items-center justify-center mx-auto">
            <Leaf className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-[#143D28]">
            Đăng ký tài khoản AgroBid
          </h1>
          <p className="text-xs text-stone-500">
            Chọn đúng vai trò tham gia để hệ thống kích hoạt không gian làm việc
            phù hợp.
          </p>
        </div>

        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[11px] leading-relaxed">
          <strong>Môi trường thử nghiệm (Sandbox):</strong> Vui lòng sử dụng mật
          khẩu thử nghiệm riêng (không dùng mật khẩu ngân hàng/email thật) và
          không giao dịch tiền thật.
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="space-y-2">
            <label className="block font-semibold text-stone-700">
              Vai trò tham gia
            </label>
            <div className="grid grid-cols-1 gap-2">
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRole(opt.value)}
                  className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                    role === opt.value
                      ? "border-[#1F6A43] bg-emerald-50/70"
                      : "border-stone-200 hover:border-stone-300 bg-white"
                  }`}
                >
                  <div className="font-bold text-stone-900">{opt.title}</div>
                  <div className="text-[11px] text-stone-500 mt-0.5">
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">
              Họ tên / Tên đơn vị
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="VD: HTX Sầu riêng Cai Lậy hoặc Nguyễn Văn An"
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:border-[#1F6A43] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Số điện thoại
              </label>
              <input
                type="tel"
                required
                pattern="0[0-9]{9}"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="09xxxxxxxx"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:border-[#1F6A43] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Email (Tùy chọn)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@domain.vn"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:border-[#1F6A43] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Mật khẩu
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:border-[#1F6A43] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Nhập lại mật khẩu
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:border-[#1F6A43] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? "Đang tạo tài khoản..." : "Hoàn tất đăng ký"}</span>
          </button>
        </form>

        <div className="pt-4 border-t border-stone-100 text-center text-xs text-stone-600">
          Đã có tài khoản?{" "}
          <Link
            href="/login"
            className="font-bold text-[#1F6A43] hover:underline"
          >
            Đăng nhập ngay
          </Link>
        </div>
      </div>
    </div>
  );
}
