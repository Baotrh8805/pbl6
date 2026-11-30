import React, { useId, useMemo } from "react";
import { FilterDropdown, type FilterOption } from "@/components/ui/FilterDropdown";

export interface FolderFilterBarProps {
  query: string;
  level: string;
  sort?: string;
  placeholder: string;
  onQueryChange: (q: string) => void;
  onLevelChange: (level: string) => void;
  onSortChange?: (sort: string) => void;
  tabs?: React.ReactNode;
}

// Thanh tìm kiếm + lọc trình độ và sắp xếp chuẩn hóa, tinh gọn.
export const FolderFilterBar: React.FC<FolderFilterBarProps> = ({
  query,
  level,
  sort = "updated",
  placeholder,
  onQueryChange,
  onLevelChange,
  onSortChange,
  tabs,
}) => {
  const searchId = useId();

  // 1. Danh sách tuỳ chọn Trình độ JLPT
  const levelOptions: FilterOption[] = useMemo(
    () => [
      { value: "", label: "Mọi trình độ (N5 - N1)", icon: "school", iconColor: "text-slate-500" },
      { value: "N5", label: "JLPT N5 (Sơ cấp)", icon: "looks_5", iconColor: "text-emerald-600" },
      { value: "N4", label: "JLPT N4 (Sơ trung cấp)", icon: "looks_4", iconColor: "text-teal-600" },
      { value: "N3", label: "JLPT N3 (Trung cấp)", icon: "looks_3", iconColor: "text-blue-600" },
      { value: "N2", label: "JLPT N2 (Trung cao cấp)", icon: "looks_two", iconColor: "text-indigo-600" },
      { value: "N1", label: "JLPT N1 (Cao cấp)", icon: "looks_one", iconColor: "text-purple-600" },
    ],
    []
  );

  // 2. Danh sách tuỳ chọn Sắp xếp (Đã đổi "Mới tạo" -> "Ngày tạo")
  const sortOptions: FilterOption[] = useMemo(
    () => [
      { value: "updated", label: "Mới cập nhật", icon: "update", iconColor: "text-blue-600" },
      { value: "created", label: "Ngày tạo", icon: "add_circle", iconColor: "text-emerald-600" },
      { value: "title", label: "Tên A → Z", icon: "sort_by_alpha", iconColor: "text-slate-600" },
      { value: "level", label: "Cấp N5 → N1", icon: "trending_up", iconColor: "text-indigo-600" },
      { value: "cards", label: "Nhiều thẻ nhất", icon: "style", iconColor: "text-amber-600" },
    ],
    []
  );

  return (
    <div
      className={`bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs ${
        tabs ? "flex flex-col gap-3.5" : ""
      }`}
    >
      {/* Hàng 1: Tabs phân loại thư mục (ở trang gốc - Ảnh 1) */}
      {tabs && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          {tabs}
        </div>
      )}

      {/* Hàng 2: Tìm kiếm & 2 Dropdown (Trình độ JLPT, Sắp xếp) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <span
            aria-hidden="true"
            translate="no"
            className="material-symbols-outlined notranslate text-[18px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          >
            search
          </span>
          <label htmlFor={searchId} className="sr-only">
            Tìm kiếm
          </label>
          <input
            id={searchId}
            type="text"
            enterKeyHint="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={placeholder}
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium transition-all"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              aria-label="Xóa nội dung tìm kiếm"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
            >
              <span aria-hidden="true" translate="no" className="material-symbols-outlined notranslate text-[15px]">
                close
              </span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 1. Dropdown Trình độ JLPT */}
          <FilterDropdown
            value={level}
            options={levelOptions}
            onChange={onLevelChange}
            ariaLabel="Lọc theo trình độ JLPT"
          />

          {/* 2. Dropdown Sắp xếp */}
          {onSortChange && (
            <FilterDropdown
              value={sort}
              options={sortOptions}
              onChange={onSortChange}
              prefix="Xếp: "
              ariaLabel="Sắp xếp danh sách"
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default FolderFilterBar;
