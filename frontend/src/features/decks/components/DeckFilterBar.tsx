import { useId, type ReactNode } from "react";
import { FilterDropdown, type FilterOption } from "@/components/ui/FilterDropdown";
import { DECK_PERIODS, DECK_SORTS, type DeckPeriod, type DeckSort } from "../deckListUtils";

const levelOptions: FilterOption[] = [
  { value: "", label: "Mọi trình độ (N5 - N1)", icon: "school" },
  { value: "N5", label: "JLPT N5 (Sơ cấp)", badge: "N5", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { value: "N4", label: "JLPT N4 (Sơ trung cấp)", badge: "N4", badgeClass: "bg-teal-50 text-teal-700 border-teal-200" },
  { value: "N3", label: "JLPT N3 (Trung cấp)", badge: "N3", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  { value: "N2", label: "JLPT N2 (Trung cao cấp)", badge: "N2", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  { value: "N1", label: "JLPT N1 (Cao cấp)", badge: "N1", badgeClass: "bg-purple-50 text-purple-700 border-purple-200" },
];

const periodOptions = DECK_PERIODS.map((option) => ({
  ...option, icon: option.value ? "event" : "calendar_today",
}));

const sortIcons: Record<DeckSort, string> = {
  updated: "update", created: "add_circle", oldest: "history", title: "sort_by_alpha", level: "trending_up", cards: "style",
};
const sortOptions = DECK_SORTS.map((option) => ({ ...option, icon: sortIcons[option.value] }));
const folderSortOptions = sortOptions.filter((option) => option.value !== "cards");

interface DeckFilterBarProps {
  query: string;
  level: string;
  period: DeckPeriod;
  sort: DeckSort;
  placeholder: string;
  foldersOnly?: boolean;
  onQueryChange: (value: string) => void;
  onLevelChange: (value: string) => void;
  onPeriodChange: (value: DeckPeriod) => void;
  onSortChange: (value: DeckSort) => void;
  children?: ReactNode;
}

export function DeckFilterBar({
  query, level, period, sort, placeholder, foldersOnly = false,
  onQueryChange, onLevelChange, onPeriodChange, onSortChange, children,
}: DeckFilterBarProps) {
  const searchId = useId();

  return (
    <div className="flex flex-col gap-3.5 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
      {children && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          {children}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 basis-52">
          <span aria-hidden="true" className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-slate-400">
            search
          </span>
          <label htmlFor={searchId} className="sr-only">Tìm kiếm</label>
          <input
            id={searchId}
            type="text"
            enterKeyHint="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={placeholder}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              aria-label="Xóa nội dung tìm kiếm"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer flex"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[15px]">close</span>
            </button>
          )}
        </div>
        <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-[minmax(0,12.5rem)_minmax(0,9.75rem)_minmax(0,11.5rem)]">
          <FilterDropdown value={level} options={levelOptions} onChange={onLevelChange} ariaLabel="Lọc theo trình độ JLPT" />
          <FilterDropdown value={period} options={periodOptions} onChange={onPeriodChange} ariaLabel="Lọc theo thời gian cập nhật" />
          <FilterDropdown value={sort} options={foldersOnly ? folderSortOptions : sortOptions} onChange={onSortChange} prefix="Xếp: " ariaLabel="Sắp xếp danh sách" />
        </div>
      </div>
    </div>
  );
}
