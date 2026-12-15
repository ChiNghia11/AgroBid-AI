import { NextResponse } from "next/server";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://agrobid.id.vn"
).replace(/\/+$/, "");

export function GET() {
  const body = [
    "User-Agent: *",
    "Allow: /",
    "Allow: /prices",
    "Allow: /guide",
    "Allow: /register",
    "Allow: /favicon.ico",
    "Allow: /icon-48.png",
    "Allow: /icon-192.png",
    "Allow: /icon-512.png",
    "Allow: /apple-touch-icon.png",
    "Allow: /opengraph-image.png",
    "Allow: /manifest.webmanifest",
    "Disallow: /admin",
    "Disallow: /admin/",
    "Disallow: /farmer",
    "Disallow: /farmer/",
    "Disallow: /logistics",
    "Disallow: /logistics/",
    "Disallow: /buyer",
    "Disallow: /buyer/",
    "Disallow: /api/",
    "Disallow: /wallet",
    "Disallow: /sell",
    "Disallow: /login",
    "",
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    `Host: ${SITE_URL}`,
    "",
  ].join("\n");

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
