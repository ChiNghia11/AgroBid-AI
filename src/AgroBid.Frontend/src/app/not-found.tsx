import React from "react";
import Link from "next/link";
import { Leaf, ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="max-w-lg mx-auto py-16 text-center space-y-5">
      <div className="w-12 h-12 rounded-2xl bg-[#1F6A43] text-white flex items-center justify-center mx-auto shadow-xs">
        <Leaf className="w-6 h-6" />
      </div>
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-[#1F6A43]">
          Lỗi 404 — Không tìm thấy trang
        </p>
        <h1 className="text-2xl font-black text-[#143D28]">
          Trang bạn tìm không tồn tại hoặc đã thay đổi
        </h1>
        <p className="text-xs text-stone-600 leading-relaxed">
          Vui lòng quay lại Chợ đấu giá nông sản AgroBid ĐBSCL để theo dõi các
          phiên đang mở và bảng giá tham khảo mới nhất.
        </p>
      </div>
      <div className="flex items-center justify-center gap-3 pt-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Về Chợ đấu giá</span>
        </Link>
        <Link
          href="/prices"
          className="px-5 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-xs font-bold transition"
        >
          Xem Bảng giá HTX
        </Link>
      </div>
    </div>
  );
}
