import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Quy Chế & Hướng Dẫn Đấu Giá",
  description:
    "Tìm hiểu quy trình kiểm định ngoại quan AI, cơ chế tạm giữ & hoàn cọc 10% tự động, gia hạn Soft-Close 30 giây, bàn giao QR 2 phía và tiêu chuẩn 5 nông sản ĐBSCL.",
  alternates: {
    canonical: "/guide",
  },
  openGraph: {
    title: "Quy Chế Sàn & Hướng Dẫn Đấu Giá | AgroBid AI",
    description:
      "Hướng dẫn chi tiết 4 bước giao dịch nông sản tươi tại vườn minh bạch: Kiểm định AI, Cọc 10%, Soft-Close +30s và Bàn giao QR hai phía.",
    url: "/guide",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Quy Chế Sàn & Hướng Dẫn Đấu Giá AgroBid AI",
      },
    ],
  },
};

export default function GuideLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
