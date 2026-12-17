import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";

export interface AgriNewsItem {
  id: string;
  title: string;
  summary: string;
  link: string;
  imageUrl: string | null;
  source: string;
  sourceDomain: string;
  category: string;
  publishedAt: string;
  publishedTimestamp: number;
}

interface FeedDefinition {
  url: string;
  source: string;
  sourceDomain: string;
  category: string;
  requireAgriFilter?: boolean;
}

const RSS_FEEDS: FeedDefinition[] = [
  {
    url: "https://nongnghiepmoitruong.vn/thi-truong-nong-san.rss",
    source: "Báo Nông nghiệp & Môi trường",
    sourceDomain: "nongnghiepmoitruong.vn",
    category: "Thị trường nông sản",
  },
  {
    url: "https://danviet.vn/rss/nha-nong-1009.rss",
    source: "Báo Dân Việt",
    sourceDomain: "danviet.vn",
    category: "Nhà nông & Vùng trồng",
  },
  {
    url: "https://vietnamnet.vn/rss/kinh-doanh.rss",
    source: "VietNamNet Kinh doanh",
    sourceDomain: "vietnamnet.vn",
    category: "Thị trường nông sản",
    requireAgriFilter: true,
  },
  {
    url: "https://vneconomy.vn/tieu-diem.rss",
    source: "VnEconomy",
    sourceDomain: "vneconomy.vn",
    category: "Kinh tế nông nghiệp",
    requireAgriFilter: true,
  },
  {
    url: "https://tuoitre.vn/rss/kinh-doanh.rss",
    source: "Báo Tuổi Trẻ",
    sourceDomain: "tuoitre.vn",
    category: "Kinh tế nông nghiệp",
    requireAgriFilter: true,
  },
  {
    url: "https://tuoitre.vn/rss/thoi-su.rss",
    source: "Báo Tuổi Trẻ",
    sourceDomain: "tuoitre.vn",
    category: "Thời sự & Vùng trồng",
    requireAgriFilter: true,
  },
  {
    url: "https://thanhnien.vn/rss/kinh-te.rss",
    source: "Báo Thanh Niên",
    sourceDomain: "thanhnien.vn",
    category: "Thị trường & Xuất khẩu",
    requireAgriFilter: true,
  },
  {
    url: "https://baochinhphu.vn/kinh-te.rss",
    source: "Báo Chính phủ",
    sourceDomain: "baochinhphu.vn",
    category: "Chính sách nông nghiệp",
    requireAgriFilter: true,
  },
];

const CORE_AGRI_KEYWORDS = [
  "nông sản",
  "nông nghiệp",
  "trái cây",
  "cây ăn trái",
  "sầu riêng",
  "xoài",
  "bưởi",
  "cam sành",
  "dưa hấu",
  "rau quả",
  "lúa gạo",
  "gạo",
  "cà phê",
  "hồ tiêu",
  "ca cao",
  "thủy sản",
  "tôm",
  "cá tra",
  "hợp tác xã",
  "nhà vườn",
  "nông dân",
  "trồng trọt",
  "khuyến nông",
  "xuất khẩu",
  "thu hoạch",
  "chuỗi lạnh",
  "mã số vùng trồng",
  "vùng nguyên liệu",
  "truy xuất",
  "vietgap",
  "eudr",
];

const MEKONG_REGION_BONUS = [
  "đbscl",
  "đồng bằng sông cửu long",
  "tiền giang",
  "đồng tháp",
  "bến tre",
  "vĩnh long",
  "hậu giang",
  "cần thơ",
  "an giang",
  "trà vinh",
  "sóc trăng",
];

const NON_AGRI_BLOCKLIST = [
  "ngân hàng",
  "lãi suất",
  "chứng khoán",
  "bất động sản",
  "máy bay",
  "đầu tư công",
  "xổ số",
  "bóng đá",
  "đô thị cổ",
  "bảo tàng",
  "du lịch",
  "hoa hậu",
  "chuỗi bánh",
  "quán cà phê",
];

const CACHE_TTL_MS = 15 * 60 * 1000;
let cachedPayload: {
  items: AgriNewsItem[];
  fetchedAt: string;
  live: boolean;
  sources: string[];
  expiresAt: number;
} | null = null;

function decodeHtmlEntities(input: string): string {
  const once = input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&ndash;|&mdash;/gi, "–")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCharCode(n) : "";
    });
  return once.replace(/&amp;/gi, "&").replace(/&quot;/gi, '"');
}

function stripTags(input: string): string {
  return decodeHtmlEntities(input)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = block.match(regex);
  return match ? match[1].trim() : "";
}

function isSafeHttpUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function extractImageUrl(itemXml: string, rawDescription: string): string | null {
  const imageTag = stripTags(extractTag(itemXml, "image"));
  if (isSafeHttpUrl(imageTag)) return imageTag;

  const enclosureMatch = itemXml.match(/<enclosure[^>]+url=["']([^"']+)["']/i);
  if (enclosureMatch) {
    const u = decodeHtmlEntities(enclosureMatch[1]).trim();
    if (isSafeHttpUrl(u)) return u;
  }

  const mediaMatch = itemXml.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i);
  if (mediaMatch) {
    const u = decodeHtmlEntities(mediaMatch[1]).trim();
    if (isSafeHttpUrl(u)) return u;
  }

  const decodedDesc = decodeHtmlEntities(rawDescription);
  const imgMatch = decodedDesc.match(/<img[^>]+(?:src|data-original)=["']([^"']+)["']/i);
  if (imgMatch) {
    const u = decodeHtmlEntities(imgMatch[1]).trim();
    if (isSafeHttpUrl(u)) return u;
  }

  return null;
}

function parsePubDate(raw: string): { iso: string; ts: number } {
  const cleaned = stripTags(raw).replace(/\s+\+07:00$/, "+07:00");
  const parsed = Date.parse(cleaned);
  if (!Number.isNaN(parsed)) {
    return { iso: new Date(parsed).toISOString(), ts: parsed };
  }
  const now = Date.now();
  return { iso: new Date(now).toISOString(), ts: now };
}

function relevanceScore(item: AgriNewsItem): number {
  const hay = `${item.title} ${item.summary}`.toLowerCase();
  let score = 0;
  let coreHits = 0;
  for (const kw of CORE_AGRI_KEYWORDS) {
    if (hay.includes(kw)) {
      coreHits += 1;
      score += 4;
    }
  }
  if (coreHits > 0) {
    for (const reg of MEKONG_REGION_BONUS) {
      if (hay.includes(reg)) score += 3;
    }
  }
  if (item.imageUrl) score += 1;
  return score;
}

function matchesAgriTopic(title: string, summary: string, strict: boolean): boolean {
  const hay = `${title} ${summary}`.toLowerCase();
  const hasCoreAgri = CORE_AGRI_KEYWORDS.some((w) => hay.includes(w));
  const isBlocked = NON_AGRI_BLOCKLIST.some((w) => hay.includes(w));
  if (isBlocked) return false;
  if (strict) return hasCoreAgri;
  return hasCoreAgri;
}

async function fetchSingleFeed(feed: FeedDefinition): Promise<AgriNewsItem[]> {
  const res = await fetch(feed.url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; AgroBidPressReader/1.0)",
      Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    },
    signal: AbortSignal.timeout(7000),
    redirect: "follow",
    cache: "no-store",
  });

  if (!res.ok) return [];
  const xml = await res.text();
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

  const parsedItems: AgriNewsItem[] = [];
  for (const block of itemMatches.slice(0, 120)) {
    const rawTitle = extractTag(block, "title");
    const rawLink = extractTag(block, "link");
    const rawDesc = extractTag(block, "description");
    const rawDate = extractTag(block, "pubDate");

    const title = stripTags(rawTitle);
    const link = stripTags(rawLink);
    const summary = stripTags(rawDesc).slice(0, 220);

    if (!title || !isSafeHttpUrl(link)) continue;
    if (!matchesAgriTopic(title, summary, Boolean(feed.requireAgriFilter))) continue;

    const { iso, ts } = parsePubDate(rawDate);
    const imageUrl = extractImageUrl(block, rawDesc);

    const urlHash = createHash("sha256").update(link).digest("hex").slice(0, 16);

    parsedItems.push({
      id: `${feed.sourceDomain}-${urlHash}`,
      title,
      summary: summary.length >= 218 ? `${summary.replace(/\s+\S*$/, "")}…` : summary,
      link,
      imageUrl,
      source: feed.source,
      sourceDomain: feed.sourceDomain,
      category: feed.category,
      publishedAt: iso,
      publishedTimestamp: ts,
    });
  }

  return parsedItems;
}

export async function GET(request: NextRequest) {
  const forceRefresh = request.nextUrl.searchParams.get("force") === "1";

  if (!forceRefresh && cachedPayload && Date.now() < cachedPayload.expiresAt) {
    return NextResponse.json(
      {
        items: cachedPayload.items,
        fetchedAt: cachedPayload.fetchedAt,
        live: cachedPayload.live,
        sources: cachedPayload.sources,
        cached: true,
      },
      { headers: { "Cache-Control": cachedPayload.live ? "public, max-age=300" : "no-store" } }
    );
  }

  const settled = await Promise.allSettled(RSS_FEEDS.map(fetchSingleFeed));
  const merged: AgriNewsItem[] = [];
  const seenLinks = new Set<string>();

  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    for (const item of result.value) {
      const key = item.link.replace(/\/$/, "").toLowerCase();
      if (seenLinks.has(key)) continue;
      seenLinks.add(key);
      merged.push(item);
    }
  }

  // Sắp xếp trong từng nguồn theo độ liên quan nông sản + thời gian mới nhất, rồi trộn xen kẽ đa nguồn
  const bySource = new Map<string, AgriNewsItem[]>();
  for (const item of merged) {
    const list = bySource.get(item.source) || [];
    list.push(item);
    bySource.set(item.source, list);
  }

  for (const list of bySource.values()) {
    list.sort((a, b) => {
      const scoreDiff = relevanceScore(b) - relevanceScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      return b.publishedTimestamp - a.publishedTimestamp;
    });
  }

  const orderedSources = Array.from(new Set(RSS_FEEDS.map((f) => f.source))).filter(
    (src) => (bySource.get(src)?.length ?? 0) > 0
  );

  const items: AgriNewsItem[] = [];
  let round = 0;
  while (items.length < 12) {
    let addedInRound = false;
    for (const src of orderedSources) {
      const bucket = bySource.get(src);
      if (bucket && round < bucket.length) {
        items.push(bucket[round]);
        addedInRound = true;
        if (items.length >= 12) break;
      }
    }
    if (!addedInRound) break;
    round += 1;
  }

  const fetchedAt = new Date().toISOString();
  const live = items.length > 0;
  const sources = orderedSources;

  if (live) {
    cachedPayload = {
      items,
      fetchedAt,
      live,
      sources,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
  }

  return NextResponse.json(
    {
      items,
      fetchedAt,
      live,
      sources,
      cached: false,
    },
    { headers: { "Cache-Control": live ? "public, max-age=300" : "no-store" } }
  );
}
