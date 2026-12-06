import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React from "react";

export interface PagerProps {
  page: number;
  size: number;
  total: number;
  onPage: (page: number) => void;
  onSizeChange?: (size: number) => void;
  sizeOptions?: number[];
  showTotal?: boolean;
  itemLabel?: string;
}

/** Phân trang server-side hỗ trợ chọn số dòng / trang, nhảy trang và thống kê số lượng bản ghi. */
export const Pager: React.FC<PagerProps> = ({
  page,
  size,
  total,
  onPage,
  onSizeChange,
  sizeOptions = [10, 20, 50],
  showTotal = true,
  itemLabel = "mục",
}) => {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1 && !onSizeChange) return null;

  const start = total === 0 ? 0 : page * size + 1;
  const end = Math.min((page + 1) * size, total);

  // Tạo dải số trang thông minh
  const renderPageNumbers = () => {
    if (pages <= 1) return null;

    const pageButtons: (number | "ellipsis-left" | "ellipsis-right")[] = [];

    if (pages <= 7) {
      for (let i = 0; i < pages; i++) pageButtons.push(i);
    } else {
      pageButtons.push(0);

      const left = Math.max(1, page - 1);
      const right = Math.min(pages - 2, page + 1);

      if (left > 1) {
        pageButtons.push("ellipsis-left");
      }

      for (let i = left; i <= right; i++) {
        pageButtons.push(i);
      }

      if (right < pages - 2) {
        pageButtons.push("ellipsis-right");
      }

      pageButtons.push(pages - 1);
    }

    return (
      <div className="flex items-center gap-1">
        {pageButtons.map((item, idx) => {
          if (item === "ellipsis-left" || item === "ellipsis-right") {
            return (
              <span key={`ellipsis-${idx}`} className="px-1 text-outline select-none">
                …
              </span>
            );
          }
          const isCurrent = item === page;
          return (
            <button
              key={item}
              type="button"
              onClick={() => onPage(item)}
              aria-current={isCurrent ? "page" : undefined}
              className={`min-w-8 h-8 px-2 rounded-lg text-body-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 cursor-pointer ${
                isCurrent
                  ? "bg-primary text-on-primary shadow-2xs font-bold"
                  : "border border-outline-variant hover:bg-surface-container text-on-surface"
              }`}
            >
              {item + 1}
            </button>
          );
        })}
      </div>
    );
  };

  const btn =
    "px-2.5 py-1.5 rounded-lg text-body-sm font-semibold border border-outline-variant hover:bg-surface-container disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1";

  return (
    <nav
      className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 select-none"
      aria-label="Phân trang"
    >
      {/* Thông tin số lượng hiển thị */}
      {showTotal && total > 0 ? (
        <div className="text-body-sm text-on-surface-variant order-2 sm:order-1">
          Hiển thị <span className="font-semibold text-on-surface">{start}</span> đến{" "}
          <span className="font-semibold text-on-surface">{end}</span> trong tổng số{" "}
          <span className="font-semibold text-on-surface">{total.toLocaleString("vi-VN")}</span> {itemLabel}
        </div>
      ) : (
        <div className="order-2 sm:order-1" />
      )}

      {/* Điều khiển phân trang & cỡ trang */}
      <div className="flex items-center flex-wrap justify-end gap-2.5 order-1 sm:order-2 w-full sm:w-auto">
        {onSizeChange && (
          <div className="flex items-center gap-1.5 text-body-sm text-on-surface-variant mr-1">
            <span className="hidden md:inline">Hiển thị:</span>
            <SelectDropdown
              value={size}
              onValueChange={(nextValue) => onSizeChange(Number(nextValue))}
              aria-label="Số bản ghi mỗi trang"
              className="px-2 py-1 bg-surface-container-lowest border border-outline-variant rounded-lg text-body-sm font-semibold text-on-surface cursor-pointer focus:outline-none focus:border-primary"
            >
              {sizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} / trang
                </option>
              ))}
            </SelectDropdown>
          </div>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            className={btn}
            onClick={() => onPage(page - 1)}
            disabled={page <= 0}
            aria-label="Trang trước"
          >
            Trước
          </button>

          {renderPageNumbers()}

          <button
            type="button"
            className={btn}
            onClick={() => onPage(page + 1)}
            disabled={page >= pages - 1}
            aria-label="Trang sau"
          >
            Sau
          </button>
        </div>
      </div>
    </nav>
  );
};
