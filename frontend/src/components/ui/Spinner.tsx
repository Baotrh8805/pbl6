import React from "react";

export interface SpinnerProps {
  size?: "sm" | "md" | "lg";
  className?: string;
  label?: string;
}

const SIZE_CLASSES = {
  sm: "w-4 h-4 border-2",
  md: "w-6 h-6 border-2",
  lg: "w-8 h-8 border-[3px]",
};

/** Vòng xoay tải nhẹ thuần CSS (không kéo icon SVG). */
export const Spinner: React.FC<SpinnerProps> = ({ size = "md", className = "", label = "Đang tải" }) => (
  <span
    role="status"
    aria-label={label}
    className={`inline-block rounded-full border-current border-t-transparent animate-spin shrink-0 ${SIZE_CLASSES[size]} ${className}`}
  />
);
