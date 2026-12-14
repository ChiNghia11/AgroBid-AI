import { NextResponse } from "next/server";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  "https://agrobid-dbscl-2026.malaysiawest.cloudapp.azure.com"
).replace(/\/+$/, "");

export function GET() {
  const now = new Date().toISOString();
  const urls = [
    { loc: `${SITE_URL}/`, changefreq: "hourly", priority: "1.0" },
    { loc: `${SITE_URL}/prices`, changefreq: "daily", priority: "0.9" },
    { loc: `${SITE_URL}/guide`, changefreq: "weekly", priority: "0.8" },
    { loc: `${SITE_URL}/register`, changefreq: "monthly", priority: "0.6" },
  ];

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls
      .map(
        (u) =>
          `  <url>\n` +
          `    <loc>${u.loc}</loc>\n` +
          `    <lastmod>${now}</lastmod>\n` +
          `    <changefreq>${u.changefreq}</changefreq>\n` +
          `    <priority>${u.priority}</priority>\n` +
          `  </url>`
      )
      .join("\n") +
    `\n</urlset>\n`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
