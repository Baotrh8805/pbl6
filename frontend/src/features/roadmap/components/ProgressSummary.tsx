import React from "react";
import { Button } from "@/components/ui/Button";
import type { LearningPath, LearningPathCompletion } from "@/types/api.types";
import { completionPhrase } from "@/features/roadmap/roadmapUtils";
import { ProgressBar } from "./ProgressBar";

interface ProgressSummaryProps {
  path: LearningPath;
  completion: LearningPathCompletion;
  busy: boolean;
  onComplete: () => void;
}

// Hai thước đo (LP-3): "đã học" = có ít nhất một lần chấm (thanh chính), "đã thuộc" = khoảng ôn ≥ 21 ngày (dòng phụ).
// Học hết thẻ -> mời bấm "Hoàn thành" (server không tự chốt khi chỉ đọc). Ngày, lịch học, cài đặt nằm ở header trang.
export const ProgressSummary: React.FC<ProgressSummaryProps> = ({ path, completion: c, busy, onComplete }) => {
  const canComplete = !path.completedAt && c.total > 0 && c.learnedPct >= 100;

  return (
    <section aria-labelledby="progress-heading" className="flex flex-col gap-2">
      <h2 id="progress-heading" className="sr-only">
        Tiến độ lộ trình
      </h2>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="text-title-md font-semibold text-on-surface tabular-nums">
          Đã học {c.learned}/{c.total} thẻ
          <span className="text-primary"> ({c.learnedPct}%)</span>
        </span>
        <span className="text-label-sm text-on-surface-variant tabular-nums">
          Đã thuộc {c.mastered} thẻ · khoảng ôn ≥ 21 ngày
          {/* chaptersTotal chỉ đếm chương có bài kiểm tra tính được nên 0 vẫn có thể còn chương trong danh sách */}
          {c.chaptersTotal > 0 && ` · ${c.chaptersPassed}/${c.chaptersTotal} chương đã qua kiểm tra`}
        </span>
      </div>
      {/* Thanh chính đọc cả câu tóm tắt: trình đọc màn hình nhận hai thước đo + chương trong một lần dừng. */}
      <ProgressBar pct={c.learnedPct} label={`Thẻ đã học (có ít nhất một lần chấm) — ${completionPhrase(c)}`} tone="primary" />

      {canComplete && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 mt-1 rounded-xl bg-secondary-container/30 border border-secondary/20">
          <p className="text-body-sm text-on-surface">
            Bạn đã học hết {c.total} thẻ của lộ trình. Chốt hoàn thành để ghi nhận thành quả.
          </p>
          <Button variant="secondary" size="sm" onClick={onComplete} disabled={busy} className="shrink-0">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">flag</span>
            Hoàn thành
          </Button>
        </div>
      )}
    </section>
  );
};
