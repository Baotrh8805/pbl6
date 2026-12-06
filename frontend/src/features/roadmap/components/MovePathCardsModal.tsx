import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useAsync } from "@/lib/useAsync";
import { fetchPathPlacements, movePathCards } from "@/services/learningPathService";
import { extractErrorMessage } from "@/services/apiClient";
import type { LearningPath } from "@/types/api.types";
import { dateForDay, formatShortDate } from "../roadmapUtils";

const field = "w-full min-w-0 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm";

export const MovePathCardsModal: React.FC<{ path: LearningPath; onClose: () => void; onMoved: (path: LearningPath) => void }> = ({ path, onClose, onMoved }) => {
  const formId = useId();
  const [version, setVersion] = useState(0);
  const rows = useAsync(() => fetchPathPlacements(path.id), [path.id], version);
  const [query, setQuery] = useState("");
  const [sourceChapter, setSourceChapter] = useState("");
  const [sourceDay, setSourceDay] = useState("");
  const [targetChapter, setTargetChapter] = useState("");
  const [targetDay, setTargetDay] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const chapters = path.chapters ?? [];
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const search = norm(query.trim());
  const shown = (rows.data ?? []).filter((r) => (!sourceChapter || r.chapterId === sourceChapter) && (!sourceDay || r.dayIndex === Number(sourceDay)) && (!search || norm(`${r.term} ${r.reading ?? ""} ${r.meaning ?? ""}`).includes(search)));
  const toggle = (id: string, checked: boolean) => setSelected((prev) => { const next = new Set(prev); if (checked) next.add(id); else next.delete(id); return next; });
  const days = Array.from({ length: path.totalDays }, (_, i) => i + 1);
  const dayLabel = (d: number) => `Ngày ${d} · ${formatShortDate(dateForDay(path.startDate, d, path.studyDays))}`;
  const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !selected.size || (!targetChapter && !targetDay)) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const next = await movePathCards(path.id, { ids: [...selected], chapterId: targetChapter || undefined, dayIndex: targetDay ? Number(targetDay) : undefined });
      setNotice(`Đã chuyển ${selected.size} thẻ.`);
      setSelected(new Set()); setVersion((n) => n + 1); onMoved(next);
    } catch (err) { setError(extractErrorMessage(err)); }
    finally { setSaving(false); }
  };
  return <Modal isOpen title="Chuyển thẻ giữa chương / ngày" icon="drive_file_move" size="3xl" onClose={() => { if (!saving) onClose(); }} closeOnBackdrop={!saving} footer={<>
    <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Đóng</Button>
    <Button type="submit" form={formId} isLoading={saving} disabled={!selected.size || (!targetChapter && !targetDay) || rows.loading}>Chuyển {selected.size || ""} thẻ</Button>
  </>}>
    <form id={formId} onSubmit={submit} className="flex flex-col gap-4 min-w-0">
      <p className="text-sm text-on-surface-variant">Chọn từ vựng rồi chọn chương hoặc ngày học đích. Bạn có thể chuyển nhiều thẻ cùng lúc; nội dung và lịch sử ôn vẫn được giữ. Ngày học ở đây là ngày học thẻ mới, lịch ôn SRS vẫn theo kết quả học của bạn.</p>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
      <fieldset disabled={saving} className="flex flex-col gap-3 min-w-0">
        <legend className="sr-only">Chọn thẻ cần chuyển</legend>
        <input className={field} type="search" aria-label="Tìm từ vựng cần chuyển" placeholder="Tìm từ vựng, cách đọc hoặc nghĩa…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="grid sm:grid-cols-2 gap-3">
          <SelectDropdown className={field} aria-label="Lọc chương nguồn" value={sourceChapter} onValueChange={(nextValue) => setSourceChapter(nextValue)}><option value="">Tất cả chương</option>{chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</SelectDropdown>
          <SelectDropdown className={field} aria-label="Lọc ngày nguồn" value={sourceDay} onValueChange={(nextValue) => setSourceDay(nextValue)}><option value="">Tất cả ngày học</option>{days.map((d) => <option key={d} value={d}>{dayLabel(d)}</option>)}</SelectDropdown>
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <span>{selected.size} thẻ đã chọn · {shown.length} thẻ đang hiển thị</span>
          <div className="flex gap-3"><button type="button" className="text-primary hover:underline" onClick={() => setSelected((prev) => new Set([...prev, ...shown.map((r) => r.id)]))}>Chọn các thẻ đang hiển thị</button><button type="button" className="text-primary hover:underline" onClick={() => setSelected(new Set())}>Bỏ chọn tất cả</button></div>
        </div>
        <div className="max-h-72 overflow-y-auto border border-surface-container-high rounded-xl divide-y divide-surface-container-high">
          {rows.loading ? <p className="p-3 text-sm">Đang tải thẻ…</p> : rows.error ? <p role="alert" className="p-3 text-sm text-error">{rows.error}</p> : !shown.length ? <p className="p-3 text-sm text-outline">Không có thẻ phù hợp.</p> : shown.map((r) => <label key={r.id} className="flex items-start gap-3 p-3 cursor-pointer hover:bg-surface-container-low">
            <input type="checkbox" checked={selected.has(r.id)} onChange={(e) => toggle(r.id, e.target.checked)} className="mt-1 accent-primary" />
            <span className="min-w-0 flex-1"><span lang="ja" className="font-semibold">{r.term}</span> <span lang="ja" className="text-sm text-outline">{r.reading}</span><span className="block text-sm break-words">{r.meaning}</span><span className="block text-xs text-outline">{chapters.find((c) => c.id === r.chapterId)?.title} · Ngày {r.dayIndex}{r.learned ? " · Đã học" : ""}</span></span>
          </label>)}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm">Chương đích<SelectDropdown className={field} value={targetChapter} onValueChange={(nextValue) => setTargetChapter(nextValue)}><option value="">Giữ chương hiện tại</option>{chapters.filter((c) => path.status === "DRAFT" || c.deckId).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</SelectDropdown></label>
          <label className="flex flex-col gap-1 text-sm">Ngày học đích<SelectDropdown className={field} value={targetDay} onValueChange={(nextValue) => setTargetDay(nextValue)}><option value="">Giữ ngày hiện tại</option>{days.map((d) => <option key={d} value={d}>{dayLabel(d)}</option>)}</SelectDropdown></label>
        </div>
      </fieldset>
    </form>
  </Modal>;
};
