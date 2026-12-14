"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function LegacySellRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/farmer/create-lot");
  }, [router]);

  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center gap-2 text-stone-500">
      <Loader2 className="w-6 h-6 animate-spin text-[#1F6A43]" />
      <p className="text-xs font-semibold">Đang chuyển đến Kênh Nhà vườn...</p>
    </div>
  );
}
