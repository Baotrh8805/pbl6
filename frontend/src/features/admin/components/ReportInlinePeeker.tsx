import React, { useState } from "react";
import { useAsync } from "@/lib/useAsync";
import { fetchAdminDeck } from "@/services/adminService";

interface ReportInlinePeekerProps {
  deckId: string;
}

export const ReportInlinePeeker: React.FC<ReportInlinePeekerProps> = ({ deckId }) => {
  const [retry, setRetry] = useState(0);
  const { data: deck, loading, error } = useAsync(() => fetchAdminDeck(deckId), [deckId, retry]);
  const cards = deck?.cards ?? [];
  const previewCards = cards.slice(0, 4);

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-surface-container-high bg-surface-container-low/30 p-3.5">
      <div className="flex items-center justify-between text-label-sm">
        <div className="flex items-center gap-1.5 font-semibold text-on-surface">
          <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary">
            visibility
          </span>
          <span>Xem nhanh học liệu ({cards.length} thẻ)</span>
        </div>
        {deck?.level && (
          <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed-variant">
            {deck.level}
          </span>
        )}
      </div>

      {loading && (
        <div className="flex flex-col gap-1.5 py-3 motion-safe:animate-pulse">
          <div className="h-8 bg-surface-container-high/60 rounded-lg w-full" />
          <div className="h-8 bg-surface-container-high/40 rounded-lg w-full" />
        </div>
      )}

      {error && (
        <div className="text-body-sm text-error bg-error/10 p-2.5 rounded-lg flex items-center justify-between">
          <span>Không tải được bản xem trước: {error}</span>
          <button
            type="button"
            onClick={() => setRetry((n) => n + 1)}
            disabled={loading}
            className="text-primary font-semibold underline cursor-pointer ml-2 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Thử lại
          </button>
        </div>
      )}

      {!loading && !error && cards.length === 0 && (
        <p className="text-body-sm text-on-surface-variant italic py-2 text-center">
          Bộ thẻ này hiện chưa có nội dung flashcard.
        </p>
      )}

      {!loading && !error && previewCards.length > 0 && (
        <div className="flex flex-col divide-y divide-surface-container-high/60 rounded-lg border border-surface-container-high bg-surface-container-lowest overflow-hidden">
          {previewCards.map((c, i) => (
            <div key={c.id ?? i} className="flex items-center justify-between gap-3 p-2 text-body-sm hover:bg-surface-container-low/40 transition-colors">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-mono text-outline text-[11px] w-4 shrink-0">#{i + 1}</span>
                <span lang="ja" className="font-japanese font-bold text-on-surface">
                  {c.term}
                </span>
                {c.reading && (
                  <span lang="ja" className="font-japanese text-on-surface-variant text-label-sm">
                    ({c.reading})
                  </span>
                )}
              </div>
              <div className="text-on-surface-variant text-label-sm truncate max-w-[240px] text-right">
                {c.meaning}
              </div>
            </div>
          ))}
          {cards.length > 4 && (
            <div className="p-1.5 text-center text-[11px] font-medium text-outline bg-surface-container-low/30">
              Và còn {(cards.length - 4).toLocaleString("vi-VN")} thẻ khác trong bộ…
            </div>
          )}
        </div>
      )}
    </div>
  );
};
