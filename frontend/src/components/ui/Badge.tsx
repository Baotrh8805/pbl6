import React from "react";

export type BadgeTone = "neutral" | "info" | "success" | "warn" | "error" | "primary" | "accent";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-surface-container text-on-surface-variant border border-surface-container-high",
  info: "bg-primary-fixed/60 text-on-primary-fixed-variant border border-primary-container/20",
  success: "bg-secondary-container/50 text-on-secondary-container border border-secondary/20",
  warn: "bg-tertiary-fixed/60 text-on-tertiary-fixed-variant border border-tertiary/20",
  error: "bg-error-container/60 text-on-error-container border border-error/20",
  primary: "bg-primary-container text-on-primary border border-primary",
  accent: "bg-amber-400 text-amber-950 border border-amber-500/30",
};

export interface BadgeProps {
  label: React.ReactNode;
  tone?: BadgeTone;
  icon?: string;
  className?: string;
}

/** Badge chuẩn hoá hiển thị text + màu nền + icon tuỳ chọn, dùng chung toàn app. */
export const Badge: React.FC<BadgeProps> = ({
  label,
  tone = "neutral",
  icon,
  className = "",
}) => (
  <span
    className={`inline-flex items-center gap-1 text-label-sm font-semibold px-2 py-0.5 rounded-full whitespace-nowrap select-none ${TONE_CLASSES[tone]} ${className}`}
  >
    {icon && (
      <span aria-hidden="true" className="material-symbols-outlined text-[14px] leading-none shrink-0">
        {icon}
      </span>
    )}
    <span>{label}</span>
  </span>
);
