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
  Headphones,
} from "lucide-react";

const MEKONG_HUBS = [
  "Cai Lậy, Tiền Giang (Sầu riêng Ri6)",
  "Cao Lãnh, Đồng Tháp (Xoài cát Hòa Lộc)",
  "Chợ Lách, Bến Tre (Bưởi da xanh)",
  "Trà Ôn, Vĩnh Long (Cam sành)",
  "Long Mỹ, Hậu Giang (Dưa hấu không hạt)",
];

const PRESS_PORTALS = [
  {
    name: "Báo Nông nghiệp & Môi trường",
    href: "https://nongnghiepmoitruong.vn",
  },
  {
    name: "Báo Dân Việt (Hội Nông dân VN)",
    href: "https://danviet.vn/nha-nong.htm",
  },
  {
    name: "VnExpress – Chuyên mục Kinh doanh",
    href: "https://vnexpress.net/kinh-doanh",
  },
];

/**
 * Footer chuẩn tổ chức sàn giao dịch nông sản (tham khảo bố cục đa cột eNAM & Royal FloraHolland).
 * Giữ bản sắc xanh rừng của AgroBid, liên kết thật 100%, chừa khoảng trống dưới phải cho nút Hỗ trợ trực tuyến.
 */
export function SiteFooter() {
  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <footer className="bg-[#113120] text-emerald-100/90 border-t-4 border-[#1F6A43] mt-14">
      <div className="max-w-7xl mx-auto px-4 py-11">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8">
          {/* Cột 1: Nhận diện thương hiệu & đơn vị vận hành */}
          <div className="lg:col-span-4 space-y-3.5">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              <div className="w-9 h-9 rounded-xl bg-[#1F6A43] text-white flex items-center justify-center shadow-xs">
                <Leaf className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <span className="font-black text-lg text-white block">
                  AgroBid
                </span>
                <span className="text-[10px] font-semibold text-emerald-300 uppercase tracking-wider block">
                  Sàn Nông Sản &amp; Chuỗi Lạnh ĐBSCL
                </span>
              </div>
            </Link>

            <p className="text-xs text-emerald-100/75 leading-relaxed">
              Nền tảng đấu giá nông sản tươi tại vườn theo thời gian thực dành cho
              Hợp tác xã, Thương lái và Đơn vị vận chuyển xe lạnh vùng Đồng bằng
              sông Cửu Long. Tích hợp kiểm định ngoại quan bằng thị giác máy tính
              và cơ chế ký quỹ bảo lãnh 10%.
            </p>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] font-semibold text-emerald-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>Môi trường thử nghiệm Sandbox — Đồ án 2</span>
            </div>

            <div className="space-y-1.5 pt-1 text-xs text-emerald-100/80">
              <p className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-emerald-300 shrink-0 mt-0.5" />
                <span>Trung tâm Điều phối Sàn AgroBid, TP. Cần Thơ, Việt Nam</span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>Phiên trực tuyến 24/7 • Hỗ trợ điều phối 05:30 – 22:00</span>
              </p>
              <p className="flex items-center gap-2">
                <Headphones className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>Hỗ trợ trực tuyến ngay góc dưới phải màn hình</span>
              </p>
            </div>
          </div>

          {/* Cột 2: Sàn giao dịch & Tra cứu */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Sàn Giao Dịch
            </h3>
            <ul className="space-y-2 text-xs text-emerald-100/80">
              <li>
                <Link href="/" className="hover:text-white transition">
                  Chợ đấu giá trực tuyến
                </Link>
              </li>
              <li>
                <Link href="/prices" className="hover:text-white transition">
                  Bảng giá tham khảo HTX
                </Link>
              </li>
              <li>
                <Link href="/guide" className="hover:text-white transition">
                  Quy chế &amp; Tiêu chuẩn lạnh
                </Link>
              </li>
              <li>
                <Link href="/register" className="hover:text-white transition">
                  Đăng ký thành viên
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white transition">
                  Đăng nhập hệ thống
                </Link>
              </li>
            </ul>
          </div>

          {/* Cột 3: Cổng nghiệp vụ theo vai trò */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Cổng Nghiệp Vụ Vai Trò
            </h3>
            <ul className="space-y-2 text-xs text-emerald-100/80">
              <li>
                <Link href="/farmer" className="hover:text-white transition">
                  Kênh Nhà vườn / Hợp tác xã (Đăng lô &amp; QR)
                </Link>
              </li>
              <li>
                <Link href="/buyer/my-bids" className="hover:text-white transition">
                  Cổng Thương lái (Phiên đã tham gia)
                </Link>
              </li>
              <li>
                <Link href="/buyer/wallet" className="hover:text-white transition">
                  Ví Ký quỹ Escrow &amp; Nạp/Rút VietQR
                </Link>
              </li>
              <li>
                <Link href="/logistics" className="hover:text-white transition">
                  Điều phối Xe lạnh &amp; Tất toán QR tại vườn
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:text-white transition">
                  Cổng Quản trị &amp; Hậu kiểm AI
                </Link>
              </li>
            </ul>
          </div>

          {/* Cột 4: Vùng nguyên liệu ĐBSCL & Báo chí liên kết */}
          <div className="lg:col-span-3 space-y-4">
            <div className="space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                Vùng Nguyên Liệu Trọng Điểm
              </h3>
              <ul className="space-y-1.5 text-xs text-emerald-100/75">
                {MEKONG_HUBS.map((hub) => (
                  <li key={hub} className="flex items-start gap-1.5">
                    <span className="text-emerald-400 mt-0.5">•</span>
                    <span>{hub}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Nguồn Tin Báo Chí Liên Kết
              </h4>
              <ul className="space-y-1.5 text-xs text-emerald-100/80">
                {PRESS_PORTALS.map((portal) => (
                  <li key={portal.href}>
                    <a
                      href={portal.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-white transition"
                    >
                      <span>{portal.name}</span>
                      <ExternalLink className="w-3 h-3 opacity-75" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Thanh bản quyền & tuân thủ phía dưới (chừa khoảng trống bên phải cho nút Hỗ trợ trực tuyến) */}
      <div className="border-t border-white/10 bg-[#0C2518]">
        <div className="max-w-7xl mx-auto px-4 pt-4 pb-16 sm:pb-4 sm:pr-52 flex flex-wrap items-center justify-between gap-3 text-[11px] text-emerald-200/70">
          <span>
            © 2026 <strong className="text-white">AgroBid ĐBSCL</strong> — Hệ
            thống Đấu giá Nông sản Thời gian thực &amp; Chuỗi Cung ứng Lạnh.
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <span>SignalR Real-time • AI Vision • Escrow VietQR • QR 2 phía</span>
            <button
              type="button"
              onClick={scrollToTop}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-white font-semibold transition cursor-pointer"
            >
              <ArrowUp className="w-3 h-3" />
              <span>Lên đầu trang</span>
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
