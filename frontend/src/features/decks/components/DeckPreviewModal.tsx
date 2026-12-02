import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import type { CardDto } from "@/types/api.types";
import { CardContent } from "./CardContent";

export interface DeckPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  level: string;
  description?: string;
  cards: CardDto[];
  deckId?: string;
  onSaveToFolder?: () => void;
  /** Đã lưu bộ này (Thư viện): hiện "Đã lưu · Mở" tới bản đã lưu thay cho nút lưu. */
  savedHref?: string | null;
  /** Thẻ đang tải từ API / lỗi tải (xem trước bộ thẻ Thư viện). */
  loading?: boolean;
  error?: string;
  /** Thanh thông tin/tiện ích nhỏ gọn nằm cùng hàng tab (vd: sao chép liên kết, báo cáo). */
  headerMeta?: React.ReactNode;
  /** Tab đánh giá tách riêng để phần xem trước thẻ luôn hiển thị ngay đầu modal. */
  ratingsTab?: {
    label: string;
    content: React.ReactNode;
  };
}

export const DeckPreviewModal: React.FC<DeckPreviewModalProps> = ({
  isOpen,
  onClose,
  title,
  level,
  description,
  cards,
  deckId,
  onSaveToFolder,
  savedHref,
  loading,
  error,
  headerMeta,
  ratingsTab,
}) => {
  const [activeTab, setActiveTab] = useState<"cards" | "ratings">("cards");

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={
        <span className="flex items-center gap-2.5">
          <span className="px-2 py-0.5 rounded font-label-sm text-xs font-bold bg-[#FFF7ED] text-[#C2410C] shrink-0">
            {level}
          </span>
          <span className="line-clamp-1 text-base">{title}</span>
        </span>
      }
      subtitle={loading ? "Đang tải thẻ..." : `Xem trước ${cards.length} thẻ từ vựng`}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-surface-container text-on-surface text-sm hover:bg-surface-container-high transition-colors mr-auto cursor-pointer"
          >
            Đóng
          </button>
          {deckId && (
            <Link
              to={`/decks/${encodeURIComponent(deckId)}/study`}
              onClick={onClose}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors shadow-sm cursor-pointer"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                school
              </span>
              Học Trực Tiếp
            </Link>
          )}
          {savedHref ? (
            <Link
              to={savedHref}
              onClick={onClose}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors shadow-sm"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">bookmark_added</span>
              Đã lưu · Mở
            </Link>
          ) : onSaveToFolder && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSaveToFolder();
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-surface-container-high border border-outline-variant/60 text-on-surface text-sm font-semibold hover:bg-surface-container-highest transition-colors shadow-sm cursor-pointer"
              title="Tạo bản sao độc lập vào thư mục của bạn để tùy chỉnh riêng"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                file_copy
              </span>
              Tạo bản sao cá nhân
            </button>
          )}
        </>
      }
    >
      {(ratingsTab || headerMeta) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-surface-container-high pb-2.5">
          {ratingsTab ? (
            <div role="tablist" aria-label="Chế độ xem bộ thẻ" className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-container-low border border-surface-container-high">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "cards"}
                onClick={() => setActiveTab("cards")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === "cards"
                    ? "bg-surface-container-lowest text-primary shadow-xs"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">style</span>
                <span>Xem trước thẻ ({loading ? "…" : cards.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "ratings"}
                onClick={() => setActiveTab("ratings")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === "ratings"
                    ? "bg-surface-container-lowest text-primary shadow-xs"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">star</span>
                <span>{ratingsTab.label}</span>
              </button>
            </div>
          ) : (
            <div />
          )}

          {headerMeta && <div className="flex flex-wrap items-center gap-2">{headerMeta}</div>}
        </div>
      )}

      {activeTab === "ratings" && ratingsTab ? (
        <div role="tabpanel">{ratingsTab.content}</div>
      ) : loading ? (
        <PreviewSkeleton />
      ) : error ? (
        <p role="alert" className="py-12 text-center text-error">
          {error}
        </p>
      ) : (
        <PreviewBody description={description} cards={cards} />
      )}
    </Modal>
  );
};

const PreviewSkeleton: React.FC = () => (
  <div role="status" aria-busy="true" aria-label="Đang tải thẻ từ vựng" className="w-full flex flex-col items-center gap-4">
    <div className="w-full min-h-[220px] p-6 rounded-2xl bg-surface-container-lowest border border-surface-container-high flex flex-col justify-between">
      <div className="flex items-center justify-between">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-3.5 w-24" />
      </div>
      <div className="flex flex-col items-center gap-2.5 py-6">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-3 w-40 mt-1" />
      </div>
      <div className="flex justify-center">
        <Skeleton className="h-2.5 w-24" />
      </div>
    </div>
    <div className="flex items-center justify-between w-full pt-1">
      <Skeleton className="h-8 w-24 rounded-lg" />
      <Skeleton className="h-4 w-12" />
      <Skeleton className="h-8 w-24 rounded-lg" />
    </div>
    <span className="sr-only">Đang tải thẻ...</span>
  </div>
);

// Mount lại mỗi lần mở modal -> luôn bắt đầu từ thẻ đầu, mặt trước.
const PreviewBody: React.FC<{ description?: string; cards: CardDto[] }> = ({ description, cards }) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [viewMode, setViewMode] = useState<"flashcard" | "list">("flashcard");

  const currentCard = cards[currentIdx] || null;

  const handleNext = () => {
    setIsFlipped(false);
    setCurrentIdx((prev) => (prev < cards.length - 1 ? prev + 1 : 0));
  };

  const handlePrev = () => {
    setIsFlipped(false);
    setCurrentIdx((prev) => (prev > 0 ? prev - 1 : cards.length - 1));
  };

  const toggleFlip = () => setIsFlipped((prev) => !prev);

  return (
    <div className="flex flex-col items-center gap-3.5">
      {(description || cards.length > 0) && (
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          {description ? (
            <p className="text-xs text-on-surface-variant line-clamp-2 flex-1 min-w-[200px]">
              {description}
            </p>
          ) : (
            <span />
          )}

          {cards.length > 0 && (
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-surface-container-low border border-surface-container-high shrink-0">
              <button
                type="button"
                onClick={() => setViewMode("flashcard")}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  viewMode === "flashcard"
                    ? "bg-surface-container-lowest text-primary shadow-2xs"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[14px]">flip</span>
                Lật thẻ
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  viewMode === "list"
                    ? "bg-surface-container-lowest text-primary shadow-2xs"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[14px]">format_list_bulleted</span>
                Danh sách
              </button>
            </div>
          )}
        </div>
      )}

      {cards.length === 0 ? (
        <div className="py-12 text-center text-on-surface-variant">
          Chưa có thẻ từ vựng trong bộ thẻ này.
        </div>
      ) : viewMode === "list" ? (
        <ul className="w-full max-h-[300px] overflow-y-auto divide-y divide-surface-container-high rounded-2xl border border-surface-container-high bg-surface-container-lowest">
          {cards.map((card, i) => (
            <li
              key={card.id ?? `${card.term}-${i}`}
              className="flex items-start justify-between gap-4 px-4 py-3 text-left hover:bg-surface-container-low/60 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-xs font-mono text-outline tabular-nums">#{i + 1}</span>
                  <span className="font-kanji text-base font-bold text-primary">{card.term}</span>
                  {card.reading && (
                    <span className="text-xs text-on-surface-variant font-body">{card.reading}</span>
                  )}
                </div>
                <CardContent
                  text={card.meaning}
                  headClassName="text-sm font-medium text-on-surface mt-0.5"
                  restClassName="text-xs text-on-surface-variant mt-0.5 line-clamp-2"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setCurrentIdx(i);
                  setIsFlipped(false);
                  setViewMode("flashcard");
                }}
                className="shrink-0 text-[11px] font-semibold text-primary hover:underline cursor-pointer py-1"
              >
                Xem thẻ
              </button>
            </li>
          ))}
        </ul>
      ) : currentCard ? (
        <div className="w-full flex flex-col items-center gap-4">
          {/* Mặt thẻ chứa heading nên dùng div role="button" (không lồng block trong <button>) */}
          <div
            role="button"
            tabIndex={0}
            aria-pressed={isFlipped}
            onClick={toggleFlip}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggleFlip();
              }
            }}
            className="w-full min-h-[220px] p-6 rounded-2xl bg-gradient-to-b from-surface-container-lowest to-surface-container-low border border-surface-container-high shadow-md hover:shadow-lg transition-all cursor-pointer flex flex-col justify-between select-none relative group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <div className="flex items-center justify-between text-xs text-outline">
              <span className="font-label-sm font-semibold">
                Thẻ #{currentIdx + 1} / {cards.length}
              </span>
              <span className="flex items-center gap-1 text-primary group-hover:underline">
                <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                  sync
                </span>
                {isFlipped ? "Xem mặt trước" : "Lật xem nghĩa"}
              </span>
            </div>

            {!isFlipped ? (
              /* Mặt trước */
              <div className="text-center py-6">
                {currentCard.reading && (
                  <p className="text-xs text-on-surface-variant mb-1 font-body">
                    {currentCard.reading}
                  </p>
                )}
                <h2 className="text-3xl sm:text-4xl font-bold font-kanji text-primary tracking-wide">
                  {currentCard.term}
                </h2>
                <p className="text-[11px] text-outline mt-3">
                  (Nhấn vào thẻ để xem nghĩa & ví dụ)
                </p>
              </div>
            ) : (
              /* Mặt sau */
              <div className="text-center py-4 space-y-2.5">
                <h3>
                  <CardContent
                    text={currentCard.meaning}
                    headClassName="text-xl font-bold text-primary font-headline"
                    restClassName="text-xs font-normal text-on-surface-variant text-left mt-2 p-2.5 rounded-lg bg-surface-container/60"
                  />
                </h3>
                {currentCard.reading && (
                  <p className="text-xs text-on-surface-variant">
                    Đọc: <span className="font-medium">{currentCard.reading}</span>
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-center text-[10px] text-outline">
              Flashcard Hiyoko
            </div>
          </div>

          {/* Navigation controls */}
          <div className="flex items-center justify-between w-full pt-1">
            <button
              type="button"
              onClick={handlePrev}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high text-xs font-semibold transition-colors"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                chevron_left
              </span>
              Thẻ trước
            </button>
            <span className="text-xs text-on-surface-variant font-label-sm">
              {currentIdx + 1} / {cards.length}
            </span>
            <button
              type="button"
              onClick={handleNext}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high text-xs font-semibold transition-colors"
            >
              Thẻ tiếp
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                chevron_right
              </span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
