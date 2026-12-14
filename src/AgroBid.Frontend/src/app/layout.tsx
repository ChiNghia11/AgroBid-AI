import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { AppShell } from "@/components/AppShell";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  "https://agrobid-dbscl-2026.malaysiawest.cloudapp.azure.com"
).replace(/\/+$/, "");

const GOOGLE_VERIFICATION =
  process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() || undefined;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "AgroBid – Sàn Đấu Giá Nông Sản & Chuỗi Cung Ứng Lạnh ĐBSCL",
    template: "%s | AgroBid ĐBSCL",
  },
  description:
    "Nền tảng đấu giá nông sản tươi tại vườn theo thời gian thực cho Hợp tác xã, Thương lái và Đơn vị xe lạnh Đồng bằng sông Cửu Long. Tích hợp AI kiểm định ngoại quan, ví tạm giữ ký quỹ 10% và bàn giao QR 2 phía.",
  keywords: [
    "AgroBid",
    "đấu giá nông sản ĐBSCL",
    "sàn nông sản Đồng bằng sông Cửu Long",
    "sầu riêng Ri6 Cai Lậy",
    "xoài cát Hòa Lộc",
    "bưởi da xanh Bến Tre",
    "chuỗi cung ứng lạnh nông sản",
    "kiểm định nông sản AI",
  ],
  authors: [{ name: "Nguyễn Chí Nghĩa – AgroBid AI" }],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    url: SITE_URL,
    siteName: "AgroBid – Sàn Nông Sản ĐBSCL",
    title: "AgroBid – Sàn Đấu Giá Nông Sản & Chuỗi Cung Ứng Lạnh ĐBSCL",
    description:
      "Kết nối trực tiếp Nhà vườn HTX, Thương lái và Xe lạnh ĐBSCL. Kiểm định ngoại quan bằng AI, đấu giá SignalR thời gian thực, ký quỹ 10% và bàn giao QR 2 phía.",
    images: [
      {
        url: `${SITE_URL}/images/saurieng.jpg`,
        width: 1200,
        height: 630,
        alt: "AgroBid – Sàn Đấu Giá Nông Sản Tươi Tại Vườn ĐBSCL",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AgroBid – Sàn Đấu Giá Nông Sản & Chuỗi Cung Ứng Lạnh ĐBSCL",
    description:
      "Đấu giá nông sản tươi tại vườn minh bạch theo thời gian thực, tích hợp AI kiểm định chất lượng và điều phối chuỗi cung ứng lạnh ĐBSCL.",
    images: [`${SITE_URL}/images/saurieng.jpg`],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  verification: GOOGLE_VERIFICATION
    ? { google: GOOGLE_VERIFICATION }
    : undefined,
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "AgroBid ĐBSCL",
      url: SITE_URL,
      logo: `${SITE_URL}/images/saurieng.jpg`,
      description:
        "Sàn giao dịch đấu giá nông sản ngắn hạn theo thời gian thực và điều phối chuỗi cung ứng lạnh vùng Đồng bằng sông Cửu Long.",
    },
    {
      "@type": "WebSite",
      name: "AgroBid – Sàn Đấu Giá Nông Sản ĐBSCL",
      url: SITE_URL,
      inLanguage: "vi-VN",
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
