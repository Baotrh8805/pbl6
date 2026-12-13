import React from "react";
import { Link } from "react-router-dom";
import type { LearningPath } from "@/types/api.types";
import { SOURCE_TYPE_LABELS } from "@/features/extraction/extractionUtils";
import { dayIndexFor, firstSessionLabel, isPathProcessing, pathDayLabel, todayCardCount } from "../roadmapUtils";
import { PathStatusChip, RemedialChip } from "./PathStatusChip";
import { ProgressBar } from "./ProgressBar";
import { CountChip } from "./CountChip";

interface LearningPathCardProps {
  path: LearningPath;
  now: Date;
  onDelete: (path: LearningPath) => void;
}

export const LearningPathCard: React.FC<LearningPathCardProps> = ({ path, now, onDelete }) => {
  const active = path.status === "ACTIVE";
  const today = active ? (path.today ?? null) : null;
  // 2.0: server tính ngày (theo mặt nạ ngày học) và ba nhóm thẻ; response 1.0 chỉ có tasks -> giữ cách hiện cũ.
  const hasCounts = !!today && today.dueCount != null;
  const dayLabel = today?.state === "before"
    ? `Buổi đầu tiên: ${firstSessionLabel(path.startDate, path.studyDays)}`
    : today
    ? pathDayLabel(today.state, Math.min(Math.max(today.dayIndex, 1), path.totalDays), path.totalDays)
    : active
      ? `Ngày ${dayIndexFor(path.startDate, now, path.totalDays, path.studyDays)}/${path.totalDays}`
      : `${path.totalDays} ngày`;
  const completion = active ? (path.completion ?? null) : null;

  return (
    <li className="group/card relative p-5 rounded-2xl bg-surface-container-lowest border border-surface-container-high shadow-xs hover:border-primary/30 hover:shadow-md transition-all flex flex-col justify-between gap-3">
      <Link to={`/roadmap/${encodeURIComponent(path.id)}`} className="flex flex-col gap-2.5 min-w-0 group">
        <div className="flex items-center gap-2 flex-wrap pr-10">
          <PathStatusChip status={path.status} completed={!!path.completedAt} />
          {path.sourceType === "remedial" ? (
            <RemedialChip />
          ) : (
            <span className="text-xs font-medium text-slate-500">{SOURCE_TYPE_LABELS[path.sourceType]}</span>
          )}
        </div>
        <h2 title={path.title} className="text-base font-bold text-on-surface line-clamp-2 break-words group-hover:text-primary transition-colors">
          {path.title}
        </h2>
        <p className="text-xs font-medium text-slate-500">{dayLabel}</p>
        {today && hasCounts ? (
          today.state === "after" ? (
            (today.dueCount ?? 0) + (today.behindCount ?? 0) > 0 && (
              <p className="text-xs font-medium text-slate-500">
                Ôn duy trì: {today.dueCount ?? 0} thẻ đến hạn
                {(today.behindCount ?? 0) > 0 && ` · còn ${today.behindCount} thẻ chưa học`}
              </p>
            )
          ) : today.state === "during" ? (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              <span>Hôm nay</span>
              <CountChip kind="due" count={today.dueCount ?? 0} />
              <CountChip kind="new" count={today.newCount ?? 0} />
              {(today.behindCount ?? 0) > 0 && <CountChip kind="behind" count={today.behindCount ?? 0} />}
            </div>
          ) : today.state === "rest" && (today.dueCount ?? 0) > 0 ? (
            <p className="text-xs font-medium text-slate-500">Nghỉ theo lịch · ôn {today.dueCount} nếu muốn</p>
          ) : null
        ) : (
          today?.state === "during" && (
            <p className="text-xs font-semibold text-blue-600">Hôm nay: {todayCardCount(today.tasks ?? [])} thẻ</p>
          )
        )}
        {completion && completion.total > 0 && (
          <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
              <span>Đã học {completion.learnedPct}%</span>
              <span title="Thẻ có khoảng ôn từ 21 ngày trở lên">{completion.mastered} đã thuộc</span>
            </div>
            <ProgressBar pct={completion.learnedPct} label={`Đã học ${path.title}`} tone="primary" />
          </div>
        )}
      </Link>
      {!isPathProcessing(path.status) && (
        <button
          type="button"
          onClick={() => onDelete(path)}
          className="absolute top-3 right-3 p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer sm:opacity-0 sm:group-hover/card:opacity-100 sm:group-focus-within/card:opacity-100 focus-visible:opacity-100"
          title="Xoá lộ trình này"
          aria-label={`Xoá ${path.title}`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">delete</span>
        </button>
      )}
    </li>
  );
};

export const LearningPathCardSkeleton: React.FC = () => (
  <li className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs flex flex-col justify-between gap-3 animate-pulse" aria-hidden="true">
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="h-5 w-20 rounded-full bg-slate-200" />
        <div className="h-4 w-16 rounded bg-slate-100" />
      </div>
      <div className="space-y-1.5">
        <div className="h-5 w-4/5 rounded bg-slate-200" />
        <div className="h-3.5 w-1/3 rounded bg-slate-100" />
      </div>
      <div className="h-4 w-3/5 rounded bg-slate-100" />
    </div>
    <div className="pt-3 border-t border-slate-100 space-y-2">
      <div className="flex items-center justify-between">
        <div className="h-3 w-20 rounded bg-slate-100" />
        <div className="h-3 w-16 rounded bg-slate-100" />
      </div>
      <div className="w-full h-2 rounded-full bg-slate-100" />
    </div>
  </li>
);
