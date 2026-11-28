import React from "react";

export type CardVariant = "default" | "subtle" | "danger";
export type CardPadding = "none" | "sm" | "md" | "lg";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "border-surface-container-high bg-surface-container-lowest shadow-xs",
  subtle: "border-surface-container-high/60 bg-surface-container-low/50",
  danger: "border-error/40 bg-error/5 shadow-xs",
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-3.5",
  md: "p-4 sm:p-5",
  lg: "p-6",
};

/** Khung card chuẩn dùng chung cho cả Learner và Admin. */
export const Card: React.FC<CardProps> = ({
  variant = "default",
  padding = "md",
  className = "",
  children,
  ...props
}) => (
  <div
    className={`rounded-2xl border ${VARIANT_CLASSES[variant]} ${PADDING_CLASSES[padding]} ${className}`}
    {...props}
  >
    {children}
  </div>
);
