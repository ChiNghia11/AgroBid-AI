import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Bảng Giá Nông Sản Tham Khảo HTX ĐBSCL",
  description:
    "Tra cứu khoảng giá thu mua tham khảo tại vườn cho Sầu riêng Ri6, Xoài cát Hòa Lộc, Bưởi da xanh, Cam sành Trà Ôn, Dưa hấu không hạt kèm chuẩn bảo quản xe lạnh ĐBSCL.",
  alternates: {
    canonical: "/prices",
  },
  openGraph: {
    title: "Bảng Giá Nông Sản Tham Khảo HTX ĐBSCL | AgroBid AI",
    description:
      "Cập nhật khung giá thu mua tại vườn, quy cách phân hạng và nhiệt độ bảo quản xe lạnh chuẩn Hợp tác xã Đồng bằng sông Cửu Long.",
    url: "/prices",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Bảng Giá Nông Sản Tham Khảo HTX ĐBSCL – AgroBid AI",
      },
    ],
  },
};

export default function PricesLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
