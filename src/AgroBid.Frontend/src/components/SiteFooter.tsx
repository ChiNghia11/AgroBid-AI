"use client";

import React from "react";
import Link from "next/link";
import {
  Leaf,
  MapPin,
  Clock,
  ShieldCheck,
  ExternalLink,
  ArrowUp,
} from "lucide-react";

const MEKONG_HUBS = [
  "Cai Lậy, Tiền Giang — Sầu riêng Ri6",
  "Cao Lãnh, Đồng Tháp — Xoài cát Hòa Lộc",
  "Chợ Lách, Bến Tre — Bưởi da xanh",
  "Trà Ôn, Vĩnh Long — Cam sành",
  "Long Mỹ, Hậu Giang — Dưa hấu",
];

const PRESS_PORTALS = [
  {
    name: "Báo Nông nghiệp & Môi trường",
    href: "https://nongnghiepmoitruong.vn",
  },
  {
    name: "Báo Dân Việt",
    href: "https://danviet.vn/nha-nong.htm",
  },
  {
    name: "VnExpress Kinh doanh",
    href: "https://vnexpress.net/kinh-doanh",
  },
];

/**
 * Footer chuẩn tổ chức sàn giao dịch nông sản: chia 4 cụm rõ ràng, chữ 14px dễ đọc,
 * lược gọn văn bản lặp và chừa khoảng an toàn cho nút Hỗ trợ góc dưới phải.
 */
export function SiteFooter() {
  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <footer className="bg-[#113120] text-emerald-100/90 border-t-4 border-[#1F6A43] mt-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Cột 1: Nhận diện thương hiệu */}
          <div className="lg:col-span-4 space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              <div className="w-10 h-10 rounded-xl bg-[#1F6A43] text-white flex items-center justify-center shadow-xs">
                <Leaf className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <span className="font-black text-xl text-white block tracking-tight">
                  AgroBid
                </span>
                <span className="text-xs font-semibold text-emerald-300 block">
                  Sàn Nông Sản &amp; Chuỗi Lạnh ĐBSCL
                </span>
              </div>
            </Link>

            <p className="text-sm text-emerald-100/80 leading-relaxed">
              Sàn đấu giá nông sản tươi tại vườn theo thời gian thực dành cho
              Hợp tác xã, Thương lái và Đơn vị xe lạnh vùng Đồng bằng sông Cửu
              Long.
            </p>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs font-semibold text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>Môi trường thử nghiệm Sandbox</span>
            </div>

            <div className="space-y-2 pt-1 text-sm text-emerald-100/80">
              <p className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <span>Trung tâm Điều phối AgroBid, TP. Cần Thơ</span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Mở phiên 24/7 • Hỗ trợ 05:30 – 22:00</span>
              </p>
            </div>
          </div>

          {/* Cột 2: Sàn giao dịch */}
          <div className="lg:col-span-2 space-y-3.5">
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">
              Sàn Giao Dịch
            </h3>
            <ul className="space-y-2.5 text-sm text-emerald-100/80">
              <li>
                <Link href="/" className="hover:text-white transition">
                  Chợ đấu giá
                </Link>
              </li>
              <li>
                <Link href="/prices" className="hover:text-white transition">
                  Bảng giá HTX
                </Link>
              </li>
              <li>
                <Link href="/guide" className="hover:text-white transition">
                  Quy chế &amp; Chuỗi lạnh
                </Link>
              </li>
              <li>
                <Link href="/register" className="hover:text-white transition">
                  Đăng ký thành viên
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white transition">
                  Đăng nhập
                </Link>
              </li>
            </ul>
          </div>

          {/* Cột 3: Cổng nghiệp vụ */}
          <div className="lg:col-span-3 space-y-3.5">
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">
              Cổng Nghiệp Vụ
            </h3>
            <ul className="space-y-2.5 text-sm text-emerald-100/80">
              <li>
                <Link href="/farmer" className="hover:text-white transition">
                  Kênh Nhà vườn / HTX
                </Link>
              </li>
              <li>
                <Link href="/buyer/my-bids" className="hover:text-white transition">
                  Phiên của Thương lái
                </Link>
              </li>
              <li>
                <Link href="/buyer/wallet" className="hover:text-white transition">
                  Ví Ký quỹ &amp; VietQR
                </Link>
              </li>
              <li>
                <Link href="/logistics" className="hover:text-white transition">
                  Điều phối Xe lạnh &amp; QR
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:text-white transition">
                  Cổng Quản trị &amp; Hậu kiểm
                </Link>
              </li>
            </ul>
          </div>

          {/* Cột 4: Vùng nguyên liệu & Báo chí */}
          <div className="lg:col-span-3 space-y-5">
            <div className="space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                Vùng Nguyên Liệu
              </h3>
              <ul className="space-y-2 text-sm text-emerald-100/80">
                {MEKONG_HUBS.map((hub) => (
                  <li key={hub} className="flex items-start gap-2">
                    <span className="text-emerald-400">•</span>
                    <span>{hub}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-white/10">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Nguồn Tin Liên Kết
              </h4>
              <ul className="space-y-2 text-sm text-emerald-100/80">
                {PRESS_PORTALS.map((portal) => (
                  <li key={portal.href}>
                    <a
                      href={portal.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 hover:text-white transition"
                    >
                      <span>{portal.name}</span>
                      <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Thanh bản quyền phía dưới (luôn chừa vùng bên phải cho nút Hỗ trợ cố định) */}
      <div className="border-t border-white/10 bg-[#0C2518]">
        <div className="max-w-7xl mx-auto pl-4 sm:pl-6 lg:pl-8 pr-4 sm:pr-36 lg:pr-40 pt-4 pb-20 sm:pb-5 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-200/75">
          <span>
            © 2026 <strong className="text-white">AgroBid ĐBSCL</strong> — Đấu
            giá nông sản thời gian thực &amp; chuỗi cung ứng lạnh.
          </span>
          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold transition cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>Lên đầu trang</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
