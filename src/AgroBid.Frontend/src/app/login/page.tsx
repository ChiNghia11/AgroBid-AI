"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Leaf, Loader2, AlertCircle } from "lucide-react";
import { agrobidApi } from "@/lib/api";
import { getRoleHomePath, useAuth } from "@/lib/auth-context";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setSessionFromAuth } = useAuth();

  const [phoneOrEmail, setPhoneOrEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const auth = await agrobidApi.login(phoneOrEmail.trim(), password);
      setSessionFromAuth(auth);

      const redirectParam = searchParams.get("redirect");
      const canUseRedirect =
        redirectParam &&
        redirectParam.startsWith("/") &&
        !redirectParam.startsWith("//") &&
        ((redirectParam.startsWith("/admin") && auth.role === "Admin") ||
          (redirectParam.startsWith("/farmer") && auth.role === "Farmer") ||
          (redirectParam.startsWith("/logistics") && auth.role === "Logistics") ||
          (redirectParam.startsWith("/buyer") && auth.role === "Buyer") ||
          (!redirectParam.startsWith("/admin") &&
            !redirectParam.startsWith("/farmer") &&
            !redirectParam.startsWith("/logistics") &&
            !redirectParam.startsWith("/buyer")));

      if (canUseRedirect && redirectParam) {
        router.replace(redirectParam);
      } else {
        router.replace(getRoleHomePath(auth.role));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Đăng nhập không thành công."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md mx-auto py-8">
      <div className="bg-white rounded-2xl border border-[#DCE3D7] p-7 shadow-xs space-y-6">
        <div className="space-y-2 text-center">
          <div className="w-11 h-11 rounded-xl bg-[#1F6A43] text-white flex items-center justify-center mx-auto">
            <Leaf className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-[#143D28]">
            Đăng nhập hệ thống AgroBid
          </h1>
          <p className="text-xs text-stone-500">
            Sử dụng số điện thoại hoặc email đã đăng ký để truy cập đúng phân hệ
            vai trò của bạn.
          </p>
        </div>

        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[11px] leading-relaxed space-y-1">
          <div>
            <strong>Môi trường thử nghiệm (Sandbox):</strong> Không dùng mật khẩu
            thật của các dịch vụ cá nhân và không chuyển khoản tiền thật.
          </div>
          {process.env.NEXT_PUBLIC_PUBLIC_DEMO_MODE === "true" && (
            <div className="pt-1 border-t border-amber-200/80 text-amber-900">
              <strong>Bản trải nghiệm công khai:</strong> Bạn có thể tự đăng ký
              tài khoản <em>Thương lái</em> hoặc <em>Nhà vườn</em> miễn phí để
              chạy thử đầy đủ quy trình. Dữ liệu sàn tự làm mới lúc 00:00 mỗi ngày.
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-stone-700 mb-1.5">
              Số điện thoại hoặc Email
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={phoneOrEmail}
              onChange={(e) => setPhoneOrEmail(e.target.value)}
              placeholder="Nhập số điện thoại hoặc email"
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:border-[#1F6A43] focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1.5">
              Mật khẩu
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu"
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:border-[#1F6A43] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? "Đang xác thực..." : "Đăng nhập"}</span>
          </button>
        </form>

        <div className="pt-4 border-t border-stone-100 text-center text-xs text-stone-600">
          Chưa có tài khoản?{" "}
          <Link
            href="/register"
            className="font-bold text-[#1F6A43] hover:underline"
          >
            Đăng ký tài khoản mới
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="py-16 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1F6A43]" />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
