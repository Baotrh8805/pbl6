import { SelectDropdown } from "@/components/ui/SelectDropdown";
import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowRight, BookOpen, CalendarDays, Plus } from "lucide-react";
import { Ruby } from "@/lib/ja";
import { splitContent } from "@/lib/cardContent";
import { REMEDIAL_GROUP_OPTIONS } from "@/lib/insightUtils";
import { addScheduledLesson, moveScheduledCard, previewPlacements, reordered } from "../remedialPreview";
import type { RemedialPreview, WeaknessGroupBy } from "@/types/api.types";

interface Props {
  preview: RemedialPreview;
  onChange: (preview: RemedialPreview) => void;
  disabled: boolean;
  title?: string;
  groupBy?: WeaknessGroupBy;
  merging: boolean;
}

const actionClass = "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 disabled:cursor-not-allowed";

export const RemedialScheduleEditor = ({ preview, onChange, disabled, title, groupBy, merging }: Props) => {
  const [day, setDay] = useState(1);
  const lessons = preview.chapters.filter(c => c.scheduledDay === day);
  const total = previewPlacements(preview).length;
  const grouping = REMEDIAL_GROUP_OPTIONS.find(option => option.value === groupBy);
  const dayCards = lessons.flatMap(c => c.cards);
  const date = new Date(`${preview.startDate}T00:00:00`);
  date.setDate(date.getDate() + day - 1);
  const dateLabel = date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });

  const addLesson = () => onChange(addScheduledLesson(preview, day, crypto.randomUUID()));
  const transfer = (cardId: string, value: string) => {
    let draft = preview;
    let target = value;
    if (value.startsWith("new-day:")) {
      const targetDay = Number(value.slice(8));
      target = crypto.randomUUID();
      draft = addScheduledLesson(preview, targetDay, target);
    }
    onChange(moveScheduledCard(draft, cardId, target));
  };

  return <fieldset disabled={disabled} className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Xem trước lộ trình mới</p>
        <h3 className="mt-1 text-lg font-bold text-slate-900">{title || "Lịch học bổ khuyết"}</h3></div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-700">{total} từ · {preview.days} ngày</span>
        {grouping && <span className="rounded-full border border-blue-200 bg-white px-3 py-1.5 text-sm font-medium text-blue-700">Cách nhóm: {grouping.label}</span>}
      </div>
    </div>
    {grouping && <p aria-label="Cách nhóm từ khi chia bài học" className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">{grouping.hint}</p>}
    <p className="text-sm text-slate-500">Sắp xếp từ vào ngày và bài học bên dưới. Các bài này thuộc lộ trình mới; bộ thẻ nguồn chỉ dùng để tham chiếu.</p>
    <div className="grid gap-4 lg:grid-cols-[150px_minmax(0,1fr)]">
      <nav aria-label="Ngày trong lộ trình mới" className="flex flex-wrap gap-2 lg:flex-col lg:self-start">
        {Array.from({ length: preview.days }, (_, i) => {
          const n = i + 1;
          const count = preview.chapters.filter(c => c.scheduledDay === n).reduce((sum, c) => sum + c.cards.length, 0);
          return <button type="button" key={n} aria-pressed={day === n} onClick={() => setDay(n)}
            className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${day === n ? "bg-blue-600 font-semibold text-white shadow-sm" : "bg-slate-50 text-slate-600 hover:bg-blue-50"}`}>
            <span>Ngày {n}</span><span className={`text-xs ${day === n ? "text-blue-100" : "text-slate-400"}`}>{count ? `${count} từ mới` : "Ôn tập"}</span>
          </button>;
        })}
      </nav>
      <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50/50">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2 text-slate-900"><CalendarDays size={18} className="text-blue-600" /><h4 className="font-semibold">Ngày {day} <span className="font-normal text-slate-400">· {dateLabel}</span></h4></div>
          <span className="text-xs text-slate-500">{dayCards.length ? `${dayCards.length} từ mới` : "Ngày ôn tập"}</span>
        </div>
        <div className="space-y-3 p-3 sm:p-4">
          {!dayCards.length && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-6 text-sm text-emerald-900"><p className="font-semibold">Ôn tập các từ đã học</p><p className="mt-1">Ngày này không có từ mới. Số từ cần ôn sẽ được cập nhật theo kết quả Lại / Khó / Tốt / Dễ và lịch đến hạn thực tế.</p><p className="mt-2 text-xs text-emerald-700">Bạn vẫn có thể chuyển từ mới từ ngày khác sang đây nếu muốn.</p></div>}
          {lessons.map(lesson => <section key={lesson.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-blue-50/50 px-4 py-2.5">
              <h5 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><BookOpen size={16} className="text-blue-600" />{lesson.title}</h5>
              <span className="text-xs text-slate-400">{lesson.cards.length} từ</span>
            </div>
            {!lesson.cards.length && <p className="px-4 py-5 text-sm text-slate-400">Chuyển từ vào bài này để chia nhỏ ngày học. Bài trống sẽ không được tạo.</p>}
            <ul className="divide-y divide-slate-100">
              {lesson.cards.map((card, index) => <li key={card.source.cardId} className="flex flex-wrap items-center gap-3 px-4 py-4">
                <div className="min-w-0 flex-1 basis-48">
                  <div className="text-lg font-semibold text-slate-900"><Ruby term={card.source.term} reading={card.source.reading ?? undefined} /></div>
                  <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-600" title={splitContent(card.source.meaning).head}>{splitContent(card.source.meaning).head}</p>
                  <p className="mt-1 truncate text-[11px] text-slate-400" title={`Nguồn: ${card.source.deckTitle}`}>Nguồn: {card.source.deckTitle}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" className={actionClass} disabled={index === 0} aria-label={`Đưa ${card.source.term} lên trong ${lesson.title}`} onClick={() => onChange({ ...preview, chapters: preview.chapters.map(c => c.key === lesson.key ? { ...c, cards: reordered(c.cards, index, -1) } : c) })}><ArrowUp size={14} /></button>
                  <button type="button" className={actionClass} disabled={index === lesson.cards.length - 1} aria-label={`Đưa ${card.source.term} xuống trong ${lesson.title}`} onClick={() => onChange({ ...preview, chapters: preview.chapters.map(c => c.key === lesson.key ? { ...c, cards: reordered(c.cards, index, 1) } : c) })}><ArrowDown size={14} /></button>
                  <div className="relative ml-1"><ArrowRight size={13} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 text-blue-600" />
                    <SelectDropdown aria-label={`Chuyển ${card.source.term} sang ngày hoặc bài khác trong lộ trình mới`} value="" onValueChange={(nextValue) => transfer(card.source.cardId, nextValue)} className="h-8 w-40 rounded-lg border border-blue-200 bg-blue-50 pl-7 pr-2 text-xs font-medium text-blue-700">
                      <option value="" disabled>Chuyển sang…</option>
                      {Array.from({ length: preview.days }, (_, d) => {
                        const targets = preview.chapters.filter(c => c.scheduledDay === d + 1);
                        return <optgroup key={d} label={`Ngày ${d + 1}`}>
                          {targets.filter(c => c.key !== lesson.key).map(c => <option key={c.key} value={c.key}>Ngày {d + 1} · {c.title}</option>)}
                          {!targets.length && <option value={`new-day:${d + 1}`}>Ngày {d + 1} · Bài mới</option>}
                        </optgroup>;
                      })}
                    </SelectDropdown>
                  </div>
                </div>
              </li>)}
            </ul>
          </section>)}
          <button type="button" disabled={preview.chapters.length >= 150} onClick={addLesson} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-blue-200 px-4 py-3 text-sm font-medium text-blue-600 hover:bg-blue-50 disabled:opacity-40"><Plus size={16} />Thêm bài cho ngày {day}</button>
        </div>
      </div>
    </div>
    <p className="text-xs text-slate-400">Chỉ lưu lịch và tạo bộ thẻ mới khi bạn bấm “Chốt và tạo lộ trình”.{merging && " Chỉ các từ còn tồn được chọn mới chuyển khỏi lịch cũ; lịch sử ôn được giữ lại."}</p>
  </fieldset>;
};
