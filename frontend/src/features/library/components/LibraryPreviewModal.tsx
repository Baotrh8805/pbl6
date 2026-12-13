import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { libraryStudyUrl } from "@/features/library/libraryParams";
import { fetchDeck } from "@/services/deckService";
import type { LibraryDeck, LibraryRating } from "@/types/api.types";
import { useAsync } from "@/lib/useAsync";
import { deckShareUrl } from "@/lib/deckUtils";
import { useCopyToClipboard } from "@/lib/clipboard";
import { DeckPreviewModal } from "@/features/decks/components/DeckPreviewModal";
import { DeckRatings } from "@/features/decks/components/DeckRatings";
import { formatRatingAverage } from "@/lib/ratingUtils";
import { ReportDeckModal } from "./ReportDeckModal";
import { useReportedByMe } from "../useReportedByMe";
import { saveActionOf } from "../librarySave";

interface LibraryPreviewModalProps {
  deck: LibraryDeck;
  onClose: () => void;
  onSave: (deck: LibraryDeck) => void;
  onRated: (deckId: string, rating: LibraryRating) => void;
}

// Xem trước bộ thẻ Thư viện: thẻ tải từ API khi mở, kèm đánh giá (sao + bình luận).
export const LibraryPreviewModal: React.FC<LibraryPreviewModalProps> = ({ deck, onClose, onSave, onRated }) => {
  const { data, error, loading } = useAsync(() => fetchDeck(deck.id), [deck.id]);
  const { search } = useLocation();
  const [reportOpen, setReportOpen] = useState(false);
  const [reported, markReported] = useReportedByMe(deck.id, !deck.mine);
  // Bộ thẻ Thư viện luôn công khai -> ai có tài khoản mở liên kết đều xem được (D2).
  const { copied, copy } = useCopyToClipboard();
  // Cả hai cách chép đều hỏng (không Clipboard API, execCommand từ chối) thì phải nói ra,
  // kèm chính liên kết để người dùng bôi đen chép tay vì trong modal không có chỗ nào hiện nó.
  const [copyError, setCopyError] = useState(false);
  const shareLink = deckShareUrl(window.location.origin, deck.id);
  const handleCopyLink = async () => {
    const ok = await copy(shareLink);
    setCopyError(!ok);
  };
  return (
    <>
    <DeckPreviewModal
      isOpen
      onClose={onClose}
      deckId={deck.id}
      studyHref={libraryStudyUrl(deck.id, search)}
      title={deck.title}
      level={deck.level}
      description={deck.description ?? undefined}
      cards={data?.cards ?? []}
      loading={loading}
      error={error}
      onSaveToFolder={() => onSave(deck)}
      savedHref={(() => {
        const action = saveActionOf(deck);
        return action.kind === "open" ? action.href : null;
      })()}
      headerMeta={
        <div className="flex flex-col items-end gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {deck.ratingsCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200/70 text-amber-800 text-xs font-semibold tabular-nums">
                <span aria-hidden="true" className="material-symbols-outlined text-[15px] text-amber-500">star</span>
                {formatRatingAverage(deck.rating)}
              </span>
            )}
            <button
              type="button"
              onClick={handleCopyLink}
              title="Sao chép liên kết tới bộ thẻ này"
              className="inline-flex items-center gap-1.5 min-h-8 px-2.5 rounded-lg border border-surface-container-high bg-surface-container-lowest hover:bg-surface-container text-xs font-medium text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[15px]">
                {copied ? "check" : "link"}
              </span>
              {copied ? "Đã chép" : "Sao chép link"}
            </button>
            {!deck.mine && (
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                disabled={reported}
                title={reported ? "Bạn đã báo cáo bộ thẻ này" : "Báo cáo bộ thẻ vi phạm"}
                className="inline-flex items-center gap-1.5 min-h-8 px-2.5 rounded-lg border border-surface-container-high bg-surface-container-lowest hover:bg-rose-50 hover:border-rose-200 text-xs font-medium text-on-surface-variant hover:text-error disabled:opacity-60 disabled:hover:bg-surface-container-lowest disabled:hover:text-on-surface-variant transition-colors cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[15px]">flag</span>
                {reported ? "Đã báo cáo" : "Báo cáo"}
              </button>
            )}
          </div>
          {/* Vùng thông báo cho trình đọc màn hình: nút đổi chữ nhưng không tự được đọc lại */}
          <p aria-live="polite" className="sr-only">
            {copied ? "Đã chép liên kết" : ""}
          </p>
          {copyError && (
            <p role="alert" className="text-xs text-error font-medium break-all">
              Không thể sao chép tự động. Hãy chọn và chép thủ công:{" "}
              <span className="font-mono font-normal select-all">{shareLink}</span>
            </p>
          )}
        </div>
      }
      ratingsTab={{
        label: `Đánh giá (${deck.ratingsCount})`,
        content: <DeckRatings deckId={deck.id} isOwner={deck.mine} onChanged={(r) => onRated(deck.id, r)} />,
      }}
    />
    <ReportDeckModal deckId={deck.id} isOpen={reportOpen} onClose={() => setReportOpen(false)} onReported={markReported} />
    </>
  );
};
