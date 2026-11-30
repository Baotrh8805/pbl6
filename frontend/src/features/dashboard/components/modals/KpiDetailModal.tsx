import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import type { Deck, QuizResult } from "@/types/api.types";
import type { ReviewActivity, ActivityDay, DeckReviewActivity } from "@/types/learner.types";
import type { UserMetrics } from "../../types/dashboard.types";
import type { Review } from "@/lib/srs";
import { activityWords } from "@/lib/learningStats";
import { fetchReviewedCards, type ReviewedCardHistory } from "@/services/activityService";
import { StudySessionDetailModal } from "./StudySessionDetailModal";
import { formatDuration } from "@/features/study/studyUtils";

export type KpiTab = "reviews" | "quiz" | "streak";

interface KpiDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: KpiTab;
  metrics: UserMetrics;
  activity: ReviewActivity | null;
  quizResults: QuizResult[];
  decks: Deck[];
  reviews: Record<string, Review>;
  currentLevel: string;
}

// -------------------------------------------------------------------------
// Helper định dạng ngày giờ chuẩn không bị lệch múi giờ
// -------------------------------------------------------------------------
const pad = (n: number) => String(n).padStart(2, "0");

const toIsoDate = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const getDayFromIso = (isoStr: string | null | undefined): string => {
  if (!isoStr) return "";
  try {
    const d = new Date(isoStr);
    return isNaN(d.getTime()) ? isoStr.slice(0, 10) : toIsoDate(d);
  } catch {
    return isoStr.slice(0, 10);
  }
};

const formatDateVi = (dateStr: string): string => {
  try {
    const parts = dateStr.split("-");
    if (parts.length === 3) {
      const [y, m, d] = parts;
      return `${d}/${m}/${y}`;
    }
    return dateStr;
  } catch {
    return dateStr;
  }
};

const formatFullDateVi = (dateStr: string): string => {
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dateObj = new Date(y, m - 1, d);
    const daysOfWeek = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
    return `${daysOfWeek[dateObj.getDay()]}, ngày ${pad(d)}/${pad(m)}/${y}`;
  } catch {
    return dateStr;
  }
};

interface CalendarCell {
  date: Date;
  dateStr: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
}

const generateMonthGrid = (year: number, month: number): CalendarCell[] => {
  const todayStr = toIsoDate(new Date());
  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);

  // Thứ 2 = 0, Thứ 3 = 1, ..., CN = 6
  const startDayOfWeek = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = lastDayOfMonth.getDate();

  const cells: CalendarCell[] = [];

  // Ngày tháng trước bù vào tuần đầu
  const prevMonthLastDay = new Date(year, month, 0).getDate();
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const dayNum = prevMonthLastDay - i;
    const d = new Date(year, month - 1, dayNum);
    const dateStr = toIsoDate(d);
    cells.push({
      date: d,
      dateStr,
      dayNumber: dayNum,
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
    });
  }

  // Ngày tháng hiện tại
  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const d = new Date(year, month, dayNum);
    const dateStr = toIsoDate(d);
    cells.push({
      date: d,
      dateStr,
      dayNumber: dayNum,
      isCurrentMonth: true,
      isToday: dateStr === todayStr,
    });
  }

  // Ngày tháng sau bù vào tuần cuối
  const remaining = (7 - (cells.length % 7)) % 7;
  for (let dayNum = 1; dayNum <= remaining; dayNum++) {
    const d = new Date(year, month + 1, dayNum);
    const dateStr = toIsoDate(d);
    cells.push({
      date: d,
      dateStr,
      dayNumber: dayNum,
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
    });
  }

  return cells;
};

// -------------------------------------------------------------------------
// Component Modal Chính
// -------------------------------------------------------------------------
export const KpiDetailModal: React.FC<KpiDetailModalProps> = ({
  isOpen,
  onClose,
  initialTab = "reviews",
  metrics,
  activity,
  quizResults,
  decks,
  reviews,
  currentLevel,
}) => {
  const [tabState, setTabState] = useState<{ open: boolean; initial: KpiTab; tab: KpiTab }>({
    open: isOpen,
    initial: initialTab,
    tab: initialTab,
  });
  const activeTab =
    tabState.open === isOpen && tabState.initial === initialTab ? tabState.tab : initialTab;
  const setActiveTab = (next: KpiTab) => setTabState({ open: isOpen, initial: initialTab, tab: next });
  const navigate = useNavigate();

  const weekTotal = metrics.reviewsLast7Days.reduce((a, b) => a + b, 0);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Trung Tâm Phân Tích &amp; Tiến Độ Học Tập"
      subtitle={`Trình độ JLPT ${currentLevel} • Dữ liệu cập nhật theo thời gian thực`}
      icon="analytics"
      size="5xl"
      footer={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-slate-500">
            Dữ liệu ghi nhận từ hệ thống lặp lại ngắt quãng (SRS) &amp; phòng thi
          </span>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Đóng
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Tab Switcher */}
        <div className="flex items-center gap-2 p-1.5 bg-slate-100 rounded-2xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => setActiveTab("reviews")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-semibold text-xs md:text-sm transition-all cursor-pointer ${
              activeTab === "reviews"
                ? "bg-white text-emerald-700 shadow-sm border border-emerald-200/60"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
            }`}
          >
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[18px] text-emerald-600"
            >
              event_repeat
            </span>
            <span>Ôn Tập &amp; Lịch</span>
            <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold">
              {weekTotal} từ / 7 ngày
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("quiz")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-semibold text-xs md:text-sm transition-all cursor-pointer ${
              activeTab === "quiz"
                ? "bg-white text-indigo-700 shadow-sm border border-indigo-200/60"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
            }`}
          >
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[18px] text-indigo-600"
            >
              verified
            </span>
            <span>Độ Chính Xác Quiz</span>
            <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-xs font-bold">
              {metrics.quizAccuracy !== null ? `${metrics.quizAccuracy.toFixed(1)}%` : "0%"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("streak")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-semibold text-xs md:text-sm transition-all cursor-pointer ${
              activeTab === "streak"
                ? "bg-white text-amber-700 shadow-sm border border-amber-200/60"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
            }`}
          >
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[18px] text-amber-500"
              style={{ fontVariationSettings: "'FILL' 1" }}
            >
              local_fire_department
            </span>
            <span>Chuỗi Học (Streak)</span>
            <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">
              {metrics.currentStreak} ngày
            </span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="max-h-[75vh] overflow-y-auto pr-1">
          {activeTab === "reviews" && (
            <ReviewsTabContent
              metrics={metrics}
              activity={activity}
              decks={decks}
              reviews={reviews}
              onNavigate={(path) => {
                onClose();
                navigate(path);
              }}
            />
          )}

          {activeTab === "quiz" && (
            <QuizTabContent
              metrics={metrics}
              quizResults={quizResults}
              decks={decks}
              onNavigate={(path) => {
                onClose();
                navigate(path);
              }}
            />
          )}

          {activeTab === "streak" && (
            <StreakTabContent
              metrics={metrics}
              activity={activity}
              quizResults={quizResults}
              decks={decks}
              onNavigate={(path) => {
                onClose();
                navigate(path);
              }}
            />
          )}
        </div>
      </div>
    </Modal>
  );
};

// =========================================================================
// TAB 1: LƯỢT ÔN TẬP & LỊCH THÁNG TO RÕ RÀNG (CHUYỂN THÁNG ĐƯỢC)
// =========================================================================
interface ReviewsTabProps {
  metrics: UserMetrics;
  activity: ReviewActivity | null;
  decks: Deck[];
  reviews: Record<string, Review>;
  onNavigate: (path: string) => void;
}

const ReviewsTabContent: React.FC<ReviewsTabProps> = ({
  metrics,
  activity,
  decks,
  reviews,
  onNavigate,
}) => {
  const today = new Date();
  const todayStr = toIsoDate(today);

  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth()); // 0-11
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedDeckDetail, setSelectedDeckDetail] = useState<DeckReviewActivity | null>(null);

  const weekTotal = metrics.reviewsLast7Days.reduce((a, b) => a + b, 0);
  const dailyTarget = metrics.dailyGoalWords || 20;

  // Bản đồ nhật ký ôn tập theo ngày
  const activityMap = useMemo(() => {
    const map = new Map<string, ActivityDay>();
    activity?.days?.forEach((d) => map.set(d.day, d));
    return map;
  }, [activity]);

  // Điều hướng tháng
  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentYear((y) => y - 1);
      setCurrentMonth(11);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentYear((y) => y + 1);
      setCurrentMonth(0);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleToday = () => {
    const now = new Date();
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedDate(todayStr);
  };

  const gridCells = useMemo(
    () => generateMonthGrid(currentYear, currentMonth),
    [currentYear, currentMonth]
  );

  // Thống kê tháng đang hiển thị
  const monthStats = useMemo(() => {
    let totalReviews = 0;
    let activeDays = 0;
    gridCells.forEach((c) => {
      if (c.isCurrentMonth) {
        const act = activityMap.get(c.dateStr);
        if (act && activityWords(act) > 0) {
          totalReviews += activityWords(act);
          activeDays++;
        }
      }
    });
    return { totalReviews, activeDays };
  }, [gridCells, activityMap]);

  // Thông tin ngày được chọn
  const selectedDayActivity = activityMap.get(selectedDate);
  const selectedDayReviews = activityWords(selectedDayActivity);
  const selectedDayDecks = selectedDayActivity?.reviewedDecks ?? [];

  // Danh sách các bộ thẻ có thẻ đang chờ ôn
  const dueDecks = useMemo(() => {
    const list: { deck: Deck; dueCount: number }[] = [];
    decks.forEach((deck) => {
      let due = 0;
      deck.cards?.forEach((c) => {
        const rev = reviews[c.id];
        if (!rev || Date.parse(rev.dueAt) <= Date.now()) {
          due++;
        }
      });
      if (due > 0) list.push({ deck, dueCount: due });
    });
    return list.slice(0, 5);
  }, [decks, reviews]);

  // Màu sắc theo số từ đã ôn
  const getReviewCellClass = (count: number) => {
    if (count === 0) return "bg-white hover:bg-slate-100 text-slate-700 border-slate-200/80";
    if (count <= 5) return "bg-emerald-50 hover:bg-emerald-100/90 text-emerald-900 border-emerald-300";
    if (count <= 15) return "bg-emerald-100 hover:bg-emerald-200 text-emerald-950 border-emerald-400 font-semibold";
    if (count <= 30) return "bg-emerald-300 hover:bg-emerald-400 text-emerald-950 border-emerald-500 font-bold";
    return "bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600 font-extrabold";
  };

  return (
    <div className="flex flex-col gap-6">
      {/* 4 Chỉ số tóm tắt */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider">
            7 Ngày Qua
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">{weekTotal}</span>
            <span className="text-xs text-slate-500 font-medium">từ đã ôn</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">
            TB {(weekTotal / 7).toFixed(1)} từ/ngày
          </span>
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs text-emerald-800 font-semibold uppercase tracking-wider">
            Mục Tiêu Hôm Nay
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-emerald-700">
              {metrics.reviewedToday}
            </span>
            <span className="text-xs text-emerald-800 font-medium">/ {dailyTarget} thẻ</span>
          </div>
          <span className="text-[11px] text-emerald-700 mt-1">
            {metrics.reviewedToday >= dailyTarget ? "🎉 Đã hoàn thành chỉ tiêu" : `Còn ${dailyTarget - metrics.reviewedToday} thẻ`}
          </span>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider">
            Thẻ Đang Chờ Ôn
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-amber-600">
              {metrics.dueToday ?? 0}
            </span>
            <span className="text-xs text-slate-500 font-medium">thẻ đến hạn</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">Cần ôn để tránh quên</span>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider">
            Đã Thuộc Vững Vàng
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-blue-600">
              {metrics.consolidatedWords}
            </span>
            <span className="text-xs text-slate-500 font-medium">thẻ</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">Khoảng ôn ≥ 21 ngày</span>
        </div>
      </div>

      {/* LỊCH THÁNG TO RÕ RÀNG */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        {/* Header điều hướng tháng */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="font-extrabold text-slate-900 text-base md:text-lg flex items-center gap-2">
              <span className="material-symbols-outlined text-emerald-600 text-[24px]">
                calendar_month
              </span>
              Lịch Ôn Tập Theo Tháng
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ô càng đậm màu thể hiện ôn càng nhiều từ • Bấm vào từng ngày để xem chi tiết
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center justify-center cursor-pointer"
              title="Tháng trước"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_left</span>
            </button>

            <span className="px-3.5 py-1.5 rounded-xl bg-slate-100 font-bold text-slate-800 text-sm whitespace-nowrap min-w-[150px] text-center border border-slate-200/80">
              Tháng {currentMonth + 1} / {currentYear}
            </span>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center justify-center cursor-pointer"
              title="Tháng sau"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_right</span>
            </button>

            <button
              type="button"
              onClick={handleToday}
              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs transition-colors cursor-pointer"
            >
              Hôm nay
            </button>
          </div>
        </div>

        {/* Chú thích thang màu */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">Tháng {currentMonth + 1}:</span>
            <span>{monthStats.activeDays} ngày học tập</span>
            <span>•</span>
            <span className="font-bold text-emerald-700">{monthStats.totalReviews} từ đã ôn tổng cộng</span>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-medium">
            <span>Ít</span>
            <span className="w-4 h-4 rounded-md bg-white border border-slate-200 inline-block text-center text-[10px]" title="0 từ" />
            <span className="w-4 h-4 rounded-md bg-emerald-50 border border-emerald-300 inline-block" title="1-5 từ" />
            <span className="w-4 h-4 rounded-md bg-emerald-100 border border-emerald-400 inline-block" title="6-15 từ" />
            <span className="w-4 h-4 rounded-md bg-emerald-300 border border-emerald-500 inline-block" title="16-30 từ" />
            <span className="w-4 h-4 rounded-md bg-emerald-500 border border-emerald-600 inline-block" title=">30 từ" />
            <span>Nhiều</span>
          </div>
        </div>

        {/* Header 7 Ngày trong tuần */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2 text-center text-xs font-bold text-slate-600">
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 2</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 3</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 4</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 5</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 6</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 7</div>
          <div className="py-1.5 bg-rose-50 text-rose-700 rounded-lg">Chủ Nhật</div>
        </div>

        {/* Lưới Lịch 7 Cột TO & RÕ RÀNG */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {gridCells.map((c) => {
            const act = activityMap.get(c.dateStr);
            const reviewCount = activityWords(act);
            const isSelected = selectedDate === c.dateStr;

            return (
              <button
                key={c.dateStr}
                type="button"
                onClick={() => setSelectedDate(c.dateStr)}
                className={`min-h-[72px] sm:min-h-[84px] p-2 rounded-xl border flex flex-col justify-between text-left transition-all cursor-pointer relative ${
                  c.isCurrentMonth ? getReviewCellClass(reviewCount) : "bg-slate-50/40 text-slate-300 border-slate-100"
                } ${
                  c.isToday ? "ring-2 ring-emerald-600 ring-offset-2 z-10 font-bold" : ""
                } ${
                  isSelected
                    ? "!border-blue-600 !bg-blue-100 ring-4 ring-blue-500/80 ring-offset-2 shadow-xl scale-[1.04] z-30 font-black"
                    : ""
                }`}
              >
                {/* Dòng trên: Số ngày & icon nếu có */}
                <div className="flex items-center justify-between w-full">
                  <span
                    className={`text-sm sm:text-base font-extrabold ${
                      isSelected
                        ? "text-blue-900"
                        : c.isCurrentMonth
                        ? (reviewCount > 30 ? "text-white" : "text-slate-900")
                        : "text-slate-400"
                    }`}
                  >
                    {c.dayNumber}
                  </span>

                  {isSelected ? (
                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-blue-600 text-white uppercase tracking-wider shadow-xs animate-in fade-in">
                      Đang chọn
                    </span>
                  ) : c.isToday ? (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-600 text-white font-bold">
                      Hôm nay
                    </span>
                  ) : null}
                </div>

                {/* Dòng dưới: Huy hiệu số từ đã ôn */}
                <div className="mt-1 flex flex-col gap-0.5">
                  {reviewCount > 0 ? (
                    <span
                      className={`text-[11px] sm:text-xs font-bold px-1.5 py-0.5 rounded-md inline-block w-fit ${
                        isSelected
                          ? "bg-blue-200 text-blue-900"
                          : reviewCount > 30
                          ? "bg-white/20 text-white"
                          : reviewCount > 15
                          ? "bg-emerald-600 text-white"
                          : "bg-emerald-700/10 text-emerald-900"
                      }`}
                    >
                      {reviewCount} từ
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-300 opacity-60">--</span>
                  )}


                </div>
              </button>
            );
          })}
        </div>

        {/* Hộp Chi Tiết Ngày Được Chọn */}
        <div className="mt-5 p-4 rounded-2xl bg-slate-50 border border-slate-200/90 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 border border-emerald-300 flex items-center justify-center shrink-0 text-emerald-800">
              <span className="material-symbols-outlined text-[26px]">event_available</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 font-semibold block uppercase tracking-wider">
                Chi tiết ngày được chọn
              </span>
              <h4 className="font-extrabold text-slate-900 text-base">
                {formatFullDateVi(selectedDate)}
              </h4>
            </div>
          </div>

        </div>
        {selectedDayDecks.length > 0 ? (
          <div className="mt-3 space-y-2" aria-live="polite">
            <h5 className="text-sm font-bold text-slate-800">Bộ thẻ đã học và ôn trong ngày</h5>
            {selectedDayDecks.map((deck) => (
              <button
                key={deck.deckId}
                type="button"
                onClick={() => setSelectedDeckDetail(deck)}
                className="w-full text-left flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-emerald-50/50 hover:bg-emerald-100/60 px-4 py-3 transition-colors cursor-pointer group"
              >
                <span className="min-w-0 break-words font-semibold text-sm text-slate-900 group-hover:text-emerald-900">
                  {deck.deckTitle}
                </span>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  {deck.durationMs && deck.durationMs > 0 ? (
                    <span className="rounded-full bg-white px-2.5 py-1 text-slate-600 border border-slate-200/80 font-medium">
                      {formatDuration(deck.durationMs)}
                    </span>
                  ) : null}
                  {deck.newWords !== undefined ? (
                    <>
                      <span className="rounded-full bg-blue-100 px-3 py-1 text-blue-800">
                        Đã học mới {deck.newWords} từ
                      </span>
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">
                        Đã ôn lại {Math.max(0, deck.words - deck.newWords)} từ
                      </span>
                    </>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">
                      Đã học/ôn {deck.words} từ
                    </span>
                  )}
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-emerald-600 group-hover:translate-x-0.5 transition-transform">
                    arrow_forward
                  </span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500">
            {selectedDayReviews > 0 ? "Chưa có dữ liệu chi tiết bộ thẻ cho ngày này." : "Chưa học hoặc ôn bộ thẻ nào trong ngày này."}
          </p>
        )}

      </div>

      {/* Danh sách các bộ thẻ cần ôn tập */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h4 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
            <span className="material-symbols-outlined text-amber-500 text-[18px]">
              schedule
            </span>
            Bộ Thẻ Đang Đợi Bạn Ôn
          </h4>
          <span className="text-xs text-slate-500">
            Thẻ đến hạn theo giải thuật ngắt quãng SRS
          </span>
        </div>

        {dueDecks.length > 0 ? (
          <div className="flex flex-col divide-y divide-slate-100">
            {dueDecks.map(({ deck, dueCount }) => (
              <div key={deck.id} className="py-2.5 flex items-center justify-between text-xs gap-3">
                <span className="font-semibold text-slate-800 truncate" title={deck.title}>
                  {deck.title}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[11px]">
                    {dueCount} thẻ đến hạn
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="py-1 px-2.5 text-xs"
                    onClick={() => onNavigate(`/decks/${deck.id}`)}
                  >
                    Ôn bộ này
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-slate-400">
            Tuyệt vời! Hiện tại bạn không có thẻ nào bị tồn đọng.
          </div>
        )}
      </div>
      {selectedDeckDetail && (
        <StudySessionDetailModal
          isOpen={Boolean(selectedDeckDetail)}
          onClose={() => setSelectedDeckDetail(null)}
          deck={selectedDeckDetail}
          dateStr={selectedDate}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
};

// =========================================================================
// TAB 2: ĐỘ CHÍNH XÁC QUIZ & LỊCH QUIZ & TOP 4 BÀI CAO NHẤT
// =========================================================================
interface QuizTabProps {
  metrics: UserMetrics;
  quizResults: QuizResult[];
  decks: Deck[];
  onNavigate: (path: string) => void;
}

const QuizTabContent: React.FC<QuizTabProps> = ({
  metrics,
  quizResults,
  decks,
  onNavigate,
}) => {
  const today = new Date();
  const todayStr = toIsoDate(today);

  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const deckTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    decks.forEach((d) => map.set(d.id, d.title));
    return map;
  }, [decks]);

  // Nhóm các bài quiz theo ngày (YYYY-MM-DD)
  const quizMap = useMemo(() => {
    const map = new Map<string, QuizResult[]>();
    quizResults.forEach((q) => {
      const day = getDayFromIso(q.createdAt);
      if (day) {
        const list = map.get(day) ?? [];
        list.push(q);
        map.set(day, list);
      }
    });
    return map;
  }, [quizResults]);

  // Điều hướng tháng
  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentYear((y) => y - 1);
      setCurrentMonth(11);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentYear((y) => y + 1);
      setCurrentMonth(0);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleToday = () => {
    const now = new Date();
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedDate(todayStr);
  };

  const gridCells = useMemo(
    () => generateMonthGrid(currentYear, currentMonth),
    [currentYear, currentMonth]
  );

  // 1. TOP 4 BÀI THI CAO NHẤT GẦN ĐÂY (TRONG 30 NGÀY QUA)
  const top4RecentQuizzes = useMemo(() => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysAgoTime = thirtyDaysAgo.getTime();

    const recent = quizResults.filter((q) => {
      const t = Date.parse(q.createdAt);
      return !isNaN(t) && t >= thirtyDaysAgoTime;
    });

    return recent
      .sort((a, b) => {
        const pctA = a.total > 0 ? a.score / a.total : 0;
        const pctB = b.total > 0 ? b.score / b.total : 0;
        if (pctB !== pctA) return pctB - pctA;
        return b.score - a.score;
      })
      .slice(0, 4);
  }, [quizResults]);

  // 2. CÁC BÀI THI CỦA NGÀY ĐANG CHỌN (TRÊN LỊCH)
  const dayQuizzes = useMemo(() => {
    return quizMap.get(selectedDate) ?? [];
  }, [quizMap, selectedDate]);

  // 4 bài cao nhất của ngày đang chọn
  const top4DayQuizzes = useMemo(() => {
    return [...dayQuizzes]
      .sort((a, b) => {
        const pctA = a.total > 0 ? a.score / a.total : 0;
        const pctB = b.total > 0 ? b.score / b.total : 0;
        if (pctB !== pctA) return pctB - pctA;
        return b.score - a.score;
      })
      .slice(0, 4);
  }, [dayQuizzes]);

  // Tính tỷ lệ đỗ
  const passStats = useMemo(() => {
    if (quizResults.length === 0) return { passed: 0, total: 0, rate: 0 };
    let passed = 0;
    quizResults.forEach((r) => {
      const pct = r.total > 0 ? (r.score / r.total) * 100 : 0;
      if (pct >= 80) passed++;
    });
    return {
      passed,
      total: quizResults.length,
      rate: Math.round((passed / quizResults.length) * 100),
    };
  }, [quizResults]);

  return (
    <div className="flex flex-col gap-6">
      {/* 4 Chỉ số Quiz */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs text-indigo-900 font-semibold uppercase tracking-wider">
            Độ Chính Xác TB
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-black text-indigo-700">
              {metrics.quizAccuracy !== null ? metrics.quizAccuracy.toFixed(1) : "--"}
            </span>
            <span className="text-sm font-bold text-indigo-600">%</span>
          </div>
          <span className="text-[11px] text-indigo-800 mt-1">Chuẩn JLPT: ≥ 80%</span>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider">
            Tổng Số Bài Thi
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">
              {metrics.quizCount}
            </span>
            <span className="text-xs text-slate-500 font-medium">bài</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">Đã nộp bài chấm điểm</span>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider">
            Bài Gần Nhất
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-black text-slate-900">
              {metrics.lastQuizPct !== null ? `${metrics.lastQuizPct}%` : "--"}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">Kết quả lượt làm mới nhất</span>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider">
            Tỷ Lệ Đạt (≥ 80%)
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-black text-emerald-600">
              {passStats.rate}%
            </span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">
            {passStats.passed}/{passStats.total} bài đạt chuẩn
          </span>
        </div>
      </div>

      {/* LỊCH THÁNG QUIZ TO RÕ RÀNG */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        {/* Header điều hướng tháng */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="font-extrabold text-slate-900 text-base md:text-lg flex items-center gap-2">
              <span className="material-symbols-outlined text-indigo-600 text-[24px]">
                event_note
              </span>
              Lịch Làm Bài Quiz &amp; Kiểm Tra
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Bấm vào ngày bất kỳ để xem 4 bài thi cao nhất và lịch sử thi của ngày hôm đó
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center justify-center cursor-pointer"
              title="Tháng trước"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_left</span>
            </button>

            <span className="px-3.5 py-1.5 rounded-xl bg-slate-100 font-bold text-slate-800 text-sm whitespace-nowrap min-w-[150px] text-center border border-slate-200/80">
              Tháng {currentMonth + 1} / {currentYear}
            </span>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center justify-center cursor-pointer"
              title="Tháng sau"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_right</span>
            </button>

            <button
              type="button"
              onClick={handleToday}
              className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold text-xs transition-colors cursor-pointer"
            >
              Hôm nay
            </button>
          </div>
        </div>

        {/* Header 7 Ngày trong tuần */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2 text-center text-xs font-bold text-slate-600">
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 2</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 3</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 4</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 5</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 6</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 7</div>
          <div className="py-1.5 bg-rose-50 text-rose-700 rounded-lg">Chủ Nhật</div>
        </div>

        {/* Lưới Lịch 7 Cột TO RÕ RÀNG */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {gridCells.map((c) => {
            const list = quizMap.get(c.dateStr) ?? [];
            const count = list.length;
            const avgPct =
              count > 0
                ? Math.round(
                    list.reduce((acc, q) => acc + (q.total > 0 ? (q.score / q.total) * 100 : 0), 0) / count
                  )
                : 0;
            const isSelected = selectedDate === c.dateStr;

            return (
              <button
                key={c.dateStr}
                type="button"
                onClick={() => setSelectedDate(c.dateStr)}
                className={`min-h-[72px] sm:min-h-[84px] p-2 rounded-xl border flex flex-col justify-between text-left transition-all cursor-pointer relative ${
                  c.isCurrentMonth
                    ? count > 0
                      ? avgPct >= 80
                        ? "bg-emerald-50 hover:bg-emerald-100/90 text-emerald-950 border-emerald-300"
                        : avgPct >= 50
                        ? "bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300"
                        : "bg-rose-50 hover:bg-rose-100 text-rose-950 border-rose-300"
                      : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200/80"
                    : "bg-slate-50/40 text-slate-300 border-slate-100"
                } ${
                  c.isToday ? "ring-2 ring-indigo-600 ring-offset-2 z-10 font-bold" : ""
                } ${
                  isSelected
                    ? "!border-blue-600 !bg-blue-100 ring-4 ring-blue-500/80 ring-offset-2 shadow-xl scale-[1.04] z-30 font-black"
                    : ""
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    className={`text-sm sm:text-base font-extrabold ${
                      isSelected ? "text-blue-900" : c.isCurrentMonth ? "text-slate-900" : "text-slate-400"
                    }`}
                  >
                    {c.dayNumber}
                  </span>

                  {isSelected ? (
                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-blue-600 text-white uppercase tracking-wider shadow-xs animate-in fade-in">
                      Đang chọn
                    </span>
                  ) : c.isToday ? (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-indigo-600 text-white font-bold">
                      Hôm nay
                    </span>
                  ) : null}
                </div>

                <div className="mt-1">
                  {count > 0 ? (
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[11px] font-bold text-indigo-900">
                        {count} bài thi
                      </span>
                      <span
                        className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded w-fit ${
                          avgPct >= 80
                            ? "bg-emerald-200 text-emerald-900"
                            : avgPct >= 50
                            ? "bg-amber-200 text-amber-900"
                            : "bg-rose-200 text-rose-900"
                        }`}
                      >
                        {avgPct}% TB
                      </span>
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-300 opacity-60">--</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* CHI TIẾT NGÀY ĐƯỢC CHỌN TRÊN LỊCH: 4 BÀI CAO NHẤT & LỊCH SỬ THI */}
        <div className="mt-5 p-4 rounded-2xl bg-indigo-50/50 border border-indigo-200/90 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 pb-3">
            <div>
              <span className="text-xs text-indigo-800 font-semibold block uppercase tracking-wider">
                Kết quả bài thi theo ngày đã chọn
              </span>
              <h4 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                <span className="material-symbols-outlined text-indigo-600 text-[20px]">
                  event_available
                </span>
                {formatFullDateVi(selectedDate)}
              </h4>
            </div>

            <span className="px-3 py-1 rounded-full bg-indigo-100 text-indigo-900 font-bold text-xs">
              {dayQuizzes.length > 0
                ? `${dayQuizzes.length} bài thi hoàn thành`
                : "Không có bài thi nào"}
            </span>
          </div>

          {/* BIỂU ĐỒ & 4 BÀI THI CAO NHẤT TRONG NGÀY NÀY */}
          {top4DayQuizzes.length > 0 && (
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-indigo-100 shadow-xs flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <h5 className="font-bold text-slate-900 text-xs sm:text-sm flex items-center gap-1.5 uppercase tracking-wider">
                  <span className="material-symbols-outlined text-indigo-600 text-[20px]">
                    bar_chart
                  </span>
                  Biểu Đồ Điểm Số ({top4DayQuizzes.length} Bài Thi Cao Nhất Trong Ngày Này)
                </h5>

                <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                    ≥ 80% (Đạt)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                    50-79%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
                    &lt; 50%
                  </span>
                </div>
              </div>

              {/* Khung Biểu Đồ Cột Trực Quan Của Ngày Này */}
              <div className="h-36 flex items-end gap-3 pt-3 pb-2 px-3 border-b border-indigo-100 bg-slate-50/50 rounded-xl">
                {top4DayQuizzes.map((q, idx) => {
                  const pct = q.total > 0 ? Math.round((q.score / q.total) * 100) : 0;
                  const colorClass =
                    pct >= 80
                      ? "bg-emerald-500 hover:bg-emerald-600"
                      : pct >= 50
                      ? "bg-amber-500 hover:bg-amber-600"
                      : "bg-rose-500 hover:bg-rose-600";
                  const title = q.deckTitle || deckTitleMap.get(q.deckId) || `Bài #${idx + 1}`;

                  return (
                    <div
                      key={idx}
                      className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group relative cursor-pointer"
                      onClick={() => onNavigate(`/decks/${q.deckId}`)}
                    >
                      {/* Tooltip khi rê chuột */}
                      <div className="absolute -top-11 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none bg-slate-900 text-white text-[10px] py-1 px-2.5 rounded-lg whitespace-nowrap z-30 shadow-xl">
                        #{idx + 1} {title}: {q.score}/{q.total} câu ({pct}%)
                      </div>

                      <span className="text-[11px] font-extrabold text-slate-700">{pct}%</span>
                      <div
                        className={`w-full max-w-[64px] rounded-t-lg transition-all shadow-xs ${colorClass}`}
                        style={{ height: `${Math.max(12, pct)}%` }}
                      />
                      <span className="text-[11px] font-bold text-slate-500 truncate max-w-full">
                        #{idx + 1}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Danh sách 4 bài thi cao nhất bên dưới */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-1">
                {top4DayQuizzes.map((q, idx) => {
                  const pct = q.total > 0 ? Math.round((q.score / q.total) * 100) : 0;
                  const title = q.deckTitle || deckTitleMap.get(q.deckId) || "Bộ thẻ học";
                  return (
                    <div
                      key={idx}
                      className="bg-indigo-50/40 p-3 rounded-xl border border-indigo-100 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-lg bg-amber-100 text-amber-900 font-black text-xs flex items-center justify-center shrink-0 border border-amber-200">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900 text-xs truncate block" title={title}>
                            {title}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {q.score}/{q.total} câu • {q.mode === "practice" ? "Luyện tập" : "Thi tính giờ"}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-md font-black text-xs ${
                            pct >= 80
                              ? "bg-emerald-100 text-emerald-800"
                              : pct >= 50
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {pct}%
                        </span>

                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Toàn bộ lịch sử thi của ngày hôm đó */}
          {dayQuizzes.length > 0 ? (
            <div>
              <h5 className="font-bold text-slate-800 text-xs mb-2 flex items-center gap-1.5 uppercase tracking-wider">
                <span className="material-symbols-outlined text-slate-600 text-[18px]">
                  list_alt
                </span>
                Lịch Sử Tất Cả Bài Thi Ngày {formatDateVi(selectedDate)} ({dayQuizzes.length} lượt)
              </h5>

              <div className="flex flex-col divide-y divide-indigo-100/60 bg-white rounded-xl border border-indigo-100 overflow-hidden">
                {dayQuizzes.map((q, i) => {
                  const pct = q.total > 0 ? Math.round((q.score / q.total) * 100) : 0;
                  const title = q.deckTitle || deckTitleMap.get(q.deckId) || "Bộ thẻ học";
                  const timeStr = new Date(q.createdAt).toLocaleTimeString("vi-VN", {
                    hour: "2-digit",
                    minute: "2-digit",
                  });

                  return (
                    <div key={i} className="p-3 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="font-bold text-slate-900 block truncate" title={title}>
                          {title}
                        </span>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                          <span>{timeStr}</span>
                          <span>•</span>
                          <span>{q.mode === "practice" ? "Luyện tập tự do" : "Thi thử tính giờ"}</span>
                          <span>•</span>
                          <span className="font-semibold text-slate-700">{q.score}/{q.total} câu</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded font-extrabold text-xs ${
                            pct >= 80
                              ? "bg-emerald-100 text-emerald-800"
                              : pct >= 50
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {pct}%
                        </span>

                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="py-4 text-center text-xs text-slate-400">
              Không có bài kiểm tra nào được ghi nhận trong ngày này.
            </div>
          )}
        </div>
      </div>

      {/* 4 BÀI CAO NHẤT GẦN ĐÂY (TRONG VÒNG 30 NGÀY QUA) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h4 className="font-bold text-slate-900 text-sm md:text-base flex items-center gap-1.5">
              <span className="material-symbols-outlined text-amber-500 text-[22px]">
                military_tech
              </span>
              Top 4 Bài Thi Cao Nhất Gần Đây (30 Ngày Qua)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Những bài làm có kết quả và phong độ tốt nhất trong tháng qua
            </p>
          </div>
          <span className="text-xs text-slate-500">
            Lọc trong 30 ngày gần nhất
          </span>
        </div>

        {top4RecentQuizzes.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {top4RecentQuizzes.map((q, idx) => {
              const pct = q.total > 0 ? Math.round((q.score / q.total) * 100) : 0;
              const title = q.deckTitle || deckTitleMap.get(q.deckId) || "Bộ thẻ học tập";
              const dateStr = formatDateVi(getDayFromIso(q.createdAt));

              return (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 transition-all flex items-center justify-between gap-3 shadow-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 flex items-center justify-center font-black text-sm shrink-0">
                      #{idx + 1}
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 text-xs block truncate" title={title}>
                        {title}
                      </span>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                        <span>{dateStr}</span>
                        <span>•</span>
                        <span>{q.score}/{q.total} câu</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-lg font-black text-xs ${
                        pct >= 80
                          ? "bg-emerald-100 text-emerald-800"
                          : pct >= 50
                          ? "bg-amber-100 text-amber-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {pct}%
                    </span>

                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-slate-400">
            Chưa có bài thi nào trong 30 ngày qua. Hãy làm bài kiểm tra để thiết lập kỷ lục!
          </div>
        )}
      </div>

      {/* BIỂU ĐỒ XU HƯỚNG ĐIỂM SỐ GẦN ĐÂY */}
      {quizResults.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h4 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <span className="material-symbols-outlined text-indigo-600 text-[18px]">
                monitoring
              </span>
              Biểu Đồ Xu Hướng Điểm Số ({quizResults.length} bài gần nhất)
            </h4>
            <div className="flex items-center gap-3 text-xs text-slate-500 font-medium">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                ≥ 80% (Đạt)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                50-79%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
                &lt; 50%
              </span>
            </div>
          </div>

          <div className="h-36 flex items-end gap-2.5 pt-4 pb-2 px-2 border-b border-slate-200">
            {quizResults.map((r, idx) => {
              const pct = r.total > 0 ? Math.round((r.score / r.total) * 100) : 0;
              const colorClass =
                pct >= 80
                  ? "bg-emerald-500 hover:bg-emerald-600"
                  : pct >= 50
                  ? "bg-amber-500 hover:bg-amber-600"
                  : "bg-rose-500 hover:bg-rose-600";
              const title = r.deckTitle || deckTitleMap.get(r.deckId) || `Bài ${idx + 1}`;

              return (
                <div
                  key={idx}
                  className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group relative cursor-pointer"
                  onClick={() => setSelectedDate(getDayFromIso(r.createdAt))}
                >
                  <div className="absolute -top-10 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none bg-slate-900 text-white text-[10px] py-1 px-2 rounded-md whitespace-nowrap z-20 shadow-lg">
                    {title}: {r.score}/{r.total} ({pct}%)
                  </div>

                  <span className="text-[10px] font-bold text-slate-600">{pct}%</span>
                  <div
                    className={`w-full rounded-t-md transition-all ${colorClass}`}
                    style={{ height: `${Math.max(10, pct)}%` }}
                  />
                  <span className="text-[10px] text-slate-400 truncate max-w-full">
                    #{idx + 1}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TOÀN BỘ DANH SÁCH LỊCH SỬ BÀI THI ĐÃ LÀM (Khôi phục danh sách đầy đủ) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h4 className="font-bold text-slate-900 text-sm md:text-base flex items-center gap-1.5">
              <span className="material-symbols-outlined text-indigo-600 text-[22px]">
                assignment
              </span>
              Danh Sách Lịch Sử Bài Thi
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Hiển thị tối đa các bài thi đã làm ({quizResults.length} lượt thi)
            </p>
          </div>
          <span className="text-xs text-slate-500 font-medium">
            Tất cả bài thi đã hoàn thành
          </span>
        </div>

        {quizResults.length > 0 ? (
          <div className="flex flex-col divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden bg-white">
            {quizResults.map((q, idx) => {
              const pct = q.total > 0 ? Math.round((q.score / q.total) * 100) : 0;
              const title = q.deckTitle || deckTitleMap.get(q.deckId) || "Bộ thẻ học tập";
              const timeStr = q.createdAt
                ? new Date(q.createdAt).toLocaleString("vi-VN", {
                    hour: "2-digit",
                    minute: "2-digit",
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                  })
                : "Không rõ thời gian";

              const badgeColor =
                pct >= 80
                  ? "bg-emerald-100 text-emerald-800"
                  : pct >= 50
                  ? "bg-amber-100 text-amber-800"
                  : "bg-rose-100 text-rose-800";

              return (
                <div
                  key={idx}
                  className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`w-12 h-9 rounded-xl font-black text-xs flex items-center justify-center shrink-0 ${badgeColor}`}
                    >
                      {pct}%
                    </span>

                    <div className="min-w-0">
                      <h5 className="font-bold text-slate-900 text-sm truncate" title={title}>
                        {title}
                      </h5>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                        <span>{timeStr}</span>
                        <span>•</span>
                        <span>{q.mode === "practice" ? "Luyện tập" : "Thi thử tính giờ"}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-semibold text-slate-700">
                      {q.score}/{q.total} câu
                    </span>

                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-8 text-center text-xs text-slate-400">
            Chưa có lịch sử làm bài thi nào. Hãy bắt đầu kiểm tra để lưu kết quả!
          </div>
        )}
      </div>
    </div>
  );
};

// =========================================================================
// TAB 3: CHUỖI HỌC (STREAK) & LỊCH CHI TIẾT (HỌC GÌ, THI GÌ, TẠO BÀI GÌ)
// =========================================================================
interface StreakTabProps {
  metrics: UserMetrics;
  activity: ReviewActivity | null;
  quizResults: QuizResult[];
  decks: Deck[];
  onNavigate: (path: string) => void;
}

const StreakTabContent: React.FC<StreakTabProps> = ({
  metrics,
  activity,
  quizResults,
  decks,
  onNavigate,
}) => {
  const today = new Date();
  const todayStr = toIsoDate(today);

  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedDeckDetail, setSelectedDeckDetail] = useState<DeckReviewActivity | null>(null);

  const [showStudyPopup, setShowStudyPopup] = useState(false);
  const [showDeckPopup, setShowDeckPopup] = useState(false);
  const [showQuizPopup, setShowQuizPopup] = useState(false);
  const [deckSearchQuery, setDeckSearchQuery] = useState("");
  const [quizSearchQuery, setQuizSearchQuery] = useState("");
  const [studySearchQuery, setStudySearchQuery] = useState("");
  const [studyState, setStudyState] = useState<{
    key: string;
    cards: ReviewedCardHistory[];
    done: boolean;
    error: boolean;
  }>({ key: "", cards: [], done: false, error: false });
  const selectedReviewCount = activityWords(activity?.days.find((day) => day.day === selectedDate));
  const studyReqKey = showStudyPopup && selectedReviewCount > 0 ? `${selectedDate}|${selectedReviewCount}` : "";
  const studyLoading = studyReqKey !== "" && studyState.key !== studyReqKey;
  const studyHistory = useMemo(
    () => (studyReqKey !== "" && studyState.key === studyReqKey ? studyState.cards : []),
    [studyReqKey, studyState]
  );
  const studyError = studyReqKey !== "" && studyState.key === studyReqKey && studyState.error;

  useEffect(() => {
    if (!studyReqKey) return;
    let cancelled = false;
    fetchReviewedCards(selectedDate)
      .then((cards) => {
        if (!cancelled) setStudyState({ key: studyReqKey, cards, done: true, error: false });
      })
      .catch(() => {
        if (!cancelled) setStudyState({ key: studyReqKey, cards: [], done: true, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [studyReqKey, selectedDate]);


  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowStudyPopup(false);
        setShowDeckPopup(false);
        setShowQuizPopup(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const isProtectedToday = metrics.reviewedToday > 0;
  const currentStreak = metrics.currentStreak;
  const maxStreak = metrics.maxStreak;
  const daysToRecord = Math.max(0, maxStreak - currentStreak);

  // Bản đồ hoạt động ôn tập
  const activityMap = useMemo(() => {
    const map = new Map<string, ActivityDay>();
    activity?.days?.forEach((d) => map.set(d.day, d));
    return map;
  }, [activity]);

  // Bản đồ quiz theo ngày
  const quizMap = useMemo(() => {
    const map = new Map<string, QuizResult[]>();
    quizResults.forEach((q) => {
      const day = getDayFromIso(q.createdAt);
      if (day) {
        const list = map.get(day) ?? [];
        list.push(q);
        map.set(day, list);
      }
    });
    return map;
  }, [quizResults]);

  // Bản đồ bộ thẻ được tạo mới hoặc cập nhật theo ngày
  const { decksCreatedMap, decksUpdatedMap } = useMemo(() => {
    const created = new Map<string, Deck[]>();
    const updated = new Map<string, Deck[]>();
    decks.forEach((d) => {
      if (d.createdAt) {
        const day = getDayFromIso(d.createdAt);
        if (day) {
          const list = created.get(day) ?? [];
          list.push(d);
          created.set(day, list);
        }
      }
      if (d.updatedAt) {
        const day = getDayFromIso(d.updatedAt);
        if (day) {
          const list = updated.get(day) ?? [];
          list.push(d);
          updated.set(day, list);
        }
      }
    });
    return { decksCreatedMap: created, decksUpdatedMap: updated };
  }, [decks]);

  // Điều hướng tháng
  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentYear((y) => y - 1);
      setCurrentMonth(11);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentYear((y) => y + 1);
      setCurrentMonth(0);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleToday = () => {
    const now = new Date();
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedDate(todayStr);
  };

  const gridCells = useMemo(
    () => generateMonthGrid(currentYear, currentMonth),
    [currentYear, currentMonth]
  );

  // Chi tiết ngày đang được chọn
  const dayActivity = activityMap.get(selectedDate);
  const dayQuizzes = useMemo(() => quizMap.get(selectedDate) ?? [], [quizMap, selectedDate]);
  const dayCreatedDecks = useMemo(() => decksCreatedMap.get(selectedDate) ?? [], [decksCreatedMap, selectedDate]);
  const dayUpdatedDecks = useMemo(() => decksUpdatedMap.get(selectedDate) ?? [], [decksUpdatedMap, selectedDate]);
  const hasActivityOnSelectedDay =
    (activityWords(dayActivity)) > 0 || dayQuizzes.length > 0 || dayCreatedDecks.length > 0;

  const allDayDecks = useMemo(() => {
    const list: { deck: Deck; type: "created" | "updated" }[] = [];
    dayCreatedDecks.forEach((d) => list.push({ deck: d, type: "created" }));
    dayUpdatedDecks.forEach((d) => {
      if (!dayCreatedDecks.some((cd) => cd.id === d.id)) {
        list.push({ deck: d, type: "updated" });
      }
    });
    return list;
  }, [dayCreatedDecks, dayUpdatedDecks]);

  const filteredDecks = useMemo(() => {
    if (!deckSearchQuery.trim()) return allDayDecks;
    const q = deckSearchQuery.toLowerCase();
    return allDayDecks.filter(
      (item) =>
        item.deck.title.toLowerCase().includes(q) ||
        (item.deck.description && item.deck.description.toLowerCase().includes(q))
    );
  }, [allDayDecks, deckSearchQuery]);

  const filteredQuizzes = useMemo(() => {
    if (!quizSearchQuery.trim()) return dayQuizzes;
    const q = quizSearchQuery.toLowerCase();
    return dayQuizzes.filter((item) =>
      (item.deckTitle || "").toLowerCase().includes(q)
    );
  }, [dayQuizzes, quizSearchQuery]);

  const filteredStudyCards = useMemo(() => {
    const query = studySearchQuery.trim().toLowerCase();
    return studyHistory.filter((card) =>
      [card.term, card.reading ?? "", card.meaning, card.deckTitle].some((text) => text.toLowerCase().includes(query))
    );
  }, [studyHistory, studySearchQuery]);

  // Cột mốc danh hiệu
  const milestones = [
    { days: 1, title: "Khởi Đầu", desc: "Bắt đầu thói quen học", icon: "bolt", reached: currentStreak >= 1 || maxStreak >= 1 },
    { days: 3, title: "Bắt Lửa", desc: "3 ngày liên tục ôn bài", icon: "local_fire_department", reached: currentStreak >= 3 || maxStreak >= 3 },
    { days: 7, title: "Tuần Lễ Vàng", desc: "1 tuần không gián đoạn", icon: "workspace_premium", reached: currentStreak >= 7 || maxStreak >= 7 },
    { days: 14, title: "Ý Chí Thép", desc: "2 tuần liên tiếp", icon: "military_tech", reached: currentStreak >= 14 || maxStreak >= 14 },
    { days: 30, title: "Bản Lĩnh Học Giả", desc: "1 tháng kiên định", icon: "shield", reached: currentStreak >= 30 || maxStreak >= 30 },
    { days: 60, title: "Chiến Binh Kiên Cường", desc: "2 tháng không ngừng nghỉ", icon: "diamond", reached: currentStreak >= 60 || maxStreak >= 60 },
    { days: 100, title: "Bậc Thầy Kỷ Luật", desc: "100 ngày tự học huyền thoại", icon: "crown", reached: currentStreak >= 100 || maxStreak >= 100 },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* HERO BANNER STREAK */}
      <div className="relative overflow-hidden bg-gradient-to-br from-amber-500 via-orange-500 to-amber-600 rounded-3xl p-6 text-white shadow-md">
        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-5 text-center md:text-left">
            <div className="w-20 h-20 rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-white text-[48px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                local_fire_department
              </span>
            </div>

            <div>
              <div className="flex items-baseline justify-center md:justify-start gap-2">
                <span className="text-4xl md:text-5xl font-black tracking-tight">
                  {currentStreak}
                </span>
                <span className="text-lg font-bold text-amber-100">Ngày Liên Tiếp</span>
              </div>
              <p className="text-xs md:text-sm text-amber-100 mt-1 max-w-md">
                {isProtectedToday
                  ? "🎉 Bạn đã ôn tập hôm nay! Chuỗi học tập đã an toàn, hãy tiếp tục duy trì vào ngày mai."
                  : currentStreak > 0
                  ? "⚠️ Hôm nay bạn chưa ôn tập! Hãy hoàn thành 1 phiên ôn trước 23:59 để giữ lửa chuỗi."
                  : "Hôm nay là cơ hội hoàn hảo để khởi động chuỗi ngày học tiếng Nhật mới!"}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center md:items-end gap-2 shrink-0">
            <div className="px-4 py-2 rounded-xl bg-black/20 backdrop-blur-md border border-white/20 text-center md:text-right">
              <span className="text-[11px] text-amber-200 block uppercase tracking-wider font-semibold">
                Kỷ lục cá nhân
              </span>
              <span className="text-xl font-extrabold text-white">
                {maxStreak} ngày
              </span>
            </div>

            {!isProtectedToday && (
              <Button
                variant="primary"
                size="sm"
                className="bg-white text-orange-700 hover:bg-amber-50 font-bold border-none shadow-md"
                onClick={() => onNavigate("/study")}
              >
                <span className="material-symbols-outlined text-[18px]">play_circle</span>
                Ôn ngay để giữ chuỗi
              </Button>
            )}
          </div>
        </div>

        <div className="absolute -right-8 -bottom-8 w-44 h-44 rounded-full bg-white/10 blur-2xl pointer-events-none" />
      </div>

      {/* TIẾN ĐỘ ĐẾN KỶ LỤC CÁ NHÂN */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between mb-2">
          <span className="font-bold text-slate-800 text-sm flex items-center gap-1.5">
            <span className="material-symbols-outlined text-amber-600 text-[20px]">
              trophy
            </span>
            Tiến Độ Lập Kỷ Lục Mới
          </span>
          <span className="text-xs font-bold text-amber-700">
            {currentStreak >= maxStreak && currentStreak > 0
              ? "Đang giữ kỷ lục cao nhất!"
              : `Còn ${daysToRecord} ngày nữa`}
          </span>
        </div>

        <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
          <div
            className="bg-gradient-to-r from-amber-400 to-orange-500 h-full rounded-full transition-all duration-500"
            style={{
              width: `${
                maxStreak > 0
                  ? Math.min(100, Math.round((currentStreak / maxStreak) * 100))
                  : 0
              }%`,
            }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2">
          <span>Chuỗi hiện tại: {currentStreak} ngày</span>
          <span>Mục tiêu kỷ lục: {maxStreak} ngày</span>
        </div>
      </div>

      {/* LỊCH THÁNG CHUỖI HỌC (STREAK CALENDAR) TO RÕ RÀNG */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        {/* Header điều hướng tháng */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="font-extrabold text-slate-900 text-base md:text-lg flex items-center gap-2">
              <span
                className="material-symbols-outlined text-amber-500 text-[24px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                local_fire_department
              </span>
              Lịch Theo Dõi Chuỗi &amp; Hoạt Động Theo Ngày
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Bấm vào từng ngày để xem ngày đó học gì, thi bài gì, và tạo bộ thẻ nào
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center justify-center cursor-pointer"
              title="Tháng trước"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_left</span>
            </button>

            <span className="px-3.5 py-1.5 rounded-xl bg-slate-100 font-bold text-slate-800 text-sm whitespace-nowrap min-w-[150px] text-center border border-slate-200/80">
              Tháng {currentMonth + 1} / {currentYear}
            </span>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center justify-center cursor-pointer"
              title="Tháng sau"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_right</span>
            </button>

            <button
              type="button"
              onClick={handleToday}
              className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs transition-colors cursor-pointer"
            >
              Hôm nay
            </button>
          </div>
        </div>

        {/* Header 7 Ngày trong tuần */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2 text-center text-xs font-bold text-slate-600">
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 2</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 3</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 4</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 5</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 6</div>
          <div className="py-1.5 bg-slate-100/70 rounded-lg">Thứ 7</div>
          <div className="py-1.5 bg-rose-50 text-rose-700 rounded-lg">Chủ Nhật</div>
        </div>

        {/* Lưới Lịch 7 Cột TO RÕ RÀNG */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {gridCells.map((c) => {
            const act = activityMap.get(c.dateStr);
            const quizzes = quizMap.get(c.dateStr) ?? [];
            const created = decksCreatedMap.get(c.dateStr) ?? [];
            const hasActivity = (activityWords(act)) > 0 || quizzes.length > 0 || created.length > 0;
            const isSelected = selectedDate === c.dateStr;

            return (
              <button
                key={c.dateStr}
                type="button"
                onClick={() => setSelectedDate(c.dateStr)}
                className={`min-h-[72px] sm:min-h-[84px] p-2 rounded-xl border flex flex-col justify-between text-left transition-all cursor-pointer relative ${
                  c.isCurrentMonth
                    ? hasActivity
                      ? "bg-amber-50 hover:bg-amber-100/80 text-amber-950 border-amber-300"
                      : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200/80"
                    : "bg-slate-50/40 text-slate-300 border-slate-100"
                } ${
                  c.isToday ? "ring-2 ring-orange-500 ring-offset-2 z-10 font-bold" : ""
                } ${
                  isSelected
                    ? "!border-blue-600 !bg-blue-100 ring-4 ring-blue-500/80 ring-offset-2 shadow-xl scale-[1.04] z-30 font-black"
                    : ""
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    className={`text-sm sm:text-base font-extrabold ${
                      isSelected ? "text-blue-900" : c.isCurrentMonth ? "text-slate-900" : "text-slate-400"
                    }`}
                  >
                    {c.dayNumber}
                  </span>

                  {isSelected ? (
                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-blue-600 text-white uppercase tracking-wider shadow-xs animate-in fade-in">
                      Đang chọn
                    </span>
                  ) : c.isToday ? (
                    <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-slate-900 text-white font-bold">
                      Hôm nay
                    </span>
                  ) : hasActivity ? (
                    <span
                      aria-hidden="true"
                      className="material-symbols-outlined text-amber-500 text-[18px]"
                      style={{ fontVariationSettings: "'FILL' 1" }}
                    >
                      local_fire_department
                    </span>
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300 inline-block" />
                  )}
                </div>

                <div className="mt-1">
                  {hasActivity ? (
                    <div className="flex flex-col gap-0.5">
                      {(activityWords(act)) > 0 && (
                        <span className="text-[11px] font-bold text-amber-800">
                          {activityWords(act)} từ
                        </span>
                      )}
                      {quizzes.length > 0 && (
                        <span className="text-[10px] font-semibold text-indigo-700">
                          {quizzes.length} quiz
                        </span>
                      )}
                      {created.length > 0 && (
                        <span className="text-[10px] font-semibold text-emerald-700">
                          +{created.length} bộ thẻ
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-300 opacity-60">Nghỉ</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* PANEL CHI TIẾT NGÀY ĐƯỢC CHỌN: HỌC GÌ, THI GÌ, TẠO BÀI GÌ */}
        <div className="mt-5 p-5 rounded-2xl bg-amber-50/50 border border-amber-200/90 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/80 pb-3">
            <div>
              <span className="text-xs text-amber-800 font-semibold block uppercase tracking-wider">
                Nhật ký hoạt động chi tiết
              </span>
              <h4 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                <span
                  className="material-symbols-outlined text-amber-500 text-[20px]"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  local_fire_department
                </span>
                {formatFullDateVi(selectedDate)}
              </h4>
            </div>

            <span
              className={`px-3 py-1 rounded-full font-bold text-xs ${
                hasActivityOnSelectedDay
                  ? "bg-amber-100 text-amber-900 border border-amber-300"
                  : "bg-slate-200 text-slate-600"
              }`}
            >
              {hasActivityOnSelectedDay ? "🔥 Đã giữ chuỗi học tập" : "❄️ Nghỉ ngơi (không học)"}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {/* 1. HỌC GÌ */}
            <div className="bg-white p-5 rounded-2xl border border-amber-200/80 shadow-xs flex flex-col justify-between h-full min-h-[250px] transition-all hover:shadow-md hover:border-emerald-300 group">
              <div
                className="cursor-pointer"
                onClick={() => setShowStudyPopup(true)}
              >
                <div className="flex items-center justify-between gap-1 mb-3">
                  <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[20px] text-emerald-600">
                      menu_book
                    </span>
                    Học Gì (Flashcard)
                  </span>
                  <div className="flex items-center gap-1.5">
                    {(activityWords(dayActivity)) > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-extrabold text-[11px]">
                        {activityWords(dayActivity)} từ
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowStudyPopup(true);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[11px] border border-emerald-200 transition-colors flex items-center gap-1 cursor-pointer"
                      title="Xem chi tiết & lịch sử ôn thẻ"
                    >
                      Lịch sử ↗
                    </button>
                  </div>
                </div>

                {(activityWords(dayActivity)) > 0 ? (
                  <div className="space-y-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-slate-900">
                        {activityWords(dayActivity)}
                      </span>
                      <span className="text-xs text-slate-500 font-medium">từ đã ôn</span>
                    </div>

                    <div className="space-y-1.5 p-3 rounded-xl bg-emerald-50/50 border border-emerald-100">
                      <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
                        <span>Tiến độ ngày ({metrics.dailyGoalWords} thẻ)</span>
                        <span className="font-bold text-emerald-800">
                          {Math.min(100, Math.round(((activityWords(dayActivity)) / Math.max(1, metrics.dailyGoalWords)) * 100))}%
                        </span>
                      </div>
                      <div className="w-full bg-emerald-100/70 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-emerald-600 h-2 rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.round(((activityWords(dayActivity)) / Math.max(1, metrics.dailyGoalWords)) * 100))}%`,
                          }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {(activityWords(dayActivity)) >= metrics.dailyGoalWords
                          ? `Đạt mục tiêu (${metrics.dailyGoalWords} thẻ). Tốt lắm!`
                          : `Ôn được ${activityWords(dayActivity)}/${metrics.dailyGoalWords} thẻ theo mục tiêu.`}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="py-6 flex flex-col items-center justify-center text-center">
                    <span className="material-symbols-outlined text-slate-300 text-[36px] mb-1 group-hover:text-emerald-500 transition-colors">
                      school
                    </span>
                    <span className="text-xs text-slate-400 group-hover:text-slate-600">
                      Chưa ôn từ nào trong ngày này.
                    </span>
                  </div>
                )}
              </div>


            </div>

            {/* 2. THI GÌ */}
            <div className="bg-white p-5 rounded-2xl border border-amber-200/80 shadow-xs flex flex-col justify-between h-full min-h-[250px] transition-all hover:shadow-md hover:border-indigo-300 group">
              <div
                className="cursor-pointer"
                onClick={() => setShowQuizPopup(true)}
              >
                <div className="flex items-center justify-between gap-1 mb-3">
                  <span className="text-xs font-bold text-indigo-800 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[20px] text-indigo-600">
                      quiz
                    </span>
                    Thi Gì (Kiểm Tra Quiz)
                  </span>
                  <div className="flex items-center gap-1.5">
                    {dayQuizzes.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 font-extrabold text-[11px]">
                        {dayQuizzes.length} bài
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowQuizPopup(true);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] border border-indigo-200 transition-colors flex items-center gap-1 cursor-pointer"
                      title="Xem chi tiết & lịch sử thi quiz"
                    >
                      Lịch sử ↗
                    </button>
                  </div>
                </div>

                {dayQuizzes.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-slate-900">
                        {dayQuizzes.length}
                      </span>
                      <span className="text-xs text-slate-500 font-medium">bài thi hoàn thành</span>
                    </div>

                    <div className="flex flex-col gap-2">
                      {dayQuizzes.slice(0, 2).map((q, idx) => {
                        const pct = q.total > 0 ? Math.round((q.score / q.total) * 100) : 0;
                        return (
                          <div
                            key={idx}
                            className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-100 flex items-center justify-between text-xs"
                          >
                            <span className="truncate font-semibold text-slate-800 max-w-[140px]" title={q.deckTitle}>
                              {q.deckTitle || "Bộ thẻ"}
                            </span>
                            <span className="font-extrabold text-indigo-700 shrink-0">
                              {q.score}/{q.total} ({pct}%)
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowQuizPopup(true);
                      }}
                      className="w-full py-1.5 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-indigo-200/80"
                    >
                      <span className="material-symbols-outlined text-[16px]">visibility</span>
                      Xem tất cả {dayQuizzes.length} bài thi (Mở rộng) ↗
                    </button>
                  </div>
                ) : (
                  <div className="py-6 flex flex-col items-center justify-center text-center">
                    <span className="material-symbols-outlined text-slate-300 text-[36px] mb-1 group-hover:text-indigo-500 transition-colors">
                      assignment_turned_in
                    </span>
                    <span className="text-xs text-slate-400 group-hover:text-slate-600">
                      Không có bài thi kiểm tra nào trong ngày này.
                    </span>
                  </div>
                )}
              </div>


            </div>

            {/* 3. TẠO BÀI GÌ */}
            <div className="bg-white p-5 rounded-2xl border border-amber-200/80 shadow-xs flex flex-col justify-between h-full min-h-[250px] transition-all hover:shadow-md hover:border-amber-300 group">
              <div
                className="cursor-pointer"
                onClick={() => setShowDeckPopup(true)}
              >
                <div className="flex items-center justify-between gap-1 mb-3">
                  <span className="text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[20px] text-amber-600">
                      create_new_folder
                    </span>
                    Tạo Bài Gì (Bộ Thẻ)
                  </span>
                  <div className="flex items-center gap-1.5">
                    {allDayDecks.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-extrabold text-[11px]">
                        {allDayDecks.length} bộ
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowDeckPopup(true);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold text-[11px] border border-amber-200 transition-colors flex items-center gap-1 cursor-pointer"
                      title="Xem chi tiết & danh sách bộ thẻ"
                    >
                      Lịch sử ↗
                    </button>
                  </div>
                </div>

                {dayCreatedDecks.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-slate-900">
                        {dayCreatedDecks.length}
                      </span>
                      <span className="text-xs text-slate-500 font-medium">
                        bộ thẻ tạo mới
                      </span>
                    </div>

                    {/* Preview 2 bộ thẻ đầu tiên thoáng sạch, không bị squished */}
                    <div className="flex flex-col gap-1.5">
                      {dayCreatedDecks.slice(0, 2).map((d) => (
                        <div
                          key={d.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigate(`/decks/${d.id}`);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-amber-50/70 hover:bg-amber-100 text-slate-800 border border-amber-200/80 text-xs font-semibold truncate cursor-pointer transition-colors flex items-center gap-2"
                          title={d.title}
                        >
                          <span className="text-amber-700 font-bold shrink-0">+</span>
                          <span className="truncate flex-1">{d.title}</span>
                          <span className="text-[10px] text-slate-500 shrink-0 font-normal">
                            {d.cards?.length ?? 0} thẻ
                          </span>
                        </div>
                      ))}
                    </div>

                  </div>
                ) : dayUpdatedDecks.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-slate-900">
                        {dayUpdatedDecks.length}
                      </span>
                      <span className="text-xs text-slate-500 font-medium">
                        bộ thẻ cập nhật
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      {dayUpdatedDecks.slice(0, 2).map((d) => (
                        <div
                          key={d.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigate(`/decks/${d.id}`);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200 text-xs font-semibold truncate cursor-pointer transition-colors flex items-center gap-2"
                          title={d.title}
                        >
                          <span className="text-slate-500 font-bold shrink-0">✎</span>
                          <span className="truncate flex-1">{d.title}</span>
                          <span className="text-[10px] text-slate-500 shrink-0 font-normal">
                            {d.cards?.length ?? 0} thẻ
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="py-6 flex flex-col items-center justify-center text-center">
                    <span className="material-symbols-outlined text-slate-300 text-[36px] mb-1 group-hover:text-amber-500 transition-colors">
                      folder_open
                    </span>
                    <span className="text-xs text-slate-400 group-hover:text-slate-600">
                      Không có bộ thẻ nào được tạo mới vào ngày này.
                    </span>
                  </div>
                )}
              </div>


            </div>
          </div>
        </div>

        {/* POPUP 1: XEM TOÀN BỘ HOẠT ĐỘNG ÔN FLASHCARD (BẤM RA NGOÀI ĐỂ ĐÓNG) */}
        {showStudyPopup && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
            onClick={() => setShowStudyPopup(false)}
          >
            <div
              className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-emerald-50/70">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <span className="material-symbols-outlined text-[24px]">menu_book</span>
                  </div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-base sm:text-lg">
                      Chi Tiết Hoạt Động Ôn Thẻ Ngày {formatDateVi(selectedDate)}
                    </h4>
                    <p className="text-xs text-slate-500">
                      Đã ôn {activityWords(dayActivity)} từ{dayActivity?.newWords !== undefined ? ` · Học mới ${dayActivity.newWords} từ · Ôn lại ${Math.max(0, activityWords(dayActivity) - dayActivity.newWords)} từ` : ""}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowStudyPopup(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Đóng popup (Bấm ra ngoài hoặc ESC)"
                >
                  <span className="material-symbols-outlined text-[22px]">close</span>
                </button>
              </div>

              {/* Ô tìm kiếm nhanh bộ thẻ */}
              <div className="px-5 pt-3 pb-2 border-b border-slate-100 bg-slate-50/60">
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">
                    search
                  </span>
                  <input
                    type="text"
                    value={studySearchQuery}
                    onChange={(e) => setStudySearchQuery(e.target.value)}
                    placeholder="Tìm từ, nghĩa hoặc tên bộ thẻ đã ôn..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                    autoFocus
                  />
                </div>
              </div>

              <div className="p-5 overflow-y-auto max-h-[50vh] space-y-3" aria-live="polite">
                {studyLoading ? (
                  <p className="text-sm text-slate-500 text-center py-6">Đang tải lịch sử ôn thẻ...</p>
                ) : studyError ? (
                  <p role="alert" className="text-sm text-rose-600 text-center py-6">Không tải được lịch sử ôn thẻ. Vui lòng đóng và mở lại.</p>
                ) : filteredStudyCards.length > 0 ? (
                  <>
                    <p className="text-xs text-slate-500">{filteredStudyCards.length} thẻ đã ôn trong ngày</p>
                    {filteredStudyCards.map((card) => (
                      <div key={card.cardId} className="rounded-xl border border-emerald-100 bg-emerald-50/30 p-3">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="font-bold text-slate-900">{card.term}</span>

                        </div>
                        {card.reading && <p className="text-sm text-slate-500">{card.reading}</p>}
                        <p className="text-sm text-slate-700 whitespace-pre-line mt-1">{card.meaning}</p>
                        <p className="text-xs text-emerald-700 mt-2">Bộ thẻ: {card.deckTitle}</p>
                      </div>
                    ))}
                  </>
                ) : (
                  <p className="text-sm text-slate-500 text-center py-6">
                    {studyHistory.length > 0 ? "Không tìm thấy thẻ phù hợp với từ khóa." : "Không có thẻ đã ôn trong ngày này."}
                  </p>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Bấm ra vùng ngoài hoặc phím ESC để thu nhỏ lại
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowStudyPopup(false)}
                >
                  Đóng lại
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* POPUP 2: XEM TOÀN BỘ DANH SÁCH BỘ THẺ CỦA NGÀY (BẤM RA NGOÀI ĐỂ ĐÓNG) */}
        {showDeckPopup && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
            onClick={() => setShowDeckPopup(false)}
          >
            <div
              className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-amber-50/70">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <span className="material-symbols-outlined text-[24px]">create_new_folder</span>
                  </div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-base sm:text-lg">
                      Danh Sách Bộ Thẻ Ngày {formatDateVi(selectedDate)}
                    </h4>
                    <p className="text-xs text-slate-500">
                      Tổng cộng ghi nhận {allDayDecks.length} bộ thẻ ({dayCreatedDecks.length} tạo mới, {dayUpdatedDecks.length} cập nhật)
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowDeckPopup(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Đóng popup (Bấm ra ngoài hoặc ESC)"
                >
                  <span className="material-symbols-outlined text-[22px]">close</span>
                </button>
              </div>

              {/* Ô tìm kiếm nhanh */}
              <div className="px-5 pt-3 pb-2 border-b border-slate-100 bg-slate-50/60">
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">
                    search
                  </span>
                  <input
                    type="text"
                    value={deckSearchQuery}
                    onChange={(e) => setDeckSearchQuery(e.target.value)}
                    placeholder="Tìm kiếm nhanh tên bộ thẻ..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 font-medium"
                    autoFocus
                  />
                </div>
              </div>

              {/* Danh sách cuộn mượt mà */}
              <div className="p-5 overflow-y-auto max-h-[50vh] space-y-2.5">
                {filteredDecks.length > 0 ? (
                  filteredDecks.map((item, idx) => (
                    <div
                      key={item.deck.id}
                      className="p-3.5 rounded-2xl border border-slate-200/90 hover:border-amber-300 bg-white hover:bg-amber-50/30 transition-all flex items-center justify-between gap-3 shadow-2xs group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-xl bg-amber-100 text-amber-900 font-bold text-xs flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <h5 className="font-bold text-slate-900 text-sm truncate" title={item.deck.title}>
                            {item.deck.title}
                          </h5>
                          <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                            <span className="font-medium text-emerald-700">
                              {item.deck.cards?.length ?? 0} thẻ
                            </span>
                            {item.deck.level && (
                              <>
                                <span>•</span>
                                <span className="font-semibold text-amber-800">{item.deck.level}</span>
                              </>
                            )}
                            <span>•</span>
                            <span className="text-[11px] text-slate-400">
                              {item.type === "created" ? "Tạo mới" : "Cập nhật"}
                            </span>
                          </div>
                        </div>
                      </div>

                      <Button
                        variant="secondary"
                        size="sm"
                        className="text-xs shrink-0 group-hover:bg-amber-500 group-hover:text-white transition-colors"
                        onClick={() => {
                          setShowDeckPopup(false);
                          onNavigate(`/decks/${item.deck.id}`);
                        }}
                      >
                        Mở học ngay
                      </Button>
                    </div>
                  ))
                ) : allDayDecks.length === 0 ? (
                  <div className="py-8 flex flex-col items-center justify-center text-center">
                    <span className="material-symbols-outlined text-slate-300 text-[48px] mb-2">
                      folder_open
                    </span>
                    <p className="text-sm font-bold text-slate-700">
                      Không có bộ thẻ nào được tạo mới hoặc cập nhật trong ngày này
                    </p>
                    <p className="text-xs text-slate-400 mt-1 max-w-sm">
                      Bạn có thể tạo thêm bộ thẻ từ vựng hoặc ngữ pháp mới bất kỳ lúc nào để làm phong phú kho kiến thức.
                    </p>
                    <Button
                      variant="primary"
                      size="sm"
                      className="mt-4 text-xs bg-amber-500 hover:bg-amber-600 text-white"
                      onClick={() => {
                        setShowDeckPopup(false);
                        onNavigate("/decks");
                      }}
                    >
                      <span className="material-symbols-outlined text-[16px]">add</span>
                      Tạo bộ thẻ mới ngay
                    </Button>
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Không tìm thấy bộ thẻ nào phù hợp với từ khóa "{deckSearchQuery}".
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Bấm ra vùng ngoài hoặc phím ESC để thu nhỏ lại
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowDeckPopup(false)}
                >
                  Đóng lại
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* POPUP 3: XEM TOÀN BỘ BÀI THI CỦA NGÀY (BẤM RA NGOÀI ĐỂ ĐÓNG) */}
        {showQuizPopup && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
            onClick={() => setShowQuizPopup(false)}
          >
            <div
              className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-indigo-50/70">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <span className="material-symbols-outlined text-[24px]">quiz</span>
                  </div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-base sm:text-lg">
                      Danh Sách Bài Thi Quiz Ngày {formatDateVi(selectedDate)}
                    </h4>
                    <p className="text-xs text-slate-500">
                      Tổng cộng ghi nhận {dayQuizzes.length} lượt làm bài kiểm tra
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowQuizPopup(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Đóng popup (Bấm ra ngoài hoặc ESC)"
                >
                  <span className="material-symbols-outlined text-[22px]">close</span>
                </button>
              </div>

              {/* Ô tìm kiếm nhanh */}
              <div className="px-5 pt-3 pb-2 border-b border-slate-100 bg-slate-50/60">
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">
                    search
                  </span>
                  <input
                    type="text"
                    value={quizSearchQuery}
                    onChange={(e) => setQuizSearchQuery(e.target.value)}
                    placeholder="Tìm kiếm bài thi theo tên bộ thẻ..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                    autoFocus
                  />
                </div>
              </div>

              {/* Danh sách cuộn mượt mà */}
              <div className="p-5 overflow-y-auto max-h-[50vh] space-y-2.5">
                {filteredQuizzes.length > 0 ? (
                  filteredQuizzes.map((q, idx) => {
                    const pct = q.total > 0 ? Math.round((q.score / q.total) * 100) : 0;
                    return (
                      <div
                        key={idx}
                        className="p-3.5 rounded-2xl border border-slate-200/90 hover:border-indigo-300 bg-white hover:bg-indigo-50/30 transition-all flex items-center justify-between gap-3 shadow-2xs group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-xl bg-indigo-100 text-indigo-900 font-bold text-xs flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <h5 className="font-bold text-slate-900 text-sm truncate" title={q.deckTitle}>
                              {q.deckTitle || "Bộ thẻ học"}
                            </h5>
                            <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                              <span>{q.score}/{q.total} câu</span>
                              <span>•</span>
                              <span className="text-[11px] text-slate-400">
                                {q.mode === "practice" ? "Luyện tập" : "Thi tính giờ"}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2.5 py-1 rounded-lg font-black text-xs ${
                              pct >= 80
                                ? "bg-emerald-100 text-emerald-800"
                                : pct >= 50
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {pct}%
                          </span>

                        </div>
                      </div>
                    );
                  })
                ) : dayQuizzes.length === 0 ? (
                  <div className="py-8 flex flex-col items-center justify-center text-center">
                    <span className="material-symbols-outlined text-slate-300 text-[48px] mb-2">
                      assignment_turned_in
                    </span>
                    <p className="text-sm font-bold text-slate-700">
                      Không có bài kiểm tra quiz nào trong ngày này
                    </p>
                    <p className="text-xs text-slate-400 mt-1 max-w-sm">
                      Chỉ hiển thị các bài thi đã hoàn thành trong ngày được chọn.
                    </p>

                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Không tìm thấy bài thi nào phù hợp với từ khóa "{quizSearchQuery}".
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Bấm ra vùng ngoài hoặc phím ESC để thu nhỏ lại
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowQuizPopup(false)}
                >
                  Đóng lại
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* DANH HIỆU & CỘT MỐC STREAK */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <h4 className="font-bold text-slate-900 text-sm mb-3 flex items-center gap-1.5">
          <span className="material-symbols-outlined text-amber-500 text-[18px]">
            stars
          </span>
          Các Cột Mốc Danh Hiệu Chuỗi
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {milestones.map((m, idx) => (
            <div
              key={idx}
              className={`p-3.5 rounded-xl border flex items-center gap-3 transition-all ${
                m.reached
                  ? "bg-amber-50/60 border-amber-200/90"
                  : "bg-slate-50/60 border-slate-200 opacity-60"
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  m.reached
                    ? "bg-amber-500 text-white shadow-xs"
                    : "bg-slate-200 text-slate-400"
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">
                  {m.icon}
                </span>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-xs text-slate-900 truncate">
                    {m.title}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-white text-slate-600 font-bold border border-slate-200">
                    {m.days} ngày
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {m.desc}
                </p>
                <span
                  className={`text-[10px] font-semibold mt-1 block ${
                    m.reached ? "text-emerald-700" : "text-slate-400"
                  }`}
                >
                  {m.reached ? "✓ Đã mở khóa" : "Chưa đạt"}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
      {selectedDeckDetail && (
        <StudySessionDetailModal
          isOpen={Boolean(selectedDeckDetail)}
          onClose={() => setSelectedDeckDetail(null)}
          deck={selectedDeckDetail}
          dateStr={selectedDate}
          initialCards={studyHistory}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
};
