import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { AppShell } from "@/components/AppShell";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://agrobid.id.vn"
).replace(/\/+$/, "");

const GOOGLE_VERIFICATION =
  process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() || undefined;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "AgroBid AI",
  title: {
    default: "AgroBid AI – Sàn Đấu Giá Nông Sản ĐBSCL Trực Tuyến",
    template: "%s | AgroBid AI",
  },
  description:
    "Sàn đấu giá nông sản tươi tại vườn theo thời gian thực cho Hợp tác xã, Thương lái và Xe lạnh ĐBSCL. Kiểm định ngoại quan AI thị giác sâu, ký quỹ 10% tự động và bàn giao QR 2 phía.",
  keywords: [
    "AgroBid",
    "AgroBid AI",
    "đấu giá nông sản ĐBSCL",
    "sàn nông sản Đồng bằng sông Cửu Long",
    "sầu riêng Ri6 Cai Lậy",
    "xoài cát Hòa Lộc",
    "bưởi da xanh Bến Tre",
    "chuỗi cung ứng lạnh nông sản",
    "kiểm định nông sản AI",
  ],
  authors: [{ name: "Nguyễn Chí Nghĩa – AgroBid AI" }],
  creator: "AgroBid AI",
  publisher: "AgroBid AI",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: "/favicon.ico" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    url: SITE_URL,
    siteName: "AgroBid AI",
    title: "AgroBid AI – Sàn Đấu Giá Nông Sản ĐBSCL Trực Tuyến",
    description:
      "Kết nối trực tiếp Nhà vườn HTX, Thương lái và Xe lạnh ĐBSCL. Kiểm định AI thị giác sâu, đấu giá SignalR thời gian thực, ký quỹ 10% và bàn giao QR 2 phía.",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "AgroBid AI – Sàn Đấu Giá Nông Sản Trực Tuyến ĐBSCL",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AgroBid AI – Sàn Đấu Giá Nông Sản ĐBSCL Trực Tuyến",
    description:
      "Đấu giá nông sản tươi tại vườn minh bạch theo thời gian thực, tích hợp AI kiểm định chất lượng và điều phối chuỗi cung ứng lạnh ĐBSCL.",
    images: ["/opengraph-image.png"],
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
      "@id": `${SITE_URL}/#organization`,
      name: "AgroBid AI",
      alternateName: ["AgroBid", "AgroBid ĐBSCL"],
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/icon-512.png`,
        width: 512,
        height: 512,
      },
      sameAs: ["https://github.com/ChiNghia11/AgroBid-AI"],
      description:
        "Sàn giao dịch đấu giá nông sản tươi tại vườn theo thời gian thực và điều phối chuỗi cung ứng lạnh vùng Đồng bằng sông Cửu Long.",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: "AgroBid AI",
      alternateName: ["AgroBid", "Sàn Nông Sản ĐBSCL"],
      url: SITE_URL,
      inLanguage: "vi-VN",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    {
      "@type": "SiteNavigationElement",
      name: "Chợ đấu giá trực tuyến",
      url: `${SITE_URL}/`,
    },
    {
      "@type": "SiteNavigationElement",
      name: "Bảng giá nông sản tham khảo HTX",
      url: `${SITE_URL}/prices`,
    },
    {
      "@type": "SiteNavigationElement",
      name: "Quy chế sàn & Hướng dẫn đấu giá",
      url: `${SITE_URL}/guide`,
    },
    {
      "@type": "SiteNavigationElement",
      name: "Đăng ký tài khoản tham gia",
      url: `${SITE_URL}/register`,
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
