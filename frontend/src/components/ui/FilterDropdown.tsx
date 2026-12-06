import { useState, useRef, useLayoutEffect, useId, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";

export interface FilterOption<T extends string = string> {
  value: T;
  label: string;
  icon?: string;
  iconColor?: string;
  badge?: string;
  badgeClass?: string;
  disabled?: boolean;
  group?: string;
  children?: readonly FilterOption<T>[];
}

export interface FilterDropdownProps<T extends string = string> {
  value: T;
  options: readonly FilterOption<T>[];
  onChange: (value: T) => void;
  prefix?: string;
  icon?: string;
  className?: string;
  ariaLabel?: string;
  id?: string;
  lang?: string;
  disabled?: boolean;
  required?: boolean;
  fieldClassName?: string;
}

function positionList(trigger: HTMLButtonElement, list: HTMLSpanElement) {
  const gap = 6;
  const edge = 8;
  const rect = trigger.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const availableWidth = clientWidth - 2 * edge;
  list.style.minWidth = `${Math.min(availableWidth, rect.width)}px`;
  list.style.maxWidth = `${Math.min(availableWidth, Math.max(280, rect.width))}px`;
  const width = list.getBoundingClientRect().width;
  const below = clientHeight - rect.bottom - gap - edge;
  const above = rect.top - gap - edge;
  const openUp = below < Math.min(256, list.scrollHeight + 2) && above > below;
  list.style.left = `${Math.max(edge, Math.min(rect.right - width, clientWidth - width - edge))}px`;
  list.style.top = openUp ? "auto" : `${rect.bottom + gap}px`;
  list.style.bottom = openUp ? `${clientHeight - rect.top + gap}px` : "auto";
  list.style.maxHeight = `${Math.min(256, Math.max(0, openUp ? above : below))}px`;
}

function findOptionPath<T extends string>(options: readonly FilterOption<T>[], value: T): FilterOption<T>[] {
  for (const option of options) {
    if (option.value === value) return [option];
    if (option.children?.length) {
      const path = findOptionPath(option.children, value);
      if (path.length) return [option, ...path];
    }
  }
  return [];
}

export function FilterDropdown<T extends string = string>({
  value,
  options,
  onChange,
  prefix,
  icon,
  className = "",
  ariaLabel,
  id,
  lang,
  disabled,
  required,
  fieldClassName,
}: FilterDropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<T>>(() => new Set());
  const containerRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLSpanElement>(null);
  const typeahead = useRef({ text: "", at: 0 });
  const generatedButtonId = useId();
  const buttonId = id ?? generatedButtonId;
  const menuId = useId();

  const isField = fieldClassName !== undefined;
  const selectedPath = findOptionPath(options, value);
  const selectedOption = selectedPath.at(-1) ?? options.find((o) => !o.disabled);
  const isTree = options.some((option) => option.children?.length);
  const canOpen = !disabled && options.some((o) => !o.disabled);
  const open = isOpen && canOpen;

  useLayoutEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const trigger = buttonRef.current;
    if (!list || !trigger) return;

    if (list.showPopover && !list.matches(":popover-open")) list.showPopover();
    const reposition = () => positionList(trigger, list);
    reposition();
    (list.querySelector<HTMLButtonElement>('[data-dropdown-choice][data-selected="true"]:not(:disabled)') ??
      list.querySelector<HTMLButtonElement>('[data-dropdown-choice]:not(:disabled)'))?.focus();
    typeahead.current = { text: "", at: 0 };

    const handleClickOutside = (e: PointerEvent) => {
      if (e.target instanceof Node && !containerRef.current?.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const visibility = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting) setIsOpen(false);
    });
    visibility.observe(trigger);
    document.addEventListener("pointerdown", handleClickOutside);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      visibility.disconnect();
      document.removeEventListener("pointerdown", handleClickOutside);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open && buttonRef.current && listRef.current) positionList(buttonRef.current, listRef.current);
  }, [expanded, open]);

  const openMenu = () => {
    if (selectedPath.length > 1) {
      setExpanded((current) => new Set([...current, ...selectedPath.slice(0, -1).map((option) => option.value)]));
    }
    setIsOpen(true);
  };

  const closeAndFocus = () => {
    buttonRef.current?.focus();
    setIsOpen(false);
  };

  const handleListKey = (e: KeyboardEvent<HTMLSpanElement>) => {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-dropdown-choice]:not(:disabled)'));
    const node = e.target instanceof Element ? e.target.closest('[role="treeitem"]') : null;
    const choice = node?.querySelector<HTMLButtonElement>(":scope > span > [data-dropdown-choice]") ?? e.target;
    if (node && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault();
      const toggle = node.querySelector<HTMLButtonElement>(":scope > span > [data-dropdown-toggle]");
      const expandedNode = node.getAttribute("aria-expanded") === "true";
      if (e.key === "ArrowRight" && expandedNode) {
        node.querySelector<HTMLButtonElement>(":scope > [role=group] [data-dropdown-choice]:not(:disabled)")?.focus();
      } else if ((e.key === "ArrowRight" && toggle) || (e.key === "ArrowLeft" && expandedNode)) {
        toggle?.click();
      } else if (e.key === "ArrowLeft") {
        node.parentElement?.closest('[role="treeitem"]')
          ?.querySelector<HTMLButtonElement>(":scope > span > [data-dropdown-choice]")?.focus();
      }
      return;
    }
    const index = items.findIndex((option) => option === choice);
    const nextIndex = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }[e.key];
    if (nextIndex !== undefined) {
      e.preventDefault();
      items[Math.min(Math.max(0, nextIndex), items.length - 1)]?.focus();
    } else if (e.key.length === 1 && e.key !== " " && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const at = performance.now();
      const key = e.key.toLocaleLowerCase();
      const previous = typeahead.current;
      const text = at - previous.at < 600 ? previous.text + key : key;
      typeahead.current = { text, at };
      const query = [...text].every((char) => char === key) ? key : text;
      const start = query.length === 1 ? index + 1 : Math.max(0, index);
      const candidates = [...items.slice(start), ...items.slice(0, start)];
      const match = candidates.find((item) => item.dataset.label?.toLocaleLowerCase().startsWith(query));
      if (match) {
        e.preventDefault();
        match.focus();
      }
    }
  };

  const groups: { name?: string; items: FilterOption<T>[] }[] = [];
  for (const option of options) {
    const last = groups.at(-1);
    if (last && last.name === option.group) last.items.push(option);
    else groups.push({ name: option.group, items: [option] });
  }

  const renderChoice = (opt: FilterOption<T>) => {
    const isSelected = opt.value === selectedOption?.value;
    return (
      <button
        key={opt.value}
        type="button"
        role={isTree ? undefined : "option"}
        tabIndex={-1}
        disabled={opt.disabled}
        data-dropdown-choice=""
        data-label={opt.label}
        data-selected={isSelected}
        aria-selected={isTree ? undefined : isSelected}
        onClick={() => {
          closeAndFocus();
          onChange(opt.value);
        }}
        className={`flex flex-1 min-w-0 items-center justify-between w-full px-3.5 py-2.5 text-xs font-medium transition-colors enabled:cursor-pointer disabled:opacity-50 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 ${
          isSelected ? "bg-blue-50/80 text-blue-700 font-bold" : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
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
          ) : (opt.icon || (isField && icon)) && (
            <span
              aria-hidden="true"
              translate="no"
              className={`material-symbols-outlined notranslate size-[18px] overflow-hidden text-[18px] shrink-0 ${
                opt.iconColor || "text-slate-400"
              }`}
            >
              {opt.icon || icon}
            </span>
          )}
          <span className="break-words min-w-0 whitespace-pre-wrap">{opt.label}</span>
        </span>
        {isSelected && <Check aria-hidden="true" size={17} strokeWidth={2.75} className="text-blue-600 shrink-0" />}
      </button>
    );
  };

  const renderBranch = (option: FilterOption<T>, depth: number): ReactNode => {
    const hasChildren = Boolean(option.children?.length);
    const isExpanded = expanded.has(option.value);
    return (
      <span
        key={option.value}
        role="treeitem"
        aria-label={option.label}
        aria-selected={option.value === selectedOption?.value}
        aria-expanded={hasChildren ? isExpanded : undefined}
        className="block"
      >
        <span className="flex items-stretch" style={{ paddingInlineStart: Math.min(depth, 6) * 14 }}>
          {renderChoice(option)}
          {hasChildren && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={`${isExpanded ? "Thu gọn" : "Mở"} ${option.label}`}
              aria-expanded={isExpanded}
              data-dropdown-toggle=""
              className="flex w-9 shrink-0 cursor-pointer items-center justify-center border-l border-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400"
              onClick={() => setExpanded((current) => {
                const next = new Set(current);
                if (next.has(option.value)) next.delete(option.value);
                else next.add(option.value);
                return next;
              })}
            >
              <ChevronRight aria-hidden="true" size={17} className={`transition-transform ${isExpanded ? "rotate-90" : ""}`} />
            </button>
          )}
        </span>
        {hasChildren && isExpanded && (
          <span role="group" className="block">
            {option.children?.map((child) => renderBranch(child, depth + 1))}
          </span>
        )}
      </span>
    );
  };

  return (
    <span
      ref={containerRef}
      lang={lang}
      className={isField ? "contents" : `relative block min-w-0 text-left ${className}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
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
        disabled={!canOpen}
        aria-haspopup={isTree ? "tree" : "listbox"}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={ariaLabel ? `${ariaLabel}: ${selectedOption?.label ?? ""}` : undefined}
        onClick={open ? closeAndFocus : openMenu}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openMenu();
          }
        }}
        className={`inline-flex min-w-0 items-center justify-between gap-2 text-left transition-colors enabled:cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
          isField ? fieldClassName : "w-full px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/90 border text-xs font-semibold text-slate-700 hover:text-slate-900 shadow-2xs"
        } ${
          open ? "ring-2 ring-primary/25 border-primary/40" : isField ? "" : "border-slate-200"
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
              className={`material-symbols-outlined notranslate size-[17px] overflow-hidden text-[17px] shrink-0 ${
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
        <ChevronDown
          aria-hidden="true"
          size={17}
          className={`text-slate-400 shrink-0 transition-transform duration-200 ${
            open ? "rotate-180 text-blue-600" : ""
          }`}
        />
      </button>

      {open && (
        <span
          ref={listRef}
          id={menuId}
          role={isTree ? "tree" : "listbox"}
          aria-labelledby={buttonId}
          aria-required={required || undefined}
          onKeyDown={handleListKey}
          popover="manual"
          className="fixed inset-auto z-50 m-0 w-max max-h-64 overflow-y-auto overscroll-contain rounded-2xl bg-white text-left shadow-xl border border-slate-200/90 py-1.5"
        >
          {isTree ? options.map((option) => renderBranch(option, 0)) : groups.map(({ name, items }, index) => (
            <span key={index} className="block" role={name ? "group" : undefined} aria-label={name}>
              {name && <span aria-hidden="true" className="block px-3.5 pb-1 pt-2 text-[11px] font-semibold text-slate-500">{name}</span>}
              {items.map(renderChoice)}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

export default FilterDropdown;
