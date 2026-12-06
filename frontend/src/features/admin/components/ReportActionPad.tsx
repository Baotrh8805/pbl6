import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useAsync } from "@/lib/useAsync";
import { fetchAdminRatings, resolveReport, dismissReport } from "@/services/adminService";
import type { ContentReport, ReportAction } from "@/types/api.types";
import { reportDoneMessage, type ReportOutcome } from "@/features/admin/moderationUtils";
import { extractErrorMessage } from "@/services/apiClient";

interface ReportActionPadProps {
  report: ContentReport;
  onResolved: (text: string, outcome: ReportOutcome) => void;
}

const NOTE_TEMPLATES = [
  "Nội dung học liệu hợp lệ",
  "Chứa liên kết spam",
  "Ngôn từ không phù hợp",
  "Nội dung sao chép trái phép",
];

export const ReportActionPad: React.FC<ReportActionPadProps> = ({ report, onResolved }) => {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCommentPicker, setShowCommentPicker] = useState(false);
  const [selectedRatingId, setSelectedRatingId] = useState("");

  const ratings = useAsync(
    () => (showCommentPicker ? fetchAdminRatings({ deckId: report.deckId, size: 50 }) : Promise.resolve(null)),
    [report.deckId, showCommentPicker]
  );
  const comments = ratings.data?.items ?? [];
  const deckPrivate = report.deckVisibility === "private";

  const handleAction = async (outcome: ReportOutcome, action?: ReportAction, ratingId?: number) => {
    setBusy(true);
    setError(null);
    try {
      if (outcome === "DISMISS") {
        await dismissReport(report.id, { note: note.trim() || undefined });
      } else if (action) {
        await resolveReport(report.id, {
          action,
          note: note.trim() || undefined,
          ratingId,
        });
      }
      onResolved(reportDoneMessage(report, outcome), outcome);
    } catch (e) {
      setError(extractErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-surface-container-high bg-surface-container-low/40 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-outline">Quyết định kiểm duyệt trực tiếp</span>
        <div className="flex items-center gap-1.5 text-[11px] text-outline">
          <span>Phím 1: Bỏ qua</span>
          <span>,</span>
          <span>Phím 2: Duyệt</span>
          <span>,</span>
          <span>Phím 3: Gỡ</span>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-2.5 rounded-lg bg-error/10 border border-error/20 text-error text-body-sm">
          {error}
        </div>
      )}

      {/* Quick Note & Templates */}
      <div className="flex flex-col gap-1.5">
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú quyết định (không bắt buộc)…"
          maxLength={500}
          disabled={busy}
          className="w-full px-3 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-body-sm text-on-surface placeholder:text-outline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:border-primary"
        />
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-outline">Gợi ý nhanh:</span>
          {NOTE_TEMPLATES.map((tmpl) => (
            <button
              key={tmpl}
              type="button"
              disabled={busy}
              onClick={() => setNote(tmpl)}
              className="text-[11px] px-2 py-0.5 rounded-full border border-surface-container-high bg-surface-container hover:bg-surface-container-high text-on-surface-variant transition-colors cursor-pointer"
            >
              {tmpl}
            </button>
          ))}
        </div>
      </div>

      {/* Optional: Chọn bình luận vi phạm */}
      {showCommentPicker && (
        <div className="p-3 rounded-lg border border-surface-container-high bg-surface-container-lowest flex flex-col gap-2">
          <div className="flex items-center justify-between text-label-sm font-semibold text-on-surface">
            <span>Chọn bình luận vi phạm cần gỡ</span>
            <button
              type="button"
              onClick={() => setShowCommentPicker(false)}
              className="text-outline hover:text-on-surface text-[12px] cursor-pointer"
            >
              Đóng
            </button>
          </div>
          {ratings.loading ? (
            <p className="text-label-sm text-outline">Đang tải bình luận…</p>
          ) : comments.length === 0 ? (
            <p className="text-label-sm text-outline italic">Bộ thẻ này không có bình luận nào.</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <SelectDropdown
                value={selectedRatingId}
                onValueChange={(nextValue) => setSelectedRatingId(nextValue)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-body-sm"
              >
                <option value="">Chọn bình luận</option>
                {comments.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.userEmail} ({c.stars}★): {(c.comment ?? "").slice(0, 50)}
                  </option>
                ))}
              </SelectDropdown>
              <Button
                type="button"
                variant="danger"
                size="sm"
                disabled={!selectedRatingId || busy}
                isLoading={busy}
                onClick={() => handleAction("CLEAR_COMMENT", "CLEAR_COMMENT", Number(selectedRatingId))}
              >
                Xác nhận xoá bình luận đã chọn
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Primary 1-Click Action Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => handleAction("DISMISS")}
          className="border border-outline-variant justify-center text-on-surface hover:bg-surface-container"
        >
          <kbd className="mr-1 px-1 py-0.2 rounded bg-surface-container text-[10px] font-mono border border-surface-container-high">
            1
          </kbd>
          Bỏ qua
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => handleAction("NONE", "NONE")}
          className="justify-center"
        >
          <kbd className="mr-1 px-1 py-0.2 rounded bg-surface-container-lowest/80 text-[10px] font-mono border border-surface-container-high">
            2
          </kbd>
          Đã duyệt (Giữ nguyên)
        </Button>

        <Button
          type="button"
          variant="danger"
          size="sm"
          disabled={busy || deckPrivate}
          onClick={() => handleAction("UNPUBLISH_DECK", "UNPUBLISH_DECK")}
          title={deckPrivate ? "Bộ thẻ đã ở chế độ riêng tư" : "Chuyển bộ thẻ sang riêng tư"}
          className="justify-center"
        >
          <kbd className="mr-1 px-1 py-0.2 rounded bg-surface-container-lowest/80 text-[10px] font-mono border border-surface-container-high">
            3
          </kbd>
          Gỡ khỏi Thư viện
        </Button>
      </div>

      {!showCommentPicker && (
        <button
          type="button"
          onClick={() => setShowCommentPicker(true)}
          className="text-label-sm text-outline hover:text-primary underline text-left cursor-pointer w-fit whitespace-nowrap active:scale-[0.98] disabled:opacity-50"
        >
          Gỡ bình luận vi phạm
        </button>
      )}
    </div>
  );
};
