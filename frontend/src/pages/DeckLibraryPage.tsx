import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { LibraryDeck, LibraryPage, LibraryRating } from "@/types/api.types";
import { fetchLibrary } from "@/services/libraryService";
import { useAsync } from "@/lib/useAsync";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { SaveToFolderModal } from "@/features/decks/components/SaveToFolderModal";
import { LibraryHeader, SaveSuccessToast } from "@/features/library/components/LibraryHeader";
import { LibraryFilterBar } from "@/features/library/components/LibraryFilterBar";
import { LibraryDeckGrid, LibraryDeckSkeletonGrid } from "@/features/library/components/LibraryDeckGrid";
import { LibraryPreviewModal } from "@/features/library/components/LibraryPreviewModal";
import {
  LIBRARY_DEFAULTS,
  LIBRARY_MEMORY_KEY,
  LIBRARY_PARAMS,
  libraryParamsToSearch,
  parseLibraryParams,
  type LibraryFilters,
} from "@/features/library/libraryParams";
import { useSearchMemory } from "@/lib/useSearchMemory";

const TOAST_DURATION_MS = 6000;
const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 300;

export const DeckLibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  // Bộ lọc nằm trên URL: Back quay lại bộ lọc trước, chia sẻ được link
  const restoring = useSearchMemory(LIBRARY_MEMORY_KEY, LIBRARY_PARAMS);

  const filters = parseLibraryParams(params);
  /** Đổi bộ lọc → về trang đầu (trừ khi đổi chính trang); push để Back quay lại, replace khi chỉ là gõ tìm kiếm. */
  const update = (patch: Partial<LibraryFilters>, replace = false) =>
    setParams(libraryParamsToSearch({ ...filters, page: 0, ...patch }), { replace });

  const filtersKey = libraryParamsToSearch(filters);
  const [typed, setTyped] = useState({ base: filtersKey, value: filters.q });
  const typing = typed.base === filtersKey || typed.value.trim() === filters.q.trim();
  const searchTerm = typing ? typed.value : filters.q;
  const debouncedSearch = useDebouncedValue(searchTerm.trim(), SEARCH_DEBOUNCE_MS);
  useEffect(() => {
    if (typing && debouncedSearch !== filters.q.trim()) {
      setParams(libraryParamsToSearch({ ...parseLibraryParams(params), q: debouncedSearch, page: 0 }), { replace: true });
    }
  }, [typing, debouncedSearch, filters.q, params, setParams]);

  // Tăng sau khi lưu bộ thẻ -> tải lại để lượt tải cập nhật
  const [reloadKey, setReloadKey] = useState(0);

  const { data, error, loading } = useAsync(
    () =>
      fetchLibrary({
        q: filters.q.trim(),
        level: filters.level,
        sort: filters.sort,
        page: filters.page,
        size: PAGE_SIZE,
      }),
    [filters.q.trim(), filters.level, filters.sort, filters.page, reloadKey]
  );

  const [lastPage, setLastPage] = useState<LibraryPage | undefined>();
  if (data && data !== lastPage) setLastPage(data);
  const view = data ?? lastPage;

  // Kết quả chấm sao áp lên dữ liệu đang hiển thị, không cần tải lại cả trang
  const [ratings, setRatings] = useState<Record<string, LibraryRating>>({});
  const withRating = (deck: LibraryDeck): LibraryDeck => ({ ...deck, ...ratings[deck.id] });

  // Modal & toast
  const [previewDeck, setPreviewDeck] = useState<LibraryDeck | null>(null);

  // Học xong bấm Thoát quay về /library?…&deck=<id> (libraryStudyUrl): mở lại chi tiết bộ thẻ đó rồi bỏ tham số khỏi URL.
  // shortcut: chỉ tìm trong trang kết quả vừa tải (bộ lọc giữ nguyên nên thường có), lệch trang thì không mở; cần thì thêm API lấy 1 bộ.
  const reopenId = params.get("deck");
  const reopenDeck = reopenId && data ? data.items.find((d) => d.id === reopenId) : undefined;
  if (reopenDeck && previewDeck?.id !== reopenDeck.id) setPreviewDeck(reopenDeck);
  useEffect(() => {
    if (!reopenId || !data) return;
    const next = new URLSearchParams(params);
    next.delete("deck");
    setParams(next, { replace: true });
  }, [reopenId, data, params, setParams]);
  const [savingDeck, setSavingDeck] = useState<LibraryDeck | null>(null);
  const [successToast, setSuccessToast] = useState<{
    message: string;
    folderId?: string | null;
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    []
  );

  const showToast = (toast: { message: string; folderId: string | null }) => {
    setSuccessToast(toast);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setSuccessToast(null);
    }, TOAST_DURATION_MS);
  };

  const handleSavedToFolder = (folderId: string | null) => {
    setReloadKey((n) => n + 1);
    showToast({ message: "Đã lưu bộ thẻ thành công vào tài khoản của bạn!", folderId });
  };

  const handleAlreadySaved = () => {
    setReloadKey((n) => n + 1);
    showToast({ message: "Bộ thẻ này đã có trong tài khoản của bạn.", folderId: null });
  };

  const resetFilters = () => {
    setTyped({ base: "", value: "" });
    setParams(libraryParamsToSearch(LIBRARY_DEFAULTS));
  };
  const page = filters.page;

  const totalPages = view ? Math.max(1, Math.ceil(view.total / PAGE_SIZE)) : 1;

  if (restoring) return null;

  return (
    <div className="flex flex-col w-full gap-space-md sm:gap-space-lg pb-space-xl">
      {successToast && (
        <SaveSuccessToast
          message={successToast.message}
          onOpenDecks={() =>
            navigate(
              successToast.folderId
                ? `/decks?folderId=${encodeURIComponent(successToast.folderId)}`
                : "/decks"
            )
          }
        />
      )}

      <LibraryHeader />

      <LibraryFilterBar
        searchTerm={searchTerm}
        onSearchChange={(value) => setTyped({ base: filtersKey, value })}
        selectedLevel={filters.level}
        onLevelChange={(level) => update({ level })}
        sortOption={filters.sort}
        onSortChange={(sort) => update({ sort })}
      />

      {error ? (
        <div
          role="alert"
          className="p-8 rounded-2xl bg-error/10 border border-error/20 flex flex-col items-center gap-3 text-center"
        >
          <p className="text-error font-semibold">Không tải được Thư viện: {error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((n) => n + 1)}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      ) : !view ? (
        <LibraryDeckSkeletonGrid />
      ) : (
        <div aria-busy={loading} className={`flex flex-col gap-space-lg transition-opacity ${loading ? "opacity-60" : ""}`}>
          <LibraryDeckGrid
            decks={view.items.map(withRating)}
            total={view.total}
            onPreview={setPreviewDeck}
            onSave={setSavingDeck}
            onResetFilters={resetFilters}
            onQuickFilter={(patch) => update(patch)}
          />
          {totalPages > 1 && (
            <nav aria-label="Phân trang" className="flex items-center justify-center gap-3 text-sm pt-2">
              <button
                type="button"
                disabled={page === 0 || loading}
                onClick={() => update({ page: page - 1 })}
                className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                ← Trang trước
              </button>
              <span className="text-on-surface-variant text-xs">
                Trang {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages || loading}
                onClick={() => update({ page: page + 1 })}
                className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                Trang sau →
              </button>
            </nav>
          )}
        </div>
      )}

      {previewDeck && (
        <LibraryPreviewModal
          deck={withRating(previewDeck)}
          onClose={() => setPreviewDeck(null)}
          onSave={setSavingDeck}
          onRated={(id, rating) => setRatings((prev) => ({ ...prev, [id]: rating }))}
        />
      )}

      {savingDeck && (
        <SaveToFolderModal
          isOpen={!!savingDeck}
          onClose={() => setSavingDeck(null)}
          deck={savingDeck}
          onSaved={handleSavedToFolder}
          onAlreadySaved={handleAlreadySaved}
        />
      )}
    </div>
  );
};

export default DeckLibraryPage;
