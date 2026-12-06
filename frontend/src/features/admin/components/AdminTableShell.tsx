import React from "react";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";

interface AdminTableShellProps {
  caption: string;
  loading: boolean;
  error?: string;
  empty: boolean;
  emptyText: string;
  onRetry: () => void;
  statusText?: string;
  /**
   * Cột cuối là cột thao tác (nút "Chi tiết" / "Xử lý"): dính mép phải vùng cuộn ngang. Ở 1024 px bảng rộng hơn khung,
   * không có cờ này thì nút nằm ngoài màn hình tới khi cuộn ngang hết bảng.
   */
  stickyActions?: boolean;
  children: React.ReactNode;
}

const STICKY_LAST =
  "[&_th:last-child]:sticky [&_th:last-child]:right-0 [&_th:last-child]:z-10 [&_th:last-child]:bg-surface-container-lowest " +
  "[&_td:last-child]:sticky [&_td:last-child]:right-0 [&_td:last-child]:z-10 [&_td:last-child]:bg-surface-container-lowest " +
  "[&_td:last-child]:shadow-sticky-col [&_th:last-child]:shadow-sticky-col";

/**
 * Khung chung cho bảng admin: lỗi (role="alert" + Thử lại), đang tải, rỗng, và vùng role="status" đọc số kết quả.
 * children = <thead> + <tbody>; bảng cuộn ngang bằng CSS khi màn hẹp.
 */
export const AdminTableShell: React.FC<AdminTableShellProps> = ({
  caption,
  loading,
  error,
  empty,
  emptyText,
  onRetry,
  statusText,
  stickyActions = false,
  children,
}) => (
  <div className="flex flex-col gap-2">
    {statusText && (
      <p role="status" className="text-body-sm text-on-surface-variant">
        {statusText}
      </p>
    )}
    {error && (
      <Alert variant="error" onRetry={onRetry}>
        {error}
      </Alert>
    )}
    {loading ? (
      <div className="rounded-2xl border border-surface-container-high bg-surface-container-lowest overflow-hidden shadow-xs">
        <div className="p-4 border-b border-surface-container-high flex items-center justify-between motion-safe:animate-pulse">
          <div className="h-4 w-36 bg-surface-container-high rounded" />
          <div className="h-4 w-20 bg-surface-container-high rounded" />
        </div>
        <div className="p-4 flex flex-col gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-4 motion-safe:animate-pulse py-2 border-b border-surface-container-high/60 last:border-0">
              <div className="h-4 w-12 bg-surface-container-high/60 rounded" />
              <div className="h-4 w-40 bg-surface-container-high/80 rounded" />
              <div className="h-4 w-24 bg-surface-container-high/60 rounded hidden sm:block" />
              <div className="h-4 w-28 bg-surface-container-high/50 rounded hidden md:block" />
              <div className="h-4 w-16 bg-surface-container-high/70 rounded ml-auto" />
            </div>
          ))}
        </div>
      </div>
    ) : empty && !error ? (
      <EmptyState message={emptyText} />
    ) : (
      // relative: phần tử sr-only (position:absolute) trong bảng, vd. tiêu đề "Thao tác" cột cuối, lấy vùng cuộn này làm
      // khối chứa; không có thì nó định vị theo <body> và nới rộng cả trang trên điện thoại.
      <div className="relative overflow-x-auto rounded-2xl border border-surface-container-high bg-surface-container-lowest shadow-xs">
        <table className={`w-full text-body-sm ${stickyActions ? STICKY_LAST : ""} [&_th]:text-left [&_th]:px-3.5 [&_th]:py-3 [&_th]:text-xs [&_th]:text-outline [&_th]:font-semibold [&_th]:bg-surface-container-low/30 [&_td]:px-3.5 [&_td]:py-3 [&_td]:align-middle [&_tbody_tr]:border-t [&_tbody_tr]:border-surface-container-high [&_tbody_tr]:transition-colors hover:[&_tbody_tr]:bg-surface-container-low/40`}>
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </div>
    )}
  </div>
);
