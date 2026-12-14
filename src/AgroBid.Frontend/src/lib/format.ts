const rawApiBase = process.env.NEXT_PUBLIC_API_BASE?.trim();

export const API_BASE =
  rawApiBase === "SAME_ORIGIN" || rawApiBase === "/"
    ? ""
    : (rawApiBase || "http://localhost:5278").replace(/\/+$/, "");

const rawAiBase = process.env.NEXT_PUBLIC_AI_BASE?.trim();

export const AI_BASE =
  rawAiBase === "SAME_ORIGIN" || rawAiBase === "/"
    ? ""
    : (rawAiBase || "http://localhost:8000").replace(/\/+$/, "");

export function formatNumber(value: number | undefined | null): string {
  return new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
}

export function formatVnd(value: number | undefined | null): string {
  return `${formatNumber(value)} đ`;
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return "—";
  const normalized = iso.endsWith("Z") ? iso : `${iso}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function parseUtcMs(iso: string | undefined | null): number {
  if (!iso) return Date.now();
  const normalized = iso.endsWith("Z") ? iso : `${iso}Z`;
  const ms = new Date(normalized).getTime();
  return Number.isNaN(ms) ? Date.now() : ms;
}

export function formatCountdown(remainingSeconds: number): string {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const hrs = String(Math.floor(safe / 3600)).padStart(2, "0");
  const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, "0");
  const secs = String(safe % 60).padStart(2, "0");
  return `${hrs}:${mins}:${secs}`;
}

export function resolveImageUrl(url?: string | null, cropName?: string): string {
  if (url && url.trim().length > 0) {
    const trimmed = url.trim();
    // Chuyển mọi ảnh Bounding Box (/outputs/...) đi qua cùng cổng Backend (:5278/outputs)
    // để tránh lỗi cross-port / IPv6 localhost:8000 trên trình duyệt
    const aiOutputMatch = trimmed.match(/\/outputs\/([^?#\s]+)/i);
    if (aiOutputMatch) {
      return `${API_BASE}/outputs/${aiOutputMatch[1]}`;
    }
    if (
      trimmed.startsWith("data:") ||
      trimmed.startsWith("http://") ||
      trimmed.startsWith("https://")
    ) {
      return trimmed;
    }
    if (trimmed.startsWith("./images/")) {
      return `${API_BASE}/${trimmed.slice(2)}`;
    }
    if (trimmed.startsWith("/images/")) {
      return `${API_BASE}${trimmed}`;
    }
  }

  const lower = (cropName || "").toLowerCase();
  if (lower.includes("sầu") || lower.includes("sau"))
    return `${API_BASE}/images/saurieng.jpg`;
  if (lower.includes("xoài") || lower.includes("xoai"))
    return `${API_BASE}/images/xoai.jpg`;
  if (lower.includes("bưởi") || lower.includes("buoi"))
    return `${API_BASE}/images/buoi.jpg`;
  if (lower.includes("cam")) return `${API_BASE}/images/cam.jpg`;
  if (lower.includes("dưa") || lower.includes("dua"))
    return `${API_BASE}/images/duahau.jpg`;
  return `${API_BASE}/images/saurieng.jpg`;
}

export function gradeLabel(grade?: string | null): {
  text: string;
  badgeClass: string;
} {
  switch (grade) {
    case "GradeA_Premium":
      return {
        text: "Hạng A – Thượng hạng",
        badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
      };
    case "GradeB_Standard":
      return {
        text: "Hạng B – Tiêu chuẩn",
        badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
      };
    case "GradeC_Processing":
      return {
        text: "Hạng C – Chế biến",
        badgeClass: "bg-orange-100 text-orange-900 border-orange-300",
      };
    default:
      return {
        text: "Chưa đạt chuẩn",
        badgeClass: "bg-rose-100 text-rose-900 border-rose-300",
      };
  }
}

export function shortGuid(id?: string | null): string {
  if (!id) return "Chưa có người dẫn đầu";
  return `${id.slice(0, 8).toUpperCase()}…${id.slice(-4).toUpperCase()}`;
}
