import { useState, useEffect, useRef, useMemo } from "react";
import type { Card, ExtractionItem, LearningPathChapter } from "@/types/api.types";
import { useAsync } from "@/lib/useAsync";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { extractErrorMessage } from "@/services/apiClient";
import { fetchDeck, updateCard } from "@/services/deckService";
import { fetchChapterItems, fetchPathPlacements, movePathCards, patchPathItems, reorderPathCards } from "@/services/learningPathService";
import { dateForDay, formatShortDate } from "@/features/roadmap/roadmapUtils";
import { ExpandableInput } from "@/features/insights/components/PreviewRemedialDeckModal";

const field = "w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";
type Word = { id: string; term: string; reading: string | null; meaning: string; selected: boolean; item?: ExtractionItem; card?: Card };

export function ChapterDayDisclosure(props: Parameters<typeof ChapterDayCards>[0]) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="pt-1"
      onToggle={(e) => {
        if (e.target === e.currentTarget) setOpen(e.currentTarget.open);
      }}
    >
      <summary className="cursor-pointer text-xs font-semibold text-on-surface-variant hover:text-primary flex items-center gap-1.5 select-none">
        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">edit_calendar</span>
        {/* Xem theo buổi đã có ở "Lịch theo buổi"; ở đây là chỗ duy nhất sửa thẻ / chuyển thẻ sang ngày, chương khác */}
        <span>Sửa thẻ hoặc chuyển ngày</span>
      </summary>
      {open && <div className="pt-3"><ChapterDayCards {...props} /></div>}
    </details>
  );
}

/** The same chapter/day hierarchy for the preview and the activated path. Source card IDs never change. */
export function ChapterDayCards({
  pathId,
  chapter,
  chapters,
  startDate,
  totalDays,
  studyDays,
  draft = false,
  disabled = false,
  onChanged,
  reloadKey = "",
}: {
  pathId: string;
  chapter: LearningPathChapter;
  chapters: LearningPathChapter[];
  startDate: string;
  totalDays: number;
  studyDays?: string;
  draft?: boolean;
  disabled?: boolean;
  onChanged?: () => void;
  reloadKey?: string;
}) {
  const [version, setVersion] = useState(0);
  const [day, setDay] = useState<number | "all" | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<Word | null>(null);
  const [moveTarget, setMoveTarget] = useState<{ ids: string[]; anchorRect: DOMRect | null } | null>(null);
  const [moveSearch, setMoveSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const availableChapters = chapters.filter((c) => draft || c.deckId);

  // Đóng danh sách chuyển thẻ khi bấm ra ngoài hoặc nhấn Esc
  useEffect(() => {
    if (!moveTarget) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setMoveTarget(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setMoveTarget(null);
      }
    };
    // The anchor rectangle belongs to the moment the menu opened. Close on outside scrolling
    // instead of leaving a fixed menu floating over a different card. Scrolling its own list stays open.
    const handleScroll = (e: Event) => {
      if (e.target instanceof Node && popoverRef.current?.contains(e.target)) return;
      setMoveTarget(null);
    };
    const handleResize = () => setMoveTarget(null);
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [moveTarget]);

  const data = useAsync(async () => {
    const [placements, source] = await Promise.all([
      fetchPathPlacements(pathId),
      draft
        ? fetchChapterItems(pathId, chapter.id)
        : chapter.deckId
          ? fetchDeck(chapter.deckId)
          : Promise.reject(new Error("Bộ thẻ không còn tồn tại.")),
    ]);
    const words: Word[] = Array.isArray(source)
      ? source.map((item) => ({
          id: item.id,
          term: item.term,
          reading: item.reading,
          meaning: item.meaningVi ?? "",
          selected: item.selected,
          item,
        }))
      : source.cards.map((card) => ({
          id: card.id,
          term: card.term,
          reading: card.reading,
          meaning: card.meaning,
          selected: true,
          card,
        }));
    return { words, placements: placements.filter((p) => p.chapterId === chapter.id) };
  }, [pathId, chapter.id, chapter.deckId, draft, version, reloadKey]);

  const fetchedWords = data.data?.words;
  const [wordEdits, setWordEdits] = useState<{ src: Word[] | undefined; words: Word[] }>({
    src: fetchedWords,
    words: fetchedWords ?? [],
  });
  const localWords = wordEdits.src === fetchedWords ? wordEdits.words : (fetchedWords ?? []);
  const setLocalWords = (next: Word[] | ((prev: Word[]) => Word[])) => {
    setWordEdits((prev) => {
      const cur = prev.src === fetchedWords ? prev.words : (fetchedWords ?? []);
      return { src: fetchedWords, words: typeof next === "function" ? next(cur) : next };
    });
  };

  const words = localWords.length > 0 ? localWords : (fetchedWords ?? []);
  const placements = data.data?.placements ?? [];
  const days = [...new Set(placements.map((p) => p.dayIndex))].sort((a, b) => a - b);
  const omitted = words.filter((w) => !w.selected);
  const byId = new Map(words.map((w) => [w.id, w]));

  const dayLabel = (n: number) => `Ngày ${n} · ${formatShortDate(dateForDay(startDate, n, studyDays))}`;

  const changed = () => {
    setVersion((n) => n + 1);
    setSelected(new Set());
    onChanged?.();
  };

  const run = async (action: () => Promise<unknown>, done?: () => void) => {
    setSaving(true);
    setError(null);
    try {
      await action();
      done?.();
      changed();
    } catch (e) {
      setError(extractErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const handleCardFieldChange = (wordId: string, field: "term" | "reading" | "meaning", val: string) => {
    setLocalWords((prev) =>
      prev.map((w) => (w.id === wordId ? { ...w, [field]: val } : w))
    );
  };

  const handleCardFieldCommit = async (w: Word, field: "term" | "reading" | "meaning", val: string) => {
    const trimmed = val.trim();
    if (field !== "reading" && !trimmed) {
      setError(field === "term" ? "Từ vựng không được để trống." : "Nghĩa tiếng Việt không được để trống.");
      if (data.data?.words) setLocalWords(data.data.words);
      return;
    }
    const originalVal = field === "reading" ? (w.reading ?? "") : (w[field] ?? "");
    if (val === originalVal) return;

    const nextTerm = field === "term" ? trimmed : w.term;
    const nextReading = field === "reading" ? (trimmed || null) : w.reading;
    const nextMeaning = field === "meaning" ? trimmed : w.meaning;

    await run(async () => {
      if (draft) {
        await patchPathItems(pathId, [
          {
            id: w.id,
            term: nextTerm,
            reading: nextReading ?? "",
            meaningVi: nextMeaning,
            example: w.item?.example ?? "",
            exampleVi: w.item?.exampleVi ?? "",
          },
        ]);
      } else if (chapter.deckId && w.card) {
        await updateCard(chapter.deckId, w.id, {
          ...w.card,
          term: nextTerm,
          reading: nextReading,
          meaning: nextMeaning,
          readingSegments:
            nextTerm === w.card.term && nextReading === w.card.reading
              ? w.card.readingSegments
              : [],
        });
      }
    });
  };

  const openMove = (ids: string[], rect?: DOMRect | null) => {
    setError(null);
    setMoveSearch("");
    setMoveTarget({ ids, anchorRect: rect ?? null });
  };

  const executeMove = (ids: string[], chapterId: string, dayNum: number) => {
    setMoveTarget(null);
    void run(() =>
      movePathCards(pathId, {
        ids,
        chapterId,
        dayIndex: dayNum,
      })
    );
  };

  const allDestinations = useMemo(() => {
    const labelFor = (n: number) => `Ngày ${n} · ${formatShortDate(dateForDay(startDate, n, studyDays))}`;
    const list: { chapterId: string; chapterTitle: string; dayNum: number; label: string }[] = [];
    if (availableChapters.length <= 1) {
      const ch = availableChapters[0] ?? chapter;
      for (let d = 1; d <= totalDays; d++) {
        list.push({
          chapterId: ch.id,
          chapterTitle: ch.title,
          dayNum: d,
          label: labelFor(d),
        });
      }
    } else {
      for (const ch of availableChapters) {
        const from = ch.dayFrom > 0 ? ch.dayFrom : 1;
        const to = ch.dayTo > 0 ? ch.dayTo : totalDays;
        for (let d = from; d <= to; d++) {
          list.push({
            chapterId: ch.id,
            chapterTitle: ch.title,
            dayNum: d,
            label: `${ch.title} · ${labelFor(d)}`,
          });
        }
      }
    }
    return list;
  }, [availableChapters, chapter, totalDays, startDate, studyDays]);

  const filteredDestinations = useMemo(() => {
    if (!moveSearch.trim()) return allDestinations;
    const q = moveSearch.trim().toLowerCase();
    return allDestinations.filter(
      (dest) =>
        dest.label.toLowerCase().includes(q) ||
        dest.chapterTitle.toLowerCase().includes(q) ||
        String(dest.dayNum) === q ||
        `ngày ${dest.dayNum}`.includes(q)
    );
  }, [allDestinations, moveSearch]);

  let popoverTop = 100;
  let popoverLeft = 100;
  const popoverWidth = typeof window === "undefined" ? 384 : Math.min(384, window.innerWidth - 24);
  const popoverHeight = typeof window === "undefined" ? 360 : Math.min(360, window.innerHeight - 24);
  if (moveTarget?.anchorRect && typeof window !== "undefined") {
    const rect = moveTarget.anchorRect;
    popoverTop = rect.bottom + 4;
    if (popoverTop + popoverHeight > window.innerHeight - 12) {
      popoverTop = Math.max(12, rect.top - popoverHeight - 4);
    }
    popoverLeft = rect.right - popoverWidth;
    if (popoverLeft < 10) popoverLeft = 10;
    if (popoverLeft + popoverWidth > window.innerWidth - 10) {
      popoverLeft = window.innerWidth - popoverWidth - 10;
    }
  } else if (typeof window !== "undefined") {
    popoverTop = Math.max(80, window.innerHeight / 2 - 150);
    popoverLeft = Math.max(12, (window.innerWidth - popoverWidth) / 2);
  }

  const reorder = (dayIndex: number, currentCards: Word[], index: number, offset: number) => {
    const ids = currentCards.map((w) => w.id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    void run(() => reorderPathCards(pathId, { ids, chapterId: chapter.id, dayIndex }));
  };

  const save = () =>
    edit &&
    void run(
      async () => {
        if (!edit.term.trim() || !edit.meaning.trim()) throw new Error("Hãy nhập từ và nghĩa tiếng Việt.");
        if (draft) {
          await patchPathItems(pathId, [
            {
              id: edit.id,
              term: edit.term,
              reading: edit.reading ?? "",
              meaningVi: edit.meaning,
              example: edit.item?.example ?? "",
              exampleVi: edit.item?.exampleVi ?? "",
            },
          ]);
        } else if (chapter.deckId && edit.card) {
          await updateCard(chapter.deckId, edit.id, {
            ...edit.card,
            term: edit.term,
            reading: edit.reading,
            meaning: edit.meaning,
            readingSegments:
              edit.term === edit.card.term && edit.reading === edit.card.reading
                ? edit.card.readingSegments
                : [],
          });
        }
      },
      () => setEdit(null)
    );

  // Render danh sách từ vựng theo dạng chia khung từng trường và ngày học ở cuối
  const renderCardList = (currentDay: number | "all") => {
    const cardsForDay =
      currentDay === "all"
        ? placements.map((p) => byId.get(p.id)).filter((w): w is Word => !!w)
        : currentDay === 0
          ? omitted
          : placements
              .filter((p) => p.dayIndex === currentDay)
              .map((p) => byId.get(p.id))
              .filter((w): w is Word => !!w);

    const title =
      currentDay === "all"
        ? "Toàn bộ thẻ trong chương"
        : currentDay === 0
          ? "Thẻ chưa đưa vào lịch"
          : dayLabel(currentDay);

    const showDayCol = currentDay === "all";
    const gridColsClass = showDayCol
      ? "grid-cols-[44px_160px_140px_1fr_95px_auto]"
      : "grid-cols-[44px_160px_140px_1fr_auto]";
    const tableMinWClass = showDayCol ? "min-w-[880px]" : "min-w-[760px]";

    return (
      <div className="mt-2 space-y-3 rounded-2xl border border-blue-200 bg-blue-50/30 p-3 sm:p-4">
        {/* Thanh công cụ danh sách */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 pb-2.5 text-sm">
          <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[18px] text-blue-600">format_list_bulleted</span>
            <span>{title} · {cardsForDay.length} thẻ</span>
          </h4>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled || saving || cardsForDay.length === 0}
              onClick={() => {
                const selectableIds = cardsForDay.filter((w) => w.selected).map((w) => w.id);
                const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.has(id));
                if (allSelected) {
                  setSelected((old) => {
                    const next = new Set(old);
                    selectableIds.forEach((id) => next.delete(id));
                    return next;
                  });
                } else {
                  setSelected((old) => {
                    const next = new Set(old);
                    selectableIds.forEach((id) => next.add(id));
                    return next;
                  });
                }
              }}
              className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer transition-colors shadow-2xs"
            >
              {cardsForDay.filter((w) => w.selected).every((w) => selected.has(w.id)) && cardsForDay.length > 0
                ? "Bỏ chọn tất cả"
                : "Chọn tất cả"}
            </button>

            {selected.size > 0 && (
              <Button
                type="button"
                size="sm"
                disabled={disabled || saving}
                onClick={(e) => {
                  e.stopPropagation();
                  openMove([...selected], e.currentTarget.getBoundingClientRect());
                }}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">swap_horiz</span>
                <span>Chuyển {selected.size} thẻ đã chọn</span>
                <span className="material-symbols-outlined text-[16px] text-white/80">expand_more</span>
              </Button>
            )}
          </div>
        </div>

        {/* Khung cuộn ngang đảm bảo các cột thẳng hàng và không bị co vỡ */}
        <div className="overflow-x-auto">
          <div className={`${tableMinWClass} space-y-2`}>
            {/* Header các cột chia khung rõ ràng */}
            <div className={`grid ${gridColsClass} gap-2.5 px-3 py-2 bg-slate-100/90 rounded-xl font-bold text-slate-600 text-xs border border-slate-200 items-center`}>
              <div className="text-center">STT</div>
              <div>Từ vựng (Kanji)</div>
              <div>Cách đọc</div>
              <div>Nghĩa tiếng Việt</div>
              {showDayCol && <div className="text-center">Ngày học</div>}
              <div className="text-right pr-2">Thao tác</div>
            </div>

            {/* Danh sách thẻ: 1 HÀNG 1 TỪ, CHIA KHUNG TỪNG TRƯỜNG, BẤM VÀO SỬA TRỰC TIẾP */}
            {cardsForDay.map((w, index) => {
              const placement = placements.find((p) => p.id === w.id);
              const cardDay = placement?.dayIndex;

              return (
                <div
                  key={w.id}
                  className={`grid ${gridColsClass} gap-2.5 items-center p-2.5 rounded-xl border transition-all ${
                    selected.has(w.id)
                      ? "border-blue-400 bg-blue-50/80 shadow-xs ring-1 ring-blue-300"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-2xs"
                  }`}
                >
                  {/* Cột 1: Checkbox & STT */}
                  <div className="flex items-center justify-center gap-1.5 shrink-0">
                    {w.selected && (
                      <input
                        type="checkbox"
                        aria-label={`Chọn chuyển ${w.term}`}
                        disabled={disabled || saving}
                        checked={selected.has(w.id)}
                        onChange={(e) =>
                          setSelected((old) => {
                            const next = new Set(old);
                            if (e.target.checked) next.add(w.id);
                            else next.delete(w.id);
                            return next;
                          })
                        }
                        className="accent-blue-600 w-4 h-4 rounded cursor-pointer shrink-0"
                      />
                    )}
                    <span className="text-xs font-bold text-slate-400">
                      {index + 1}
                    </span>
                  </div>

                  {/* Cột 2: Ô Từ vựng - Phóng to khi bấm như tạo lộ trình */}
                  <div className="min-w-0">
                    <ExpandableInput
                      value={w.term}
                      onChange={(val) => handleCardFieldChange(w.id, "term", val)}
                      onCommit={(val) => void handleCardFieldCommit(w, "term", val)}
                      label="Từ vựng (Kanji)"
                      placeholder="Từ vựng"
                      isJapanese
                      disabled={disabled || saving}
                      expandWidthClass="w-[280px] -left-2"
                    />
                  </div>

                  {/* Cột 3: Ô Cách đọc - Phóng to khi bấm như tạo lộ trình */}
                  <div className="min-w-0">
                    <ExpandableInput
                      value={w.reading || ""}
                      onChange={(val) => handleCardFieldChange(w.id, "reading", val)}
                      onCommit={(val) => void handleCardFieldCommit(w, "reading", val)}
                      label="Cách đọc (Furigana)"
                      placeholder="Hiragana"
                      isJapanese
                      disabled={disabled || saving}
                      expandWidthClass="w-[260px] -left-4"
                    />
                  </div>

                  {/* Cột 4: Ô Nghĩa tiếng Việt - Phóng to đa dòng khi bấm như tạo lộ trình */}
                  <div className="min-w-0">
                    <ExpandableInput
                      value={w.meaning}
                      onChange={(val) => handleCardFieldChange(w.id, "meaning", val)}
                      onCommit={(val) => void handleCardFieldCommit(w, "meaning", val)}
                      label="Nghĩa tiếng Việt"
                      placeholder="Nghĩa tiếng Việt"
                      multiline
                      disabled={disabled || saving}
                      expandWidthClass="w-[380px] -left-12 sm:-left-20"
                    />
                  </div>

                  {/* Cột 5: Khung Ngày học (Chỉ hiện khi đang xem Toàn bộ thẻ trong chương) */}
                  {showDayCol && (
                    <div className="flex items-center justify-center">
                      <div
                        className="h-8 px-2.5 rounded-lg border border-blue-200 bg-blue-50/90 flex items-center justify-center text-center shadow-2xs w-full"
                        title={`Thuộc Ngày ${cardDay ?? 1}`}
                      >
                        <span className="text-xs font-bold text-blue-800 whitespace-nowrap">
                          Ngày {cardDay ?? 1}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Cột Thao tác - 1 nút sửa ở cuối để sửa cho hàng đó */}
                  <div className="flex items-center justify-end gap-1.5 shrink-0 flex-nowrap">
                    <button
                      type="button"
                      disabled={disabled || saving}
                      onClick={() => {
                        setError(null);
                        setEdit({ ...w });
                      }}
                      className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 hover:text-blue-600 text-slate-500 transition-colors cursor-pointer inline-flex items-center justify-center shadow-2xs shrink-0"
                      title="Sửa toàn bộ thẻ này"
                      aria-label={`Sửa thẻ ${w.term}`}
                    >
                      <span className="material-symbols-outlined text-[16px]">edit</span>
                    </button>

                    {w.selected && (
                      <button
                        type="button"
                        disabled={disabled || saving}
                        onClick={(e) => {
                          e.stopPropagation();
                          openMove([w.id], e.currentTarget.getBoundingClientRect());
                        }}
                        className="h-8 px-2.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                        title="Chuyển thẻ sang ngày hoặc chương khác"
                      >
                        <span className="material-symbols-outlined text-[15px]">swap_horiz</span>
                        <span>Chuyển ngày / chương</span>
                        <span className="material-symbols-outlined text-[15px] text-blue-500">expand_more</span>
                      </button>
                    )}

                    {w.selected && typeof currentDay === "number" && currentDay > 0 && (
                      <div className="h-8 inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Đưa ${w.term} lên trước`}
                          disabled={disabled || saving || index === 0}
                          onClick={() => reorder(currentDay, cardsForDay, index, -1)}
                          className="h-6 w-6 rounded hover:bg-white text-slate-600 hover:text-blue-600 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer inline-flex items-center justify-center"
                          title="Đưa lên trước"
                        >
                          <span className="material-symbols-outlined text-[14px]">arrow_upward</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Đưa ${w.term} xuống sau`}
                          disabled={disabled || saving || index === cardsForDay.length - 1}
                          onClick={() => reorder(currentDay, cardsForDay, index, 1)}
                          className="h-6 w-6 rounded hover:bg-white text-slate-600 hover:text-blue-600 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer inline-flex items-center justify-center"
                          title="Đưa xuống sau"
                        >
                          <span className="material-symbols-outlined text-[14px]">arrow_downward</span>
                        </button>
                      </div>
                    )}

                    {draft && (
                      <button
                        type="button"
                        disabled={disabled || saving}
                        onClick={() =>
                          void run(() =>
                            patchPathItems(pathId, [{ id: w.id, selected: !w.selected }])
                          )
                        }
                        className="h-8 px-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {w.selected ? "Bỏ khỏi lịch" : "Thêm vào lịch"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {data.loading ? (
        <p role="status" className="text-sm text-slate-500">Đang tải lịch học…</p>
      ) : data.error ? (
        <div role="alert">
          <p className="text-sm text-error">{data.error}</p>
          <button type="button" onClick={() => setVersion((n) => n + 1)} className="text-sm text-blue-600">
            Thử lại
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {/* Nút Xem toàn bộ chương */}
          <div className="flex flex-col">
            <button
              type="button"
              aria-pressed={day === "all"}
              onClick={() => {
                setDay(day === "all" ? null : "all");
                setSelected(new Set());
              }}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-left text-sm transition-all cursor-pointer ${
                day === "all"
                  ? "border-blue-500 bg-blue-50 text-blue-900 shadow-2xs ring-1 ring-blue-500/20"
                  : "border-slate-200 bg-white text-slate-900 hover:border-blue-300"
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-100 font-bold text-purple-700">
                  <span className="material-symbols-outlined text-[18px]">format_list_bulleted</span>
                </span>
                <span className="font-semibold">Toàn bộ thẻ trong chương</span>
              </span>

              <span className="flex items-center gap-3">
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  Tổng: {placements.length} thẻ
                </span>
                <span
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    day === "all"
                      ? "bg-blue-600 text-white shadow-2xs"
                      : "bg-blue-100 text-blue-700"
                  }`}
                >
                  {day === "all" ? "Ẩn thẻ" : "Xem thẻ"}
                </span>
              </span>
            </button>

            {/* HIỂN THỊ DANH SÁCH NGAY DƯỚI TOÀN BỘ NẾU ĐƯỢC MỞ */}
            {day === "all" && renderCardList("all")}
          </div>

          {/* Danh sách từng ngày học */}
          {days.map((n) => (
            <div key={n} className="flex flex-col">
              <button
                type="button"
                aria-pressed={day === n}
                onClick={() => {
                  setDay(day === n ? null : n);
                  setSelected(new Set());
                }}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-left text-sm transition-all cursor-pointer ${
                  day === n
                    ? "border-blue-500 bg-blue-50 text-blue-900 shadow-2xs ring-1 ring-blue-500/20"
                    : "border-slate-200 bg-white text-slate-900 hover:border-blue-300"
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 font-bold text-blue-700">
                    {n}
                  </span>
                  <span className="font-semibold">{dayLabel(n)}</span>
                </span>

                <span className="flex items-center gap-3">
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                    Tổng: {placements.filter((p) => p.dayIndex === n).length} thẻ
                  </span>
                  <span
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      day === n
                        ? "bg-blue-600 text-white shadow-2xs"
                        : "bg-blue-100 text-blue-700"
                    }`}
                  >
                    {day === n ? "Ẩn thẻ" : "Xem thẻ"}
                  </span>
                </span>
              </button>

              {/* HIỂN THỊ DANH SÁCH NGAY DƯỚI NGÀY ĐƯỢC CHỌN */}
              {day === n && renderCardList(n)}
            </div>
          ))}

          {/* Thẻ chưa đưa vào lịch nếu có */}
          {omitted.length > 0 && (
            <div className="flex flex-col">
              <button
                type="button"
                onClick={() => {
                  setDay(day === 0 ? null : 0);
                  setSelected(new Set());
                }}
                className={`rounded-xl border p-3 text-left text-sm transition-all flex items-center justify-between cursor-pointer ${
                  day === 0 ? "border-amber-500 bg-amber-50 text-amber-900 shadow-2xs" : "border-slate-200 bg-white"
                }`}
              >
                <span className="font-semibold">Thẻ chưa đưa vào lịch · {omitted.length} từ</span>
                <span
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    day === 0 ? "bg-amber-600 text-white" : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {day === 0 ? "Ẩn thẻ" : "Xem thẻ"}
                </span>
              </button>

              {/* HIỂN THỊ DANH SÁCH NGAY DƯỚI PHẦN CHƯA CHỌN */}
              {day === 0 && renderCardList(0)}
            </div>
          )}
        </div>
      )}

      {error && !edit && !moveTarget && <p role="alert" className="text-sm text-error">{error}</p>}

      {/* Modal Sửa Thẻ */}
      <Modal
        isOpen={edit !== null}
        onClose={() => {
          if (!saving) setEdit(null);
        }}
        title={edit ? `Chỉnh sửa thẻ: ${edit.term}` : "Nội dung thẻ"}
        size="2xl"
        footer={
          <>
            <Button variant="outline" disabled={saving} onClick={() => setEdit(null)}>
              Hủy
            </Button>
            <Button disabled={disabled} isLoading={saving} onClick={save}>
              Lưu thay đổi
            </Button>
          </>
        }
      >
        {edit && (
          <div className="space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              Từ / mẫu câu
              <input
                maxLength={200}
                className={field}
                value={edit.term}
                onChange={(e) => setEdit({ ...edit, term: e.target.value })}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Cách đọc
              <input
                maxLength={200}
                className={field}
                value={edit.reading ?? ""}
                onChange={(e) => setEdit({ ...edit, reading: e.target.value })}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Nghĩa tiếng Việt và nội dung thẻ
              <textarea
                maxLength={draft ? 1000 : undefined}
                rows={6}
                className={field}
                value={edit.meaning}
                onChange={(e) => setEdit({ ...edit, meaning: e.target.value })}
              />
            </label>
            {edit.item && (
              <>
                <label className="block text-sm font-medium text-slate-700">
                  Ví dụ tiếng Nhật
                  <textarea
                    maxLength={500}
                    rows={2}
                    className={field}
                    value={edit.item.example ?? ""}
                    onChange={(e) => setEdit({ ...edit, item: { ...edit.item!, example: e.target.value } })}
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Nghĩa ví dụ tiếng Việt
                  <textarea
                    maxLength={500}
                    rows={2}
                    className={field}
                    value={edit.item.exampleVi ?? ""}
                    onChange={(e) => setEdit({ ...edit, item: { ...edit.item!, exampleVi: e.target.value } })}
                  />
                </label>
              </>
            )}
            {error && <p role="alert" className="text-sm text-error">{error}</p>}
          </div>
        )}
      </Modal>

      {/* List thả xuống chuyển ngày / chương có tìm kiếm (Searchable Dropdown Menu) */}
      {moveTarget && (
        <div
          ref={popoverRef}
          style={{
            position: "fixed",
            top: `${popoverTop}px`,
            left: `${popoverLeft}px`,
            width: `${popoverWidth}px`,
            maxHeight: `${popoverHeight}px`,
          }}
          className="z-50 flex flex-col overflow-hidden bg-white rounded-xl shadow-xl border border-slate-200/90 py-1.5 px-1 animate-in fade-in zoom-in-95 duration-100"
        >
          {/* Ô tìm kiếm trong list thả xuống */}
          <div className="shrink-0 bg-white px-2 pt-1 pb-2 border-b border-slate-100">
            <div className="relative">
              <span className="material-symbols-outlined absolute left-2 top-1/2 -translate-y-1/2 text-[14px] text-slate-400 pointer-events-none">
                search
              </span>
              <input
                type="text"
                autoFocus
                value={moveSearch}
                onChange={(e) => setMoveSearch(e.target.value)}
                placeholder="Tìm ngày hoặc chương..."
                className="w-full pl-6 pr-6 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
              {moveSearch && (
                <button
                  type="button"
                  onClick={() => setMoveSearch("")}
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                  title="Xoá tìm kiếm"
                >
                  <span className="material-symbols-outlined text-[12px]">close</span>
                </button>
              )}
            </div>
          </div>

          {/* Danh sách các mục thả xuống */}
          <div className="min-h-0 overflow-y-auto overscroll-contain py-1 space-y-0.5">
            {filteredDestinations.length === 0 ? (
              <div className="py-3 text-center text-xs text-slate-400">
                Không tìm thấy ngày hoặc chương
              </div>
            ) : (
              filteredDestinations.map((dest) => {
                const isCurrent =
                  dest.chapterId === chapter.id &&
                  moveTarget.ids.length === 1 &&
                  placements.find((p) => p.id === moveTarget.ids[0])?.dayIndex === dest.dayNum;

                return (
                  <button
                    key={`${dest.chapterId}-${dest.dayNum}`}
                    type="button"
                    disabled={saving || isCurrent}
                    onClick={() => executeMove(moveTarget.ids, dest.chapterId, dest.dayNum)}
                    className={`w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                      isCurrent
                        ? "bg-slate-50 text-slate-400 cursor-default"
                        : "hover:bg-blue-50 text-slate-700 hover:text-blue-700 font-medium cursor-pointer"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <span className="w-4 h-4 rounded bg-blue-100 text-blue-700 font-bold text-[9px] flex items-center justify-center shrink-0">
                        {dest.dayNum}
                      </span>
                      <span className="truncate">{dest.label}</span>
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] text-slate-400 font-normal shrink-0">
                        (Hiện tại)
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
