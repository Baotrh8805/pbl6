import React from "react";
import { useCountUp } from "../useCountUp.ts";

export interface StatCardProps {
  label: string;
  value: number | string;
  sub?: React.ReactNode;
  tone?: "default" | "success" | "warn";
  icon?: string;
  delta?: { value: number; label?: string } | null;
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sub,
  tone = "default",
  icon,
  delta,
  className = "",
}) => {
  const isNumeric = typeof value === "number";
  const animatedValue = useCountUp(isNumeric ? value : 0);
  const displayValue = isNumeric ? animatedValue.toLocaleString("vi-VN") : value;

  const toneBorder =
    tone === "warn"
      ? "border-error/40 ring-1 ring-error/20"
      : tone === "success"
        ? "border-secondary/40"
        : "border-surface-container-high";

  const toneValueColor =
    tone === "warn"
      ? "text-error"
      : tone === "success"
        ? "text-secondary"
        : "text-on-surface";

  return (
    <div
      className={`admin-stat-card-item rounded-xl border p-3.5 bg-surface-container-lowest shadow-xs transition-colors duration-150 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:opacity-95 aria-disabled:opacity-50 ${toneBorder} ${className}`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 text-xs font-semibold text-outline break-words">
            {label}
          </div>
          {icon && (
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[20px] text-outline shrink-0"
            >
              {icon}
            </span>
          )}
        </div>

        <div className="mt-1.5 flex items-baseline gap-2 flex-wrap">
          <div className={`font-headline-sm text-headline-sm font-bold tracking-tight tabular-nums ${toneValueColor}`}>
            {displayValue}
          </div>

          {delta && delta.value !== 0 && (
            <span
              className={`inline-flex items-center gap-0.5 text-label-sm font-semibold px-1.5 py-0.5 rounded-md ${
                delta.value > 0
                  ? "bg-secondary-container/30 text-secondary"
                  : "bg-error/10 text-error"
              }`}
              title={delta.label || `Biến động: ${delta.value > 0 ? "+" : ""}${delta.value}%`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                {delta.value > 0 ? "trending_up" : "trending_down"}
              </span>
              <span>{delta.value > 0 ? `+${delta.value}%` : `${delta.value}%`}</span>
            </span>
          )}
        </div>
      </div>

      {sub && <div className="mt-2 text-body-sm text-on-surface-variant break-words">{sub}</div>}
    </div>
  );
};
