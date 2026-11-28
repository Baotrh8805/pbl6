import React from "react";

export type AlertVariant = "error" | "warn" | "success" | "info";

export interface AlertProps {
  variant?: AlertVariant;
  icon?: string;
  children: React.ReactNode;
  onRetry?: () => void;
  onClose?: () => void;
  className?: string;
}

const VARIANT_CLASSES: Record<AlertVariant, string> = {
  error: "bg-error/10 border-error/20 text-error",
  warn: "bg-warning-container/60 border-warning/30 text-on-warning-container",
  success: "bg-secondary-container/20 border-secondary/30 text-secondary",
  info: "bg-primary-fixed/40 border-primary/20 text-primary",
};

const DEFAULT_ICONS: Record<AlertVariant, string> = {
  error: "error",
  warn: "warning",
  success: "check_circle",
  info: "info",
};

/** Dải thông báo / báo lỗi chuẩn dùng chung (role="alert" cho error/warn, role="status" cho success/info). */
export const Alert: React.FC<AlertProps> = ({
  variant = "error",
  icon,
  children,
  onRetry,
  onClose,
  className = "",
}) => {
  const isUrgent = variant === "error" || variant === "warn";
  const resolvedIcon = icon ?? DEFAULT_ICONS[variant];

  return (
    <div
      role={isUrgent ? "alert" : "status"}
      className={`p-3 rounded-xl border text-body-sm flex items-center justify-between gap-2 ${VARIANT_CLASSES[variant]} ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {resolvedIcon && (
          <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">
            {resolvedIcon}
          </span>
        )}
        <div className="min-w-0 break-words">
          {children}
          {onRetry && (
            <>
              {" "}
              <button
                type="button"
                onClick={onRetry}
                className="underline font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current rounded active:opacity-75"
              >
                Thử lại
              </button>
            </>
          )}
        </div>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="text-current/70 hover:text-current p-1 rounded transition-colors cursor-pointer shrink-0"
          aria-label="Đóng thông báo"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px] block">
            close
          </span>
        </button>
      )}
    </div>
  );
};
