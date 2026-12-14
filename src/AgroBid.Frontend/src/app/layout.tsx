import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "AgroBid – Sàn Đấu Giá Nông Sản & Chuỗi Cung Ứng Lạnh ĐBSCL",
  description:
    "Hệ thống sàn đấu giá nông sản ngắn hạn theo thời gian thực, ví tạm giữ bảo lãnh và điều phối chuỗi cung ứng lạnh Đồng bằng sông Cửu Long.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="antialiased">
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
