import React from "react";

export interface EmptyStateProps {
  icon?: string;
  message: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

/** Khối trạng thái rỗng chuẩn dùng chung cho bảng và danh sách. */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = "inbox",
  message,
  description,
  action,
  className = "",
}) => (
  <div
    className={`py-12 px-6 text-center rounded-2xl bg-surface-container-lowest border border-dashed border-surface-container-high flex flex-col items-center justify-center gap-2 ${className}`}
  >
    <span aria-hidden="true" className="material-symbols-outlined text-[40px] text-outline/50 select-none">
      {icon}
    </span>
    <p className="text-body-md font-medium text-on-surface-variant max-w-sm">{message}</p>
    {description && <p className="text-body-sm text-outline max-w-md">{description}</p>}
    {action && <div className="mt-2">{action}</div>}
  </div>
);
