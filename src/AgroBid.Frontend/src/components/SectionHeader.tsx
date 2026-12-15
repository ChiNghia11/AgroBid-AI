import React from "react";

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  count?: number;
  action?: React.ReactNode;
  size?: "lg" | "md";
  className?: string;
}

/**
 * Tiêu đề phân cụm dùng chung trên toàn hệ thống AgroBid.
 * Tạo điểm neo thị giác rõ ràng (thanh nhấn xanh bên trái + tiêu đề lớn + tối đa 1 dòng mô tả),
 * giúp người dùng nhận diện nhanh từng cụm chức năng mà không bị rối chữ.
 */
export function SectionHeader({
  title,
  subtitle,
  eyebrow,
  count,
  action,
  size = "md",
  className = "",
}: SectionHeaderProps) {
  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-end justify-between gap-3 ${className}`}
    >
      <div className="border-l-4 border-[#1F6A43] pl-3.5 space-y-1 min-w-0">
        {eyebrow && (
          <p className="text-xs font-bold uppercase tracking-wider text-[#1F6A43]">
            {eyebrow}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h2
            className={`font-extrabold text-[#143D28] tracking-tight leading-snug ${
              size === "lg" ? "text-xl sm:text-2xl" : "text-lg sm:text-xl"
            }`}
          >
            {title}
          </h2>
          {typeof count === "number" && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#1F6A43]/10 text-[#143D28] text-xs font-bold tabular-nums">
              {count}
            </span>
          )}
        </div>
        {subtitle && (
          <p className="text-sm text-stone-600 leading-relaxed max-w-3xl">
            {subtitle}
          </p>
        )}
      </div>

      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
