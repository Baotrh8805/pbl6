import { useState, useRef, useEffect, useId } from "react";

export interface FilterOption<T extends string = string> {
  value: T;
  label: string;
  icon?: string;
  iconColor?: string;
}

export interface FilterDropdownProps<T extends string = string> {
  value: T;
  options: FilterOption<T>[];
  onChange: (value: T) => void;
  prefix?: string;
  icon?: string;
  className?: string;
  ariaLabel?: string;
}

/**
 * Dropdown chọn bộ lọc tuỳ biến với style bo góc mềm mại, đổ bóng cao cấp,
 * hiển thị icon và dấu checkmark giống menu ngữ cảnh (Ảnh 3).
 */
export function FilterDropdown<T extends string = string>({
  value,
  options,
  onChange,
  prefix,
  icon,
  className = "",
  ariaLabel,
}: FilterDropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonId = useId();
  const menuId = useId();

  // Đóng khi click ra ngoài
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const selectedOption = options.find((o) => o.value === value) || options[0];

  const handleSelect = (val: T) => {
    onChange(val);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        id={buttonId}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label={ariaLabel}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/90 border border-slate-200 text-xs font-semibold text-slate-700 hover:text-slate-900 transition-all cursor-pointer shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
          isOpen ? "ring-2 ring-blue-500/20 bg-slate-100/80 border-blue-400" : ""
        } ${className}`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {(selectedOption?.icon || icon) && (
            <span
              aria-hidden="true"
              translate="no"
              className={`material-symbols-outlined notranslate text-[17px] shrink-0 ${
                selectedOption?.iconColor || "text-slate-500"
              }`}
            >
              {selectedOption?.icon || icon}
            </span>
          )}
          <span className="truncate">
            {prefix && <span className="text-slate-500 font-normal">{prefix}</span>}
            {selectedOption?.label}
          </span>
        </div>
        <span
          aria-hidden="true"
          translate="no"
          className={`material-symbols-outlined notranslate text-[18px] text-slate-400 shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180 text-blue-600" : ""
          }`}
        >
          expand_more
        </span>
      </button>

      {isOpen && (
        <div
          id={menuId}
          role="listbox"
          aria-labelledby={buttonId}
          className="absolute right-0 top-full mt-1.5 min-w-[200px] w-max max-w-[280px] rounded-2xl bg-white shadow-xl border border-slate-200/90 py-1.5 z-50 animate-in fade-in zoom-in-95 focus:outline-none"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(opt.value)}
                className={`flex items-center justify-between w-full px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer text-left ${
                  isSelected
                    ? "bg-blue-50/80 text-blue-700 font-bold"
                    : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 pr-2">
                  {opt.icon && (
                    <span
                      aria-hidden="true"
                      translate="no"
                      className={`material-symbols-outlined notranslate text-[18px] shrink-0 ${
                        opt.iconColor || "text-slate-400"
                      }`}
                    >
                      {opt.icon}
                    </span>
                  )}
                  <span className="truncate">{opt.label}</span>
                </div>
                {isSelected && (
                  <span
                    aria-hidden="true"
                    translate="no"
                    className="material-symbols-outlined notranslate text-[17px] text-blue-600 font-bold shrink-0"
                  >
                    check
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default FilterDropdown;
