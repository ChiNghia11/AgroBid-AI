"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

export default function LegacyWalletRedirectPage() {
  const router = useRouter();
  const { user, hydrated } = useAuth();

  useEffect(() => {
    if (!hydrated) return;
    if (!user) {
      router.replace("/login?redirect=/wallet");
      return;
    }
    if (user.role === "Farmer") {
      router.replace("/farmer/wallet");
    } else if (user.role === "Buyer") {
      router.replace("/buyer/wallet");
    } else if (user.role === "Admin") {
      router.replace("/admin/withdrawals");
    } else {
      router.replace("/logistics");
    }
  }, [user, hydrated, router]);

  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center gap-2 text-stone-500">
      <Loader2 className="w-6 h-6 animate-spin text-[#1F6A43]" />
      <p className="text-xs font-semibold">Đang chuyển đến Ví tạm giữ của bạn...</p>
    </div>
  );
}
