import React from "react";
import type { ButtonHTMLAttributes } from "react";
import { Spinner } from "./Spinner";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "accent" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = "primary",
  size = "md",
  isLoading = false,
  disabled,
  className = "",
  ...props
}) => {
  const baseStyles =
    "inline-flex items-center justify-center whitespace-nowrap cursor-pointer font-headline font-semibold rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed select-none";

  const variants = {
    primary:
      "bg-primary hover:bg-primary-container text-white shadow-sm hover:shadow active:scale-[0.99] focus:ring-primary/40",
    accent:
      "bg-brand hover:bg-brand-hover text-white font-bold shadow-xs active:scale-[0.99] focus:ring-brand/40",
    secondary:
      "bg-secondary hover:bg-[#047857] text-white shadow-sm hover:shadow active:scale-[0.99] focus:ring-secondary/40",
    outline:
      "border border-outline-variant hover:border-primary text-on-surface bg-surface-container-lowest hover:bg-surface-container-low focus:ring-primary/20",
    ghost:
      "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high focus:ring-surface-tint/20",
    danger:
      "bg-error hover:bg-on-error-container text-white shadow-sm hover:shadow active:scale-[0.99] focus:ring-error/40",
  };

  const sizes = {
    sm: "text-xs px-3 py-1.5 gap-1.5",
    md: "text-sm px-4 py-2.5 gap-2",
    lg: "text-base px-6 py-3 gap-2.5",
  };

  return (
    <button
      disabled={disabled || isLoading}
      className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {isLoading && <Spinner size="sm" />}
      {children}
    </button>
  );
};
