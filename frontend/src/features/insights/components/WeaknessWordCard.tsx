import { ArrowUpRight } from "lucide-react";
import { Ruby } from "@/lib/ja";
import { splitContent } from "@/lib/cardContent";
import { REASON_HINTS, REASON_LABELS } from "@/lib/insightUtils";
import type { WeakCard, WeaknessReason } from "@/types/api.types";

interface Props {
  card: WeakCard;
  selected: boolean;
  onSelect: (checked: boolean) => void;
  onReason: (reason: WeaknessReason) => void;
  onDetails: () => void;
}

export const WeaknessWordCard = ({ card, selected, onSelect, onReason, onDetails }: Props) => <li className="flex h-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-3">
  <div className="flex items-start gap-2">
    <input className="mt-2 shrink-0 accent-blue-600" type="checkbox" aria-label={`Chọn ${card.term}`} checked={selected} onChange={e => onSelect(e.target.checked)} />
    <div lang="ja" className="min-w-0 flex-1 break-words text-lg font-semibold leading-relaxed text-slate-900"><Ruby term={card.term} reading={card.reading ?? undefined} /></div>
    <button type="button" onClick={onDetails} aria-label={`Xem nội dung thẻ ${card.term}`} aria-haspopup="dialog" title="Xem nội dung thẻ" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700 hover:border-blue-300 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><ArrowUpRight size={15} /></button>
  </div>
  <p className="mt-1 pl-6 text-sm leading-5 text-slate-700 line-clamp-2 break-words" title={splitContent(card.meaning).head}>{splitContent(card.meaning).head || "Chưa có nghĩa tiếng Việt"}</p>
  <div className="mt-auto pl-6 pt-2"><div className="flex flex-wrap content-start items-start gap-1" aria-label="Lý do cần củng cố">
    {card.reasons.map(reason => <button type="button" key={reason} onClick={() => onReason(reason)} title={REASON_HINTS[reason]} className={`rounded px-1.5 py-1 text-[11px] leading-4 ${reason === "very_lapses" ? "bg-red-700 text-white" : "bg-rose-50 text-rose-800 hover:bg-rose-100"}`}>{REASON_LABELS[reason]}</button>)}
  </div></div>
</li>;
