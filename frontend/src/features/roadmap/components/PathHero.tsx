import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { LearningPath, LearningPathCompletion, LearningPathTodayState } from "@/types/api.types";
import {
  dateForDay,
  formatShortDate,
  sessionUrl,
  studyDaysLabel,
  tasksForDay,
  type TodayCounts,
} from "@/features/roadmap/roadmapUtils";
import { PathStatusChip, RemedialChip } from "./PathStatusChip";
import { ProgressBar } from "./ProgressBar";
import { CountChip } from "./CountChip";

interface PathHeroProps {
  path: LearningPath;
  completion: LearningPathCompletion;
  state: LearningPathTodayState;
  counts: TodayCounts;
  /** Số thẻ phiên hôm nay (todaySessionSize). */
  total: number;
  /** Dòng "Hôm nay" (todayHeading): nói rõ đang ở buổi nào / chưa bắt đầu / đã xong. */
  heading: string;
  busy: boolean;
  onComplete: () => void;
  onOpenSettings: () => void;
  onDelete: () => void;
}

const cta =
  "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary disabled:opacity-60";

// Khối đầu trang của lộ trình đang học: tên, khoảng ngày, tiến độ và đúng một việc chính nên làm bây giờ.
export const PathHero: React.FC<PathHeroProps> = ({
  path, completion: c, state, counts, total, heading, busy, onComplete, onOpenSettings, onDelete,
}) => {
  const endDate = dateForDay(path.startDate, Math.max(path.totalDays, 1), path.studyDays);
  const canComplete = !path.completedAt && c.total > 0 && c.learnedPct >= 100;
  const firstChapter = state === "before" ? tasksForDay(path.chapters ?? [], 1)[0]?.chapterId : undefined;

  let action: React.ReactNode = null;
  if (canComplete)
    action = (
      <button type="button" onClick={onComplete} disabled={busy} className={cta}>
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">flag</span>
        Hoàn thành lộ trình
      </button>
    );
  else if (total > 0)
    action = (
      <Link to={sessionUrl(path.id, "today")} className={cta}>
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">play_arrow</span>
        {c.learned > 0 ? "Tiếp tục học" : "Bắt đầu học"} ({total} thẻ)
      </Link>
    );
  else if (firstChapter)
    action = (
      <Link to={sessionUrl(path.id, "chapter", firstChapter)} className={cta}>
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">play_arrow</span>
        Học trước buổi 1
      </Link>
    );

  return (
    <header className="relative rounded-3xl bg-surface-container-lowest border border-surface-container-high shadow-sm">
      <div className="flex-1 min-w-0 p-5 sm:p-6 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <PathStatusChip status={path.status} completed={!!path.completedAt} />
            {path.sourceType === "remedial" && <RemedialChip />}
          </div>
          <PathMenu folderId={path.folderId} busy={busy} onOpenSettings={onOpenSettings} onDelete={onDelete} />
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="min-w-0 flex flex-col gap-1.5">
            <h1 className="text-2xl sm:text-[28px] leading-tight font-bold text-on-surface break-words">{path.title}</h1>
            <p className="text-sm text-on-surface-variant flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">calendar_month</span>
                {formatShortDate(path.startDate, true)} – {formatShortDate(endDate, true)}
              </span>
              <span>
                {studyDaysLabel(path.studyDays ?? "1111111")}
                {path.dailyCap != null && `, tối đa ${path.dailyCap} thẻ/ngày`}
              </span>
            </p>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>

        <div className="flex items-center gap-3">
          <ProgressBar pct={c.learnedPct} label={`Đã học ${c.learned}/${c.total} thẻ`} tone="primary" className="flex-1" />
          <span className="text-sm text-on-surface-variant tabular-nums shrink-0">
            <strong className="text-on-surface">{c.learned}</strong> / {c.total} thẻ
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-primary text-sm font-semibold tabular-nums shrink-0">
            {c.learnedPct}%
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-on-surface-variant">
          <span>{heading}</span>
          {total > 0 && (
            <span className="flex flex-wrap gap-1.5">
              {counts.dueCount > 0 && <CountChip kind="due" count={counts.dueCount} />}
              {counts.newCount > 0 && <CountChip kind="new" count={counts.newCount} />}
              {counts.behindCount > 0 && <CountChip kind="behind" count={counts.behindCount} />}
            </span>
          )}
        </div>
      </div>
    </header>
  );
};

interface PathMenuProps {
  folderId?: string | null;
  busy: boolean;
  onOpenSettings: () => void;
  onDelete: () => void;
}

const menuItem =
  "w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-surface-container focus:bg-surface-container focus:outline-none disabled:opacity-60";

// Thao tác phụ (ít dùng) gom vào "⋯" để đầu trang chỉ còn một nút chính.
const PathMenu: React.FC<PathMenuProps> = ({ folderId, busy, onOpenSettings, onDelete }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Thêm thao tác"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-10 h-9 rounded-xl border border-surface-container-high bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[22px]">more_horiz</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-1.5 z-20 w-52 py-1.5 rounded-xl bg-surface-container-lowest border border-surface-container-high shadow-lg">
          <button type="button" role="menuitem" className={`${menuItem} text-on-surface`} onClick={run(onOpenSettings)} disabled={busy}>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-on-surface-variant">tune</span>
            Cài đặt lộ trình
          </button>
          {folderId && (
            <Link role="menuitem" to={`/folders?folderId=${encodeURIComponent(folderId)}`} className={`${menuItem} text-on-surface`}>
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-on-surface-variant">folder</span>
              Mở thư mục bộ thẻ
            </Link>
          )}
          <button type="button" role="menuitem" className={`${menuItem} text-error`} onClick={run(onDelete)} disabled={busy}>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">delete</span>
            Xoá lộ trình
          </button>
        </div>
      )}
    </div>
  );
};
