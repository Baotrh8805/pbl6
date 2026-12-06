import React from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Deck, FolderNode } from "@/types/api.types";
import { Button } from "@/components/ui/Button";
import { DeckCard } from "@/features/decks/components/DeckCard";
import { DeckGrid, DeckGridSkeleton } from "@/features/decks/components/DeckGrid";
import { calcDeckProgress } from "@/lib/deckUtils";
import type { Review } from "@/lib/srs";

export interface FolderDeckListProps {
  folder: FolderNode;
  decks: Deck[];
  reviews?: Record<string, Review>;
  newDeckIds?: ReadonlySet<string>;
  loading: boolean;
  isFiltered?: boolean;
  onAddExistingDeck: (folder: FolderNode) => void;
  onRemoveFromFolder: (deck: Deck) => void;
  onDeleteDeck: (deck: Deck) => void;
}

// Khu vực "Bộ thẻ trong thư mục này": dùng chung DeckCard chuẩn với trang Bộ thẻ của tôi.
export const FolderDeckList: React.FC<FolderDeckListProps> = ({
  folder,
  decks,
  reviews,
  newDeckIds,
  loading,
  isFiltered,
  onAddExistingDeck,
  onRemoveFromFolder,
  onDeleteDeck,
}) => {
  const navigate = useNavigate();
  // Thư mục người khác chia sẻ: chỉ xem & học, không thêm bộ thẻ
  const readOnly = folder.access === "viewer";

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center justify-between border-t border-surface-container-high/60 pt-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-outline flex items-center gap-1.5">
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
            style
          </span>
          Bộ thẻ trong thư mục này ({decks.length})
        </h2>
        {!readOnly && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAddExistingDeck(folder)}
              className="text-xs text-primary font-semibold hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                playlist_add
              </span>
              Thêm bộ thẻ có sẵn
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <DeckGridSkeleton count={3} />
      ) : decks.length === 0 && isFiltered ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Không tìm thấy bộ thẻ phù hợp với bộ lọc.
        </p>
      ) : decks.length === 0 ? (
        <div className="p-8 text-center rounded-2xl bg-surface-container-lowest border border-dashed border-surface-container-high flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-surface-container flex items-center justify-center text-outline">
            <span aria-hidden="true" className="material-symbols-outlined text-[30px]">
              library_books
            </span>
          </div>
          <div>
            <p className="font-semibold text-sm text-on-surface">
              Thư mục "{folder.title}" chưa có bộ thẻ nào.
            </p>
            {!readOnly && (
              <p className="text-xs text-on-surface-variant mt-0.5">
                Thêm bộ thẻ đã có của bạn hoặc sao chép các bộ thẻ chất lượng cao từ Thư viện.
              </p>
            )}
          </div>
          {!readOnly && (
            <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onAddExistingDeck(folder)}
                className="border-primary/40 text-primary cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                  playlist_add
                </span>
                Thêm bộ thẻ có sẵn
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate(`/decks/new?folderId=${encodeURIComponent(folder.id)}`)}
                className="cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                  add
                </span>
                Tạo bộ thẻ tại đây
              </Button>
              <Link
                to="/library"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-primary transition-colors"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                  auto_stories
                </span>
                Khám phá Thư viện
              </Link>
            </div>
          )}
        </div>
      ) : (
        <DeckGrid>
          {decks.map((deck) => (
            <DeckCard
              key={deck.id}
              deck={deck}
              isNew={newDeckIds?.has(deck.id)}
              progress={reviews ? calcDeckProgress(deck.cards, reviews) : undefined}
              folderId={folder.id}
              onRemoveFromFolder={onRemoveFromFolder}
              onDelete={onDeleteDeck}
            />
          ))}
        </DeckGrid>
      )}
    </div>
  );
};
