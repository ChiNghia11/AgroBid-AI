import React from "react";
import Link from "next/link";
import { ShieldCheck, Clock, Wallet, Truck, CheckCircle2 } from "lucide-react";

const CROP_STANDARDS = [
  {
    name: "Sầu riêng Ri6",
    region: "Cai Lậy, Tiền Giang",
    temp: "13.5°C",
    spec: "2–4 kg/trái, cơm vàng nghệ, hạt lép; vỏ gai nở đều, không thối cuống hay nứt vỡ.",
  },
  {
    name: "Xoài cát Hòa Lộc",
    region: "Cao Lãnh, Đồng Tháp",
    temp: "12.5°C",
    spec: "350–500 g/trái, vỏ xanh phấn mịn hoặc vàng tươi đồng nhất, không đốm thán thư.",
  },
  {
    name: "Bưởi da xanh",
    region: "Chợ Lách, Bến Tre",
    temp: "14.0°C",
    spec: "1,2–1,6 kg/trái, vỏ xanh căng bóng, ruột hồng đỏ mọng nước, không sâu đục quả.",
  },
  {
    name: "Cam sành Trà Ôn",
    region: "Trà Ôn, Vĩnh Long",
    temp: "11.5°C",
    spec: "Loại 1 (4–5 trái/kg), vỏ sần bóng, cuống tươi, ruột vàng cam mọng nước.",
  },
  {
    name: "Dưa hấu không hạt",
    region: "Long Mỹ, Hậu Giang",
    temp: "12.0°C",
    spec: "2,5–4 kg/trái, vỏ xanh sọc rõ nét cứng cáp, ruột đỏ son giòn đặc.",
  },
];

export default function GuidePage() {
  return (
    <div className="space-y-8">
      <section className="bg-white rounded-2xl border border-[#DCE3D7] p-7 space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-[#1F6A43]">
          Quy chế vận hành sàn AgroBid
        </p>
        <h1 className="text-2xl font-black text-[#143D28]">
          Hướng Dẫn Tham Gia Đấu Giá &amp; Quy Định Bảo Lãnh Cọc
        </h1>
        <p className="text-sm text-stone-600 max-w-3xl leading-relaxed">
          Quy trình giao dịch giữa Nhà vườn, Thương lái và Đơn vị vận chuyển
          được thiết kế khép kín nhằm đảm bảo minh bạch chất lượng hàng hóa và
          an toàn dòng tiền.
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#DCE3D7] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-[#143D28]">
            1. Kiểm định &amp; Hậu kiểm lô hàng
          </h2>
          <p className="text-xs text-stone-600 leading-relaxed">
            Nhà vườn tải ảnh lô nông sản lên hệ thống để phân tích ngoại quan,
            chấm độ đồng đều và tỷ lệ lỗi. Hồ sơ đạt tiêu chuẩn được quản trị
            viên hậu kiểm trước khi mở phiên công khai.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE3D7] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
            <Wallet className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-[#143D28]">
            2. Tạm giữ cọc 10% tự động
          </h2>
          <p className="text-xs text-stone-600 leading-relaxed">
            Khi Thương lái đặt giá hợp lệ, hệ thống tạm khóa 10% giá trị đặt
            trong Ví tạm giữ. Ngay khi có Thương lái khác trả giá cao hơn, 100%
            tiền cọc của người trước được hoàn trả tức thì.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE3D7] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-[#143D28]">
            3. Gia hạn tự động giây cuối
          </h2>
          <p className="text-xs text-stone-600 leading-relaxed">
            Nếu có lượt trả giá hợp lệ trong 15 giây cuối cùng, đồng hồ tự động
            cộng thêm 30 giây (tối đa 3 lần gia hạn) để đảm bảo công bằng cho
            tất cả người mua, đồng thời không vượt quá hạn độ tươi nông sản.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE3D7] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#1F6A43] flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-[#143D28]">
            4. Bàn giao mã QR hai phía tại vườn
          </h2>
          <p className="text-xs text-stone-600 leading-relaxed">
            Sau khi chốt phiên, Nhà vườn xác nhận sẵn sàng bàn giao để cấp mã
            QR. Đơn vị vận chuyển kiểm tra hàng thực tế, quét mã QR để giải ngân
            cho Nhà vườn hoặc hoàn cọc nếu hàng sai lệch chất lượng.
          </p>
        </div>
      </section>

      <section className="bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-4">
        <h2 className="text-base font-bold text-[#143D28]">
          Tiêu chuẩn 5 mặt hàng nông sản chủ lực ĐBSCL
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {CROP_STANDARDS.map((crop) => (
            <div
              key={crop.name}
              className="p-4 rounded-xl bg-[#F6F8F4] border border-[#DCE3D7] space-y-1.5 text-xs"
            >
              <strong className="text-[#143D28] block text-sm">
                {crop.name}
              </strong>
              <span className="text-[11px] text-stone-500 block">
                {crop.region} • Chuẩn lạnh {crop.temp}
              </span>
              <p className="text-stone-600 leading-relaxed pt-1">{crop.spec}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-[#143D28] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#1F6A43]" />
            Sẵn sàng tham gia giao dịch trên sàn?
          </h3>
          <p className="text-xs text-stone-600">
            Đăng ký tài khoản Nhà vườn, Thương lái hoặc Đơn vị vận chuyển để sử
            dụng đầy đủ chức năng.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/register"
            className="px-4 py-2.5 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold transition"
          >
            Đăng ký tài khoản
          </Link>
          <Link
            href="/"
            className="px-4 py-2.5 rounded-xl border border-[#1F6A43] text-[#1F6A43] hover:bg-white text-xs font-bold transition"
          >
            Xem chợ đấu giá
          </Link>
        </div>
      </section>
    </div>
  );
}
