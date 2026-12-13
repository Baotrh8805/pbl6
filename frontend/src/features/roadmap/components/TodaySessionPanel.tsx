import React from "react";
import { Link } from "react-router-dom";
import type { LearningPath, LearningPathTask, LearningPathTodayState } from "@/types/api.types";
import { CountChip } from "./CountChip";
import {
  sessionUrl,
  tasksForDay,
  todayCardCount,
  todayHeading,
  todayNewTasksLine,
  todaySessionSize,
  type TodayCounts,
} from "@/features/roadmap/roadmapUtils";

interface TodaySessionPanelProps {
  path: LearningPath;
  state: LearningPathTodayState;
  dayIndex: number;
  /** "YYYY-MM-DD" của ngày đang hiển thị. */
  date: string;
  counts: TodayCounts;
  /** Chương có thẻ mới hôm nay (chỉ khi state = during) — hiện cho biết hôm nay học gì. */
  tasks: LearningPathTask[];
  /** Trần tải/ngày để ước lượng số thẻ phiên hôm nay như server cắt. */
  cap: number;
}

const primaryLink =
  "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-white font-semibold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 shadow-xs active:scale-95";
const secondaryLink =
  "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-medium text-xs hover:border-slate-300 hover:bg-slate-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 shadow-xs";

// Phiên học hợp nhất (LP-2): một nút "Bắt đầu" gom đến hạn -> nợ -> mới qua /session?session=today; "Chỉ ôn" / "Học bù"
// là lối tắt khi chỉ muốn một nhóm. Ngày nghỉ / chưa bắt đầu / đã kết thúc vẫn ôn được thẻ đến hạn (spec §7).
export const TodaySessionPanel: React.FC<TodaySessionPanelProps> = ({ path, state, dayIndex, date, counts, tasks, cap }) => {
  const chapters = path.chapters ?? [];
  const titleOf = (t: LearningPathTask) =>
    t.chapterTitle ?? chapters.find((c) => c.id === t.chapterId)?.title ?? "Chương";
  const sizeOf = (t: LearningPathTask) => t.count ?? Math.max(t.toPos - t.fromPos + 1, 0);
  const total = todaySessionSize(counts, cap, state);
  const heading = todayHeading(state, dayIndex, path.totalDays, date, path.startDate, path.studyDays);
  const plannedToday = path.days?.find(d => d.dayIndex === dayIndex);
  const reviewOnly = !!plannedToday && plannedToday.tasks.length === 0;
  // Học hết thẻ mới của hôm nay (Mới 0) thì dòng này nói "đã học xong", không còn như việc đang chờ.
  const tasksLine =
    state === "during" ? todayNewTasksLine(tasks.map((t) => `${titleOf(t)} (${sizeOf(t)} thẻ)`), counts.newCount) : null;
  const emptyNote =
    state === "rest"
      ? "Không có thẻ nào đến hạn. Nghỉ ngơi nhé!"
      : state === "before"
        ? `Buổi 1 có ${todayCardCount(tasksForDay(path.chapters ?? [], 1))} thẻ mới — xem trong lịch theo buổi bên dưới.`
        : state === "after"
          ? "Không còn thẻ nợ hay đến hạn."
          : "Hôm nay không còn thẻ nào cần học.";


  const estimatedMinutes = Math.max(1, Math.round(total * 0.75));

  return (
    <section aria-labelledby="today-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="today-heading" className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary">today</span>
          {heading}
        </h2>
        {total > 0 && (
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <span aria-hidden="true" className="material-symbols-outlined text-[15px]">timer</span>
            Ước tính ~{estimatedMinutes} phút
          </span>
        )}
      </div>

      {/* Chỉ nhóm có thẻ; ba ô "0" khi chưa bắt đầu / đã xong không nói gì thêm */}
      {total > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {counts.dueCount > 0 && <CountChip kind="due" count={counts.dueCount} />}
          {counts.newCount > 0 && <CountChip kind="new" count={counts.newCount} />}
          {counts.behindCount > 0 && <CountChip kind="behind" count={counts.behindCount} />}
        </div>
      )}

      {tasksLine && <p className="text-xs text-slate-600 font-medium">{tasksLine}</p>}
      {path.sourceType === "remedial" && state === "during" && reviewOnly && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900"><strong>Hôm nay dành cho ôn tập.</strong> Không có từ mới theo lịch. {counts.dueCount > 0 ? `Có ${counts.dueCount} từ đến hạn cần ôn.` : "Hiện chưa có từ đến hạn; lịch ôn sẽ cập nhật theo kết quả học của bạn."}{counts.behindCount > 0 ? ` Bạn cũng còn ${counts.behindCount} từ mới cần học bù.` : ""}</p>}
      {state === "rest" && counts.dueCount > 0 && (
        <p className="text-xs text-slate-600 font-medium">Vẫn có {counts.dueCount} thẻ đến hạn nếu muốn ôn.</p>
      )}

      {total > 0 ? (
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <Link to={sessionUrl(path.id, "today")} className={primaryLink}>
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">play_arrow</span>
            Bắt đầu phiên hôm nay ({total} thẻ)
          </Link>
          {counts.dueCount > 0 && (
            <Link to={sessionUrl(path.id, "due")} className={secondaryLink}>
              <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-emerald-600">history</span>
              Chỉ ôn ({counts.dueCount})
            </Link>
          )}
          {counts.behindCount > 0 && (
            <Link to={sessionUrl(path.id, "catchup")} className={secondaryLink}>
              <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-rose-600">pending_actions</span>
              Học bù ({counts.behindCount})
            </Link>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 font-medium">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-emerald-600">check_circle</span>
          <span>{emptyNote}</span>
        </div>
      )}
    </section>
  );
};
