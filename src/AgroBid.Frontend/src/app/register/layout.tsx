import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Đăng Ký Tài Khoản Tham Gia Sàn Đấu Giá",
  description:
    "Đăng ký tài khoản Nhà vườn HTX, Thương lái thu mua hoặc Đơn vị vận chuyển xe lạnh trên AgroBid AI để tham gia đấu giá nông sản trực tuyến ĐBSCL.",
  alternates: {
    canonical: "/register",
  },
  openGraph: {
    title: "Đăng Ký Tài Khoản Tham Gia | AgroBid AI",
    description:
      "Tạo tài khoản theo vai trò Nhà vườn, Thương lái hoặc Đơn vị xe lạnh để giao dịch nông sản tươi minh bạch trên sàn AgroBid AI.",
    url: "/register",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Đăng Ký Tài Khoản AgroBid AI",
      },
    ],
  },
};

export default function RegisterLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
