import { useState, useRef, useEffect, useId, type KeyboardEvent } from "react";

export interface FilterOption<T extends string = string> {
  value: T;
  label: string;
  icon?: string;
  iconColor?: string;
  badge?: string;
  badgeClass?: string;
}

export interface FilterDropdownProps<T extends string = string> {
  value: T;
  options: readonly FilterOption<T>[];
  onChange: (value: T) => void;
  prefix?: string;
  icon?: string;
  className?: string;
  ariaLabel?: string;
}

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
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const buttonId = useId();
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const list = listRef.current;
    (list?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
      list?.querySelector<HTMLButtonElement>('[role="option"]'))?.focus();
    const handleClickOutside = (e: PointerEvent) => {
      if (e.target instanceof Node && !containerRef.current?.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleClickOutside);
    return () => document.removeEventListener("pointerdown", handleClickOutside);
  }, [isOpen]);

  const selectedOption = options.find((o) => o.value === value) ?? options[0];

  const closeAndFocus = () => {
    buttonRef.current?.focus();
    setIsOpen(false);
  };

  const handleListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const options = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    const index = options.findIndex((option) => option === e.target);
    const nextIndex = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 }[e.key];
    if (nextIndex === undefined) return;
    e.preventDefault();
    options[Math.min(Math.max(0, nextIndex), options.length - 1)]?.focus();
  };

  return (
    <div
      ref={containerRef}
      className={`relative min-w-0 text-left ${className}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && isOpen) {
          event.preventDefault();
          event.stopPropagation();
          closeAndFocus();
        }
      }}
    >
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        aria-label={ariaLabel ? `${ariaLabel}: ${selectedOption?.label ?? ""}` : undefined}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (isOpen) listRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
            else setIsOpen(true);
          }
        }}
        className={`flex w-full min-w-0 items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/90 border text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors cursor-pointer shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
          isOpen ? "ring-2 ring-blue-500/30 border-blue-300" : "border-slate-200"
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {selectedOption?.badge ? (
            <span
              aria-hidden="true"
              className={`inline-flex items-center justify-center rounded-md px-1.5 py-0.5 text-[10px] font-extrabold leading-none tracking-tight border shrink-0 ${
                selectedOption.badgeClass || "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {selectedOption.badge}
            </span>
          ) : (selectedOption?.icon || icon) && (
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
        </span>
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
          ref={listRef}
          id={menuId}
          role="listbox"
          aria-labelledby={buttonId}
          onKeyDown={handleListKey}
          className="absolute right-0 top-full z-50 mt-1.5 w-full max-h-64 overflow-y-auto rounded-2xl bg-white shadow-xl border border-slate-200/90 py-1.5 sm:w-max sm:min-w-full sm:max-w-[280px]"
        >
          {options.map((opt) => {
            const isSelected = opt.value === selectedOption?.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={isSelected}
                onClick={() => {
                  closeAndFocus();
                  onChange(opt.value);
                }}
                className={`flex items-center justify-between w-full px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 ${
                  isSelected
                    ? "bg-blue-50/80 text-blue-700 font-bold"
                    : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0 pr-2">
                  {opt.badge ? (
                    <span
                      aria-hidden="true"
                      className={`inline-flex items-center justify-center rounded-md px-1.5 py-0.5 text-[10px] font-extrabold leading-none tracking-tight border shrink-0 ${
                        opt.badgeClass || "bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {opt.badge}
                    </span>
                  ) : opt.icon && (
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
                  <span className="break-words min-w-0 whitespace-pre-wrap">{opt.label}</span>
                </span>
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
