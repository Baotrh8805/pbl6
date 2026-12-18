import React from "react";
import type { LearningPathCompletion } from "@/types/api.types";
import { completionPhrase, formatShortDate } from "@/features/roadmap/roadmapUtils";
import { ProgressBar } from "./ProgressBar";

interface ProgressSummaryProps {
  completion: LearningPathCompletion;
  /** Số buổi học còn lại (kể cả hôm nay); null khi lộ trình đã kết thúc. */
  sessionsLeft: number | null;
  /** "YYYY-MM-DD" buổi học cuối. */
  endDate: string;
}

// Hai thước đo (LP-3): "đã học" = có ít nhất một lần chấm (thanh), "đã thuộc" = khoảng ôn ≥ 21 ngày (dòng phụ).
export const ProgressSummary: React.FC<ProgressSummaryProps> = ({ completion: c, sessionsLeft, endDate }) => (
  <section
    aria-labelledby="progress-heading"
    className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest border border-surface-container-high shadow-xs flex flex-col md:flex-row md:items-center gap-5"
  >
    <div className="flex-1 min-w-0 flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="progress-heading" className="text-base font-bold text-on-surface flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary">bar_chart</span>
          Tiến độ tổng thể
        </h2>
        <span className="text-right tabular-nums">
          <span className="block text-xl font-bold text-on-surface">{c.learnedPct}%</span>
          <span className="block text-xs text-on-surface-variant">{c.learned} / {c.total} thẻ</span>
        </span>
      </div>
      {/* Thanh đọc cả câu tóm tắt: trình đọc màn hình nhận hai thước đo + chương trong một lần dừng. */}
      <ProgressBar pct={c.learnedPct} label={`Thẻ đã học (có ít nhất một lần chấm) — ${completionPhrase(c)}`} tone="primary" />
      <p className="text-xs text-on-surface-variant tabular-nums">
        Đã thuộc {c.mastered} thẻ (khoảng ôn ≥ 21 ngày)
        {/* chaptersTotal chỉ đếm chương có bài kiểm tra tính được nên 0 vẫn có thể còn chương trong danh sách */}
        {c.chaptersTotal > 0 && `, ${c.chaptersPassed}/${c.chaptersTotal} chương đã qua kiểm tra`}
      </p>
    </div>

    {sessionsLeft != null && (
      <div className="md:w-72 shrink-0 flex items-center gap-3 p-4 rounded-xl bg-surface-container-low border border-surface-container-high">
        <span aria-hidden="true" className="w-9 h-9 shrink-0 rounded-full bg-emerald-500 text-white flex items-center justify-center">
          <span className="material-symbols-outlined text-[22px]">check</span>
        </span>
        <p className="text-sm text-on-surface-variant">
          <strong className="block text-base text-on-surface">Còn {sessionsLeft} buổi học</strong>
          để hoàn thành lộ trình (hết ngày {formatShortDate(endDate)})
        </p>
      </div>
    )}
  </section>
);
