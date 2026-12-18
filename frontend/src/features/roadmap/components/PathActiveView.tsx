import React, { useState } from "react";
import { Link } from "react-router-dom";
import reviewMascot from "@/assets/celebrations/deck-review.png";
import type { Review } from "@/lib/srs";
import { dayKey } from "@/lib/learningStats";
import type { Deck, LearningPath, LearningPathTodayState } from "@/types/api.types";
import {
  behindCount,
  behindSeverity,
  completionFallback,
  dateForDay,
  dayIndexFor,
  isPathEnded,
  sessionUrl,
  tasksForDay,
  todayCardCount,
  todayHeading,
  todaySessionSize,
  type TodayCounts,
} from "@/features/roadmap/roadmapUtils";
import { WeaknessCard } from "@/features/insights/components/WeaknessCard";
import { ProgressSummary } from "./ProgressSummary";
import { PathHero } from "./PathHero";
import { StatCard } from "./StatCard";
import { BehindBanner } from "./BehindBanner";
import { WorkloadChart } from "./WorkloadChart";
import { ChapterTimeline } from "./ChapterTimeline";
import { PathActualProgress } from "./PathActualProgress";
import { ActiveDailySchedule } from "./ActiveDailySchedule";
import { PathEffectPanel } from "./PathEffectPanel";

interface PathActiveViewProps {
  path: LearningPath;
  decks: Deck[];
  reviews: Record<string, Review>;
  now: Date;
  decksPending: boolean;
  /** Đang chạy một thao tác ghi (cân lại / hoàn thành / cài đặt): khoá các nút ghi, link học vẫn mở. */
  busy: boolean;
  quizBusy: string | null;
  onRebalance: (extend: boolean) => void;
  onComplete: () => void;
  onStartQuiz: (chapterId: string) => void;
  /** Lỗi mở "Kiểm tra chương" gần nhất, hiện dưới nút của đúng chương đó. */
  quizError: { chapterId: string; message: string } | null;
  onChanged?: () => void;
  onOpenSettings: () => void;
  onDelete: () => void;
}

/**
 * Bố cục: hero (tiến độ + việc chính) -> nợ -> 3 số liệu -> lịch theo buổi | điểm yếu + nhắc ôn -> tiến độ tổng thể
 * -> chương -> kết quả & thống kê (đóng sẵn).
 * Mọi số liệu lấy từ response server (tính theo ?date= của máy khách); các hàm phía client chỉ là dự phòng khi
 * response thiếu trường (1.0 / bộ thẻ chưa kịp tạo).
 */
export const PathActiveView: React.FC<PathActiveViewProps> = ({
  path,
  decks,
  reviews,
  now,
  decksPending,
  busy,
  quizBusy,
  onRebalance,
  onComplete,
  onStartQuiz,
  quizError,
  onChanged,
  onOpenSettings,
  onDelete,
}) => {
  const [scheduleRevision, setScheduleRevision] = useState(0);
  const chapters = path.chapters ?? [];
  const total = Math.max(path.totalDays, 1);
  const today = path.today ?? null;
  const state: LearningPathTodayState =
    today?.state ??
    (isPathEnded(path.startDate, path.totalDays, now) ? "after" : dayKey(now) < path.startDate ? "before" : "during");
  // Server trả dayIndex chưa kẹp (≤ 0 trước ngày bắt đầu, > N sau khi kết thúc); ngày nghỉ = ngày học cuối trước đó.
  // Dự phòng đếm theo cùng mặt nạ ngày học để không lệch với server nếu response thiếu `today`.
  const rawIndex = today?.dayIndex ?? dayIndexFor(path.startDate, now, path.totalDays, path.studyDays);
  const dayIndex = Math.min(Math.max(rawIndex, 1), total);
  const tasks = state === "during" ? (today?.tasks ?? tasksForDay(chapters, dayIndex)) : [];
  const date = today?.date ?? dateForDay(path.startDate, dayIndex, path.studyDays);

  const completion = path.completion ?? completionFallback(chapters, decks, reviews, now);
  const cap = path.dailyCap ?? 0;
  const counts: TodayCounts = {
    newCount: today?.newCount ?? (state === "during" ? todayCardCount(tasks) : 0),
    dueCount: today?.dueCount ?? 0,
    // Đã kết thúc: thẻ chưa học của cả ngày cuối cũng là nợ (dự phòng 1.0).
    behindCount: today?.behindCount ?? behindCount(chapters, state === "after" ? path.totalDays + 1 : dayIndex, decks, reviews),
  };
  const severity = behindSeverity(counts.behindCount, cap, completion.total - completion.learned);
  // Đổi sau mỗi lượt chấm (reps / số thẻ đổi) — đủ làm khoá tải lại số liệu, không cần chính xác.
  const reviewKey = Object.values(reviews).reduce((sum, review) => sum + review.reps + 1, 0);

  const endDate = dateForDay(path.startDate, total, path.studyDays);
  // Buổi còn lại kể cả hôm nay; ngày nghỉ: dayIndex là buổi đã qua gần nhất.
  const sessionsLeft =
    state === "after" ? null : state === "before" ? total : total - dayIndex + (state === "during" ? 1 : 0);

  return (
    <div className="flex flex-col gap-space-lg">
      <PathHero
        path={path}
        completion={completion}
        state={state}
        counts={counts}
        total={todaySessionSize(counts, cap, state)}
        heading={todayHeading(state, dayIndex, path.totalDays, date, path.startDate, path.studyDays)}
        busy={busy}
        onComplete={onComplete}
        onOpenSettings={onOpenSettings}
        onDelete={onDelete}
      />

      <BehindBanner
        pathId={path.id}
        behind={counts.behindCount}
        severity={severity}
        cap={cap}
        remaining={completion.total - completion.learned}
        busy={busy}
        onRebalance={onRebalance}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-md">
        <StatCard icon="menu_book" tone="bg-blue-50 text-blue-700" value={completion.total} label="Thẻ trong lộ trình" href="#path-chapters" />
        <StatCard
          icon="autorenew"
          tone="bg-emerald-50 text-emerald-700"
          value={counts.dueCount}
          label="Ôn tập đến hạn"
          href={counts.dueCount > 0 ? sessionUrl(path.id, "due") : undefined}
        />
        <StatCard
          icon="pending_actions"
          tone="bg-rose-50 text-rose-700"
          value={counts.behindCount}
          label="Thẻ học bù"
          href={counts.behindCount > 0 ? sessionUrl(path.id, "catchup") : undefined}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-space-lg items-start">
        <ActiveDailySchedule path={path} onChanged={onChanged} />
        <div className="flex flex-col gap-space-lg min-w-0">
          <WeaknessCard />
          {counts.dueCount > 0 && (
            <Link
              to={sessionUrl(path.id, "due")}
              className="group flex items-center gap-4 p-4 rounded-2xl bg-[#eef1fb] border border-surface-container-high hover:border-primary/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <img src={reviewMascot} alt="" className="w-24 h-24 shrink-0 object-contain" />
              <span className="min-w-0">
                <span className="block text-base font-bold text-on-surface group-hover:underline">Ôn tập ngay hôm nay!</span>
                <span className="block mt-1 text-sm text-on-surface-variant">
                  {counts.dueCount} thẻ đến hạn. Ôn đúng hạn để nhớ lâu hơn.
                </span>
              </span>
            </Link>
          )}
        </div>
      </div>

      <ProgressSummary completion={completion} sessionsLeft={sessionsLeft} endDate={endDate} />

      {/* Đã kết thúc: kết quả thực tế là việc chính, không giấu trong mục thống kê */}
      {state === "after" && <PathActualProgress path={path} reloadKey={reviewKey} />}

      <div id="path-chapters" className="scroll-mt-20">
      <ChapterTimeline
        onChanged={() => { setScheduleRevision(n => n + 1); onChanged?.(); }}
        scheduleRevision={scheduleRevision}
        path={path}
        dayIndex={dayIndex}
        decks={decks}
        reviews={reviews}
        now={now}
        decksPending={decksPending}
        quizBusy={quizBusy}
        onStartQuiz={onStartQuiz}
        quizError={quizError}
      />
      </div>

      {/* Không khung riêng: các khối bên trong đã là thẻ, bọc thêm thành thẻ lồng thẻ */}
      <details className="group">
        <summary className="flex items-center justify-between gap-2 py-2 cursor-pointer list-none rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <span className="text-title-md font-semibold text-on-surface flex items-center gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary">insights</span>
            Kết quả và thống kê
          </span>
          <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant transition-transform group-open:rotate-180 motion-reduce:transition-none">
            expand_more
          </span>
        </summary>
        <div className="flex flex-col gap-space-md pt-2">
          {state !== "after" && <PathActualProgress path={path} reloadKey={reviewKey} />}
          {path.forecast && path.forecast.length > 0 && (
            <WorkloadChart forecast={path.forecast} cap={cap} todayIndex={state === "during" ? dayIndex : null} />
          )}
          <PathEffectPanel pathId={path.id} reloadKey={reviewKey} />
        </div>
      </details>
    </div>
  );
};
