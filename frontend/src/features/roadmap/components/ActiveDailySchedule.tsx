import React, { useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { LearningPath, SessionCard } from "@/types/api.types";
import { useAsync } from "@/lib/useAsync";
import { dayKey } from "@/lib/learningStats";
import { fetchPathPlacements, type PathPlacement } from "@/services/learningPathService";
import {
  computeSpacedRepetitionReviews,
  dateForDay,
  formatShortDate,
  sessionUrl,
  type SpacedReviewCard,
} from "@/features/roadmap/roadmapUtils";
import { ReviewCardsModal } from "./ReviewCardsModal";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

interface ActiveDailyScheduleProps {
  path: LearningPath;
  onChanged?: () => void;
}

interface LessonItemOnDay {
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  isContinuation: boolean;
  cards: PathPlacement[];
}

interface DailyScheduleSummary {
  dayNum: number;
  dateStr: string;
  dateLabel: string;
  isToday: boolean;
  isPast: boolean;
  totalLoad: number;
  newCardsCount: number;
  reviewCount: number;
  lessonItems: LessonItemOnDay[];
  reviewCards: SpacedReviewCard[];
  reviewMilestoneCounts: Record<number, number>;
}

export const ActiveDailySchedule: React.FC<ActiveDailyScheduleProps> = ({ path }) => {
  const navigate = useNavigate();
  const [viewingReviewDay, setViewingReviewDay] = useState<DailyScheduleSummary | null>(null);
  const [viewingLessonModal, setViewingLessonModal] = useState<{ title: string; cards: PathPlacement[] } | null>(null);
  const [reloadKey] = useState(0);
  // Buổi đang mở; undefined = mặc định (hôm nay, không có thì buổi kế tiếp), null = đóng hết. Mỗi lúc chỉ mở một buổi.
  const [pickedDay, setPickedDay] = useState<number | null | undefined>(undefined);

  const { data: placements, loading, error } = useAsync(
    () => fetchPathPlacements(path.id),
    [path.id, path.lastRebalancedAt, reloadKey]
  );

  const totalDays = Math.max(1, path.totalDays || 1);
  const chapters = useMemo(() => path.chapters ?? [], [path.chapters]);

  // Tính toán phân bổ học mới và ôn tập từng ngày
  const dailySummaries = useMemo<DailyScheduleSummary[]>(() => {
    if (!placements || placements.length === 0) return [];

    const chapterMap = new Map<string, { title: string; position: number }>();
    chapters.forEach((c) => {
      chapterMap.set(c.id, { title: c.title, position: c.position });
    });

    const todayStr = dayKey(new Date()); // giờ máy; toISOString() là UTC -> trước 7h sáng (VN) lệch sang hôm qua

    // 1. Phân loại thẻ học mới theo từng ngày
    const newCardsByDay = new Map<number, PathPlacement[]>();
    for (let d = 1; d <= totalDays; d++) {
      newCardsByDay.set(d, []);
    }
    placements.forEach((p) => {
      const d = Math.max(1, Math.min(totalDays, p.dayIndex || 1));
      newCardsByDay.get(d)?.push(p);
    });

    // 2. Tính toán lịch ôn tập ngắt quãng theo mốc 1, 3, 7, 14 ngày
    const reviewsByDay = computeSpacedRepetitionReviews(placements, totalDays, chapters);

    // 3. Tổng hợp thông tin từng buổi học
    const summaries: DailyScheduleSummary[] = [];
    const seenChapters = new Set<string>();

    for (let d = 1; d <= totalDays; d++) {
      const dateStr = dateForDay(path.startDate, d, path.studyDays);
      const dateLabel = formatShortDate(dateStr);
      const isToday = dateStr === todayStr;
      const isPast = dateStr < todayStr;

      const dayNewCards = newCardsByDay.get(d) ?? [];
      const dayReviews = reviewsByDay.get(d) ?? [];

      // Nhóm bài học trong ngày
      const lessonItemsMap = new Map<string, PathPlacement[]>();
      dayNewCards.forEach((c) => {
        if (!lessonItemsMap.has(c.chapterId)) {
          lessonItemsMap.set(c.chapterId, []);
        }
        lessonItemsMap.get(c.chapterId)!.push(c);
      });

      const lessonItems: LessonItemOnDay[] = [];
      lessonItemsMap.forEach((cards, chapterId) => {
        const chapInfo = chapterMap.get(chapterId);
        const isContinuation = seenChapters.has(chapterId);
        seenChapters.add(chapterId);

        lessonItems.push({
          chapterId,
          chapterIndex: chapInfo?.position ?? 1,
          chapterTitle: chapInfo?.title ?? "Bài học",
          isContinuation,
          cards,
        });
      });

      lessonItems.sort((a, b) => a.chapterIndex - b.chapterIndex);

      // Thống kê số lượng thẻ theo mốc
      const milestoneCounts: Record<number, number> = {};
      dayReviews.forEach((r) => {
        milestoneCounts[r.cycleDays] = (milestoneCounts[r.cycleDays] || 0) + 1;
      });

      summaries.push({
        dayNum: d,
        dateStr,
        dateLabel,
        isToday,
        isPast,
        totalLoad: dayNewCards.length + dayReviews.length,
        newCardsCount: dayNewCards.length,
        reviewCount: dayReviews.length,
        lessonItems,
        reviewCards: dayReviews,
        reviewMilestoneCounts: milestoneCounts,
      });
    }

    return summaries;
  }, [placements, chapters, totalDays, path.startDate, path.studyDays]);

  // Điều hướng sang StudyPage để học flashcard bình thường
  const handleStartReviewStudy = (summary: DailyScheduleSummary, targetCards?: SpacedReviewCard[]) => {
    const cardsToStudy = targetCards ?? summary.reviewCards;
    if (cardsToStudy.length === 0) return;

    const sessionCards: SessionCard[] = cardsToStudy.map((c) => ({
      cardId: c.cardId,
      deckId: path.id,
      chapterTitle: c.sourceChapterTitle,
      term: c.term,
      reading: c.reading || null,
      readingSegments: null,
      meaning: c.meaning,
      hanViet: null,
      level: null,
      kind: "vocab",
      mode: "due",
    }));

    sessionStorage.setItem(
      `path_review_${path.id}_day_${summary.dayNum}`,
      JSON.stringify(sessionCards)
    );

    navigate(sessionUrl(path.id, "review", null, summary.dayNum));
  };

  if (loading) {
    return (
      <section className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-xs flex items-center justify-center py-12">
        <div className="flex items-center gap-2 text-slate-500 font-medium text-sm">
          <span className="material-symbols-outlined animate-spin text-[20px] text-blue-600">sync</span>
          <span>Đang tải kế hoạch học và ôn tập chi tiết...</span>
        </div>
      </section>
    );
  }

  if (error || dailySummaries.length === 0) {
    return null;
  }

  const defaultDay =
    dailySummaries.find((d) => d.isToday) ?? dailySummaries.find((d) => !d.isPast) ?? dailySummaries[dailySummaries.length - 1];
  const openDay = pickedDay === undefined ? defaultDay.dayNum : pickedDay;
  const panelId = (n: number) => `path-${path.id}-day-${n}`;

  return (
    <section className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest border border-surface-container-high shadow-xs flex flex-col gap-4 min-w-0">
      <h2 className="text-base font-bold text-on-surface flex items-center gap-2">
        <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary">calendar_month</span>
        Lịch học
        <span className="text-sm font-normal text-on-surface-variant">({dailySummaries.length} buổi)</span>
      </h2>

      {/* Lối tắt chọn buổi: mở đúng buổi đó trong danh sách bên dưới */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" aria-label="Chọn buổi học" role="group">
        {dailySummaries.map((d) => {
          const selected = d.dayNum === openDay;
          return (
            <button
              key={d.dayNum}
              type="button"
              aria-pressed={selected}
              aria-controls={panelId(d.dayNum)}
              onClick={() => setPickedDay(d.dayNum)}
              className={`shrink-0 min-w-[84px] flex flex-col items-center px-4 py-2 rounded-xl border text-sm tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                selected
                  ? "bg-primary border-primary text-on-primary"
                  : d.isToday
                    ? "border-primary text-primary bg-surface-container-lowest"
                    : d.isPast
                      ? "border-surface-container-high text-on-surface-variant/70 bg-surface-container-low"
                      : "border-surface-container-high text-on-surface bg-surface-container-lowest hover:border-outline"
              }`}
            >
              <span className="font-semibold">Buổi {d.dayNum}</span>
              <span className={`text-xs ${selected ? "opacity-80" : "text-on-surface-variant"}`}>{d.isToday ? "Hôm nay" : d.dateLabel}</span>
            </button>
          );
        })}
      </div>

      <ul className="flex flex-col gap-2">
        {dailySummaries.map((d) => {
          const open = d.dayNum === openDay;
          const isFuture = !d.isToday && !d.isPast;
          const titles = d.lessonItems.map((i) => i.chapterTitle).join(", ") || "Ôn tập";
          return (
            <li
              key={d.dayNum}
              className={`rounded-2xl border ${open ? "border-surface-container-high bg-surface-container-lowest shadow-xs" : "border-surface-container-high bg-surface-container-lowest"} ${d.isPast && !open ? "opacity-75" : ""}`}
            >
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId(d.dayNum)}
                onClick={() => setPickedDay(open ? null : d.dayNum)}
                className="w-full flex items-center gap-3 px-4 py-3 text-left rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span
                  className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center text-sm font-bold tabular-nums ${
                    open ? "bg-primary text-on-primary" : "bg-surface-container text-on-surface"
                  }`}
                >
                  {d.dayNum}
                </span>
                <span className={`shrink-0 tabular-nums ${open ? "text-base font-semibold text-on-surface" : "text-sm text-on-surface-variant"}`}>
                  {d.dateLabel}
                </span>
                <span className={`flex-1 min-w-0 truncate ${open ? "text-base font-semibold text-on-surface" : "text-sm text-on-surface"}`}>
                  {open ? `Buổi ${d.dayNum}` : `Buổi ${d.dayNum}: ${titles}`}
                </span>
                {d.isToday && (
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-primary text-on-primary text-xs font-semibold">Hôm nay</span>
                )}
                <span
                  className={`shrink-0 px-2.5 py-0.5 rounded-lg tabular-nums ${
                    open ? "bg-surface-container text-sm font-semibold text-on-surface" : "bg-surface-container-low text-xs text-on-surface-variant"
                  }`}
                >
                  {open ? `Tổng: ${d.totalLoad} thẻ` : `${d.totalLoad} thẻ`}
                </span>
                <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-on-surface-variant">
                  {open ? "expand_less" : "expand_more"}
                </span>
              </button>

              {open && (
                <div id={panelId(d.dayNum)} className="px-3 pb-3 flex flex-col gap-2">
                  {d.lessonItems.map((item) => (
                    <div
                      key={item.chapterId}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 px-3 py-2.5 rounded-xl border border-surface-container-high bg-surface-container-low"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary shrink-0">menu_book</span>
                      <span className="flex-1 min-w-0 truncate text-sm text-on-surface" title={item.chapterTitle}>
                        Bài {item.chapterIndex}: {item.chapterTitle}
                      </span>
                      <span className="shrink-0 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-xs font-semibold">
                        {item.isContinuation ? "Học tiếp" : "Học mới"} · {item.cards.length} thẻ
                      </span>
                      <span className="shrink-0 flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() =>
                            setViewingLessonModal({ title: `Bài ${item.chapterIndex}: ${item.chapterTitle} (Buổi ${d.dayNum})`, cards: item.cards })
                          }
                          aria-label={`Xem ${item.cards.length} từ của bài ${item.chapterIndex}`}
                          title="Xem danh sách từ"
                          className="w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">list_alt</span>
                        </button>
                        <Link
                          to={sessionUrl(path.id, "chapter", item.chapterId)}
                          title={isFuture ? "Học trước bài này (chưa tới buổi theo lịch)" : undefined}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-primary text-sm font-semibold hover:bg-surface-container transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">play_arrow</span>
                          {isFuture ? "Học trước" : "Học"}
                        </Link>
                      </span>
                    </div>
                  ))}

                  {d.reviewCount > 0 && (
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60">
                      <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-emerald-700 shrink-0">history_edu</span>
                      <span className="flex-1 min-w-0 truncate text-sm text-on-surface">Ôn tập củng cố</span>
                      <span className="shrink-0 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-xs font-semibold">
                        Ôn · {d.reviewCount} từ
                      </span>
                      <span className="shrink-0 flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => setViewingReviewDay(d)}
                          aria-label={`Xem ${d.reviewCount} từ ôn tập của buổi ${d.dayNum}`}
                          title="Xem từ ôn tập theo bài và mốc"
                          className="w-8 h-8 rounded-lg text-emerald-800 hover:bg-emerald-100 flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">list_alt</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartReviewStudy(d)}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-800 text-sm font-semibold hover:bg-emerald-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">play_arrow</span>
                          Ôn tập
                        </button>
                      </span>
                    </div>
                  )}

                  {d.lessonItems.length === 0 && d.reviewCount === 0 && (
                    <p className="px-3 py-2.5 text-sm text-on-surface-variant">Buổi này không có thẻ mới hay thẻ ôn theo lịch.</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Pop-up Xem chi tiết từ vựng ôn tập (ReviewCardsModal) */}
      {viewingReviewDay && (
        <ReviewCardsModal
          isOpen={true}
          onClose={() => setViewingReviewDay(null)}
          dayNum={viewingReviewDay.dayNum}
          dateLabel={viewingReviewDay.dateLabel}
          cards={viewingReviewDay.reviewCards}
          onStartStudy={() => {
            const current = viewingReviewDay;
            setViewingReviewDay(null);
            handleStartReviewStudy(current);
          }}
        />
      )}

      {/* Pop-up Xem danh sách từ vựng bài học */}
      {viewingLessonModal && (
        <Modal
          isOpen={true}
          onClose={() => setViewingLessonModal(null)}
          title={viewingLessonModal.title}
          subtitle={`Danh sách ${viewingLessonModal.cards.length} từ vựng được xếp trong buổi này`}
          icon="school"
          size="2xl"
          footer={
            <div className="flex items-center justify-between w-full">
              <span className="text-xs text-slate-500 font-medium">
                Tổng cộng <strong>{viewingLessonModal.cards.length}</strong> từ vựng
              </span>
              <Button type="button" size="sm" onClick={() => setViewingLessonModal(null)}>
                Đóng
              </Button>
            </div>
          }
        >
          <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
            {viewingLessonModal.cards.map((c, idx) => (
              <div key={c.id} className="py-2.5 px-3 flex items-start justify-between gap-3 hover:bg-slate-50 rounded-lg">
                <div className="flex items-start gap-2.5">
                  <span className="text-xs font-bold text-slate-400 mt-0.5 w-5 text-right shrink-0">
                    {idx + 1}
                  </span>
                  <div>
                    <div className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                      <span>{c.term}</span>
                      {c.reading && (
                        <span className="text-xs text-slate-500 font-medium">
                          ({c.reading})
                        </span>
                      )}
                    </div>
                    {c.meaning && (
                      <div className="text-xs text-slate-600 mt-0.5">{c.meaning}</div>
                    )}
                  </div>
                </div>
                {c.learned ? (
                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                    Đã học
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-blue-800 shrink-0">
                    Chưa học
                  </span>
                )}
              </div>
            ))}
          </div>
        </Modal>
      )}
    </section>
  );
};
