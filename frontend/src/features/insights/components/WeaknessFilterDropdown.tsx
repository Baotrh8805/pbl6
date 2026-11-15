import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";

interface Option { value: string; label: string; count: number; hint?: string }
interface Props { label: string; allLabel?: string; options: Option[]; selected: string[]; onToggle: (value: string) => void; onClear: () => void }
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();

export const WeaknessFilterDropdown = ({ label, allLabel = "Tất cả", options, selected, onToggle, onClear }: Props) => {
  const ref = useRef<HTMLDetailsElement>(null);
  const id = useId();
  const [query, setQuery] = useState("");
  useEffect(() => {
    const close = (event: PointerEvent) => { if (event.target instanceof Node && !ref.current?.contains(event.target) && ref.current) ref.current.open = false; };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const summary = selected.length === 1 ? options.find(o => o.value === selected[0])?.label ?? "1 đã chọn" : selected.length ? `${selected.length} đã chọn` : "Tất cả";
  return <details ref={ref} className="min-w-0" onToggle={event => {
    if (event.currentTarget.open) event.currentTarget.parentElement?.querySelectorAll<HTMLDetailsElement>(":scope > details[open]").forEach(other => { if (other !== event.currentTarget) other.open = false; });
  }} onKeyDown={event => {
    if (event.key === "Escape" && ref.current?.open) { event.preventDefault(); event.stopPropagation(); ref.current.open = false; ref.current.querySelector("summary")?.focus(); }
  }}>
    <summary aria-controls={id} title={`${label}: ${summary}`} className={`flex cursor-pointer list-none items-center justify-between gap-1 rounded-xl border px-2 py-2.5 text-xs sm:text-sm [&::-webkit-details-marker]:hidden ${selected.length ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700"}`}>
      <span className="min-w-0"><span className="block truncate text-xs text-slate-500">{label}</span><span className="block truncate font-semibold">{summary}</span></span><ChevronDown size={14} className="shrink-0" />
    </summary>
    <div id={id} className="absolute left-0 right-0 top-full z-30 mt-2 w-full rounded-xl border border-slate-200 bg-white p-2 shadow-xl" role="group" aria-label={`Lọc theo ${label}`}>
      <p className="px-2 pb-2 text-xs font-semibold text-slate-700">Lọc theo {label}</p>
      <div className="relative mb-2"><Search size={14} className="absolute left-2.5 top-3 text-slate-400" /><input type="search" aria-label={`Tìm lựa chọn ${label}`} value={query} onChange={e => setQuery(e.target.value)} placeholder="Tìm lựa chọn…" className="w-full rounded-lg border border-slate-200 py-2 pl-8 pr-2 text-sm" /></div>
      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-slate-50"><input type="checkbox" checked={!selected.length} onChange={onClear} className="accent-blue-600" />{allLabel}</label>
      <div className="max-h-60 overflow-y-auto border-t border-slate-100">
        {options.filter(o => fold(o.label).includes(fold(query))).map(option => <label key={option.value} title={option.hint} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-2 text-sm hover:bg-blue-50">
          <input type="checkbox" className="mt-0.5 accent-blue-600" checked={selected.includes(option.value)} onChange={() => onToggle(option.value)} />
          <span className="min-w-0 flex-1 break-words">{option.label}</span><span className="shrink-0 text-xs text-slate-400">{option.count} từ</span>
        </label>)}
        {!options.some(o => fold(o.label).includes(fold(query))) && <p className="p-3 text-xs text-slate-400">Không có lựa chọn phù hợp.</p>}
      </div>
      <p className="border-t border-slate-100 px-2 pt-2 text-[11px] text-slate-400">Có thể chọn nhiều mục.</p>
    </div>
  </details>;
};
