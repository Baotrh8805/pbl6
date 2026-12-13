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
  // Buổi đang xem; null = mặc định (hôm nay, không có thì buổi kế tiếp). Chỉ mở một buổi thay vì dàn cả lộ trình.
  const [pickedDay, setPickedDay] = useState<number | null>(null);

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
  const summary = dailySummaries.find((d) => d.dayNum === pickedDay) ?? defaultDay;
  const isFuture = !summary.isToday && !summary.isPast;
  const tabId = (n: number) => `path-${path.id}-day-${n}`;
  const pickByKey = (e: React.KeyboardEvent, dayNum: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = dailySummaries.find((d) => d.dayNum === dayNum + step);
    if (!step || !next) return;
    e.preventDefault();
    setPickedDay(next.dayNum);
    document.getElementById(tabId(next.dayNum))?.focus();
  };

  return (
    <section className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-4">
      {/* Header section */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px] text-primary">calendar_month</span>
          <span>Lịch theo buổi ({dailySummaries.length} buổi)</span>
        </h2>
      </div>

      {/* Thanh chọn buổi: ←/→ đổi buổi, chỉ buổi đang chọn nằm trong thứ tự Tab */}
      <div role="tablist" aria-label="Chọn buổi học" className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        {dailySummaries.map((d) => {
          const selected = d.dayNum === summary.dayNum;
          return (
            <button
              key={d.dayNum}
              id={tabId(d.dayNum)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${tabId(d.dayNum)}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setPickedDay(d.dayNum)}
              onKeyDown={(e) => pickByKey(e, d.dayNum)}
              className={`shrink-0 flex flex-col items-center px-3 py-1.5 rounded-xl border text-xs tabular-nums transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                selected
                  ? "bg-primary border-primary text-on-primary"
                  : d.isToday
                    ? "border-primary text-primary bg-surface-container-lowest"
                    : d.isPast
                      ? "border-slate-200 text-slate-400 bg-slate-50"
                      : "border-slate-200 text-slate-700 bg-white hover:border-slate-300"
              }`}
            >
              <span className="font-semibold">Buổi {d.dayNum}</span>
              <span className={selected ? "opacity-80" : ""}>{d.isToday ? "Hôm nay" : d.dateLabel}</span>
            </button>
          );
        })}
      </div>

      <div>
          <div
            id={`${tabId(summary.dayNum)}-panel`}
            role="tabpanel"
            aria-labelledby={tabId(summary.dayNum)}
            className={`p-4 sm:p-5 rounded-2xl border transition-all ${
              summary.isToday
                ? "border-primary/60 bg-surface-container-lowest shadow-sm"
                : summary.isPast
                  ? "border-slate-200 bg-slate-50/50 opacity-95"
                  : "border-slate-200 bg-white hover:border-slate-300"
            } space-y-3.5`}
          >
            {/* Header buổi học */}
            <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs ${
                    summary.isToday
                      ? "bg-primary text-on-primary shadow-xs"
                      : "bg-slate-800 text-white"
                  }`}
                >
                  {summary.dayNum}
                </span>

                <span className="px-2.5 py-0.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-slate-700">
                  {summary.dateLabel}
                </span>

                <span className="font-bold text-sm text-slate-900">
                  Buổi {summary.dayNum}
                </span>

                {summary.isToday && (
                  <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary font-semibold text-[11px]">Hôm nay</span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 font-bold text-xs">
                  Tổng: {summary.totalLoad} thẻ
                </span>
                <span className="text-[11px] text-slate-500 font-normal">
                  ({summary.newCardsCount} học mới/tiếp · {summary.reviewCount} ôn tập)
                </span>
              </div>
            </div>

            {/* KHU VỰC 1: BÀI HỌC TRONG BUỔI (HỌC MỚI / TIẾP) */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-blue-600">school</span>
                <span>Bài học trong buổi ({summary.newCardsCount} từ):</span>
              </div>

              {summary.lessonItems.length > 0 ? (
                summary.lessonItems.map((item) => (
                  <div
                    key={item.chapterId}
                    className="p-3 rounded-xl border border-blue-200/90 bg-blue-50/30 hover:bg-blue-50/70 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-900 font-extrabold text-[11px] shrink-0">
                        Bài {item.chapterIndex}
                      </span>
                      <span className="font-bold text-sm text-slate-900 truncate" title={item.chapterTitle}>
                        {item.chapterTitle}
                      </span>
                      {item.isContinuation ? (
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[11px] shrink-0 inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                          <span>Học tiếp · {item.cards.length} thẻ</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[11px] shrink-0 inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-[13px]">fiber_new</span>
                          <span>Học mới · {item.cards.length} thẻ</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setViewingLessonModal({
                            title: `Bài ${item.chapterIndex}: ${item.chapterTitle} (Buổi ${summary.dayNum})`,
                            cards: item.cards,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                        title="Xem danh sách từ vựng của bài này"
                      >
                        <span className="material-symbols-outlined text-[15px]">list_alt</span>
                        <span>Xem từ ({item.cards.length})</span>
                      </button>

                      <Link
                        to={sessionUrl(path.id, "chapter", item.chapterId)}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition-all cursor-pointer inline-flex items-center gap-1 shadow-xs active:scale-95"
                        title={isFuture ? "Học trước bài này (chưa tới buổi theo lịch)" : "Mở phiên học flashcard bài này"}
                      >
                        <span className="material-symbols-outlined text-[16px]">play_arrow</span>
                        <span>{isFuture ? "Học trước" : "Học bài"}</span>
                      </Link>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 text-emerald-800 text-xs flex items-center justify-between">
                  <span className="font-medium flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-emerald-600">check_circle</span>
                    <span>Không có từ mới trong buổi này (Tập trung toàn bộ cho việc ôn luyện củng cố)</span>
                  </span>
                  <span className="font-bold text-emerald-700">0 thẻ mới</span>
                </div>
              )}
            </div>

            {/* KHU VỰC 2: ÔN TẬP XEN KẼ THEO CHU KỲ */}
            {summary.reviewCount > 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
                {/* Hàng 1: Tiêu đề Ôn tập, nút Ôn tập ngay & Nút Xem chi tiết */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[20px] text-emerald-700">history_edu</span>
                    <span className="font-bold text-xs text-emerald-950">
                      Ôn tập củng cố: {summary.reviewCount} từ
                    </span>
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setViewingReviewDay(summary)}
                      className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-100/80 text-emerald-900 font-bold text-xs transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                      title="Mở bảng danh sách từ vựng ôn tập chi tiết"
                    >
                      <span className="material-symbols-outlined text-[15px]">visibility</span>
                      <span>Xem chi tiết {summary.reviewCount} từ ôn tập</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleStartReviewStudy(summary)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-xs active:scale-95"
                      title="Bắt đầu học flashcard ôn tập các từ của buổi này"
                    >
                      <span className="material-symbols-outlined text-[16px]">play_arrow</span>
                      <span>Ôn tập ngay</span>
                    </button>
                  </div>
                </div>

                {/* Hàng 2: Hàng bài để ôn */}
                <div className="space-y-1.5 pt-0.5">
                  <span className="text-[11px] font-semibold text-emerald-900 block">
                    Bài cần ôn:
                  </span>
                  <div className="grid grid-cols-1 min-[500px]:grid-cols-2 gap-2">
                    {Array.from(new Set(summary.reviewCards.map((r) => r.sourceChapterTitle))).map((chapTitle) => {
                      const chapCards = summary.reviewCards.filter((r) => r.sourceChapterTitle === chapTitle);
                      return (
                        <div
                          key={chapTitle}
                          className="inline-flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white border border-emerald-200 text-emerald-950 font-bold text-xs shadow-2xs min-w-0 w-full"
                        >
                          <span className="truncate">Ôn {chapTitle}</span>
                          <button
                            type="button"
                            onClick={() => handleStartReviewStudy(summary, chapCards)}
                            className="shrink-0 bg-emerald-100 hover:bg-white text-emerald-900 px-2 py-0.5 rounded text-[11px] font-extrabold border border-emerald-300/60 transition-colors cursor-pointer inline-flex items-center gap-1"
                            title={`Ôn flashcard ${chapCards.length} từ của ${chapTitle}`}
                          >
                            <span>{chapCards.length} từ</span>
                            <span className="material-symbols-outlined text-[13px]">play_arrow</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Hàng 3: Chu kỳ ôn tập */}
                <div className="flex items-center gap-2 pt-1 border-t border-emerald-200/70 flex-wrap">
                  <span className="text-[11px] font-semibold text-emerald-900 shrink-0">
                    Chu kỳ ôn tập:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {Object.entries(summary.reviewMilestoneCounts).map(([milestone, count]) => (
                      <span
                        key={milestone}
                        className="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-900 text-[11px] font-bold border border-emerald-300/60 inline-flex items-center gap-1"
                      >
                        Mốc {milestone} ngày: <strong>{count} từ</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-xs italic flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[15px] text-slate-400">info</span>
                <span>Buổi này chưa có từ vựng đến hạn ôn tập theo chu kỳ ngắt quãng.</span>
              </div>
            )}
          </div>
      </div>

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
