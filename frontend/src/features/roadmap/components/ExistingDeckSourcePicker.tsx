import { useEffect, useId, useMemo, useState } from "react";
import { useAsync } from "@/lib/useAsync";
import { fetchDecks } from "@/services/deckService";
import { fetchFolders } from "@/services/folderService";
import { FolderFilterDropdown } from "@/features/folders/components/FolderFilterDropdown";
import { fetchFolderDecks } from "@/features/folders/folderDecks";
import { fieldClass } from "@/components/ui/formStyles";
import type { Deck } from "@/types/api.types";
import { filterExistingDecks, retainVisibleDeckSelection, toggleVisibleDeckSelection } from "../existingDeckSearch";

const PAGE_SIZE = 6;
const EMPTY_DECKS: Deck[] = [];

export const ExistingDeckSourcePicker = ({ mode, onChange }: { mode: "folder" | "decks"; onChange: (decks: Deck[]) => void }) => {
  const [folderId, setFolderId] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const folderPickerId = useId();

  const folders = useAsync(fetchFolders, []);
  const waitingForFolders = mode === "folder" && folders.loading;
  const source = useAsync(
    () => mode === "decks"
      ? fetchDecks()
      : folderId && !waitingForFolders
        ? fetchFolderDecks(folderId, folders.data ?? [])
        : Promise.resolve(EMPTY_DECKS),
    [mode, folderId, waitingForFolders]
  );
  const decks = source.data ?? EMPTY_DECKS;
  const visible = useMemo(() => filterExistingDecks(decks, query), [decks, query]);
  const selected = useMemo(
    () => visible.filter((deck) => (selectedIds ? selectedIds.has(deck.id) : mode === "folder")),
    [visible, selectedIds, mode]
  );

  useEffect(() => {
    onChange(selected);
  }, [selected, onChange]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedDecks = useMemo(
    () => visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [visible, safePage]
  );

  const selectedSet = new Set(selected.map((deck) => deck.id));
  const toggle = (id: string) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };
  const allVisibleSelected = visible.length > 0 && visible.every((deck) => selectedSet.has(deck.id));
  const search = (nextQuery: string) => {
    const nextVisible = filterExistingDecks(decks, nextQuery);
    const nextSelected = retainVisibleDeckSelection(selectedSet, nextVisible);
    setQuery(nextQuery);
    setPage(1);
    setSelectedIds(nextSelected);
    onChange(nextVisible.filter((deck) => nextSelected.has(deck.id)));
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5">
      {mode === "folder" && (
        <div className="space-y-1 text-xs font-semibold text-slate-700">
          <label htmlFor={folderPickerId} className="block">Thư mục nguồn</label>
          <FolderFilterDropdown
            id={folderPickerId}
            ariaLabel="Thư mục nguồn"
            value={folderId}
            folders={folders.data ?? []}
            beforeFolders={[{ value: "", label: "Chọn thư mục", icon: "folder_open" }]}
            onChange={(nextValue) => {
              setFolderId(nextValue);
              setSelectedIds(null);
              setPage(1);
              onChange([]);
            }}
            fieldClassName={fieldClass}
          />
        </div>
      )}

      {(source.error || folders.error) && (
        <p role="alert" className="text-sm text-error">
          {source.error || folders.error}
        </p>
      )}

      {source.loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 py-2" aria-busy="true" aria-label="Đang tải bộ thẻ">
          {Array.from({ length: PAGE_SIZE }).map((_, i) => (
            <div key={i} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <input
              type="search"
              aria-label="Tìm bộ thẻ nguồn"
              placeholder="Tìm theo tên bộ thẻ…"
              value={query}
              onChange={(e) => search(e.target.value)}
              className={`${fieldClass} flex-1`}
            />
          </div>

          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span role="status" aria-live="polite" className="font-semibold text-primary">
                {query.trim() ? `Tìm thấy ${visible.length}/${decks.length} bộ` : `${decks.length} bộ thẻ`}
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-600">
                Đã chọn <strong className="text-slate-900">{selected.length}</strong> bộ (
                {selected.reduce((sum, deck) => sum + deck.cards.length, 0)} thẻ)
              </span>
            </div>
            <button
              type="button"
              disabled={!visible.length}
              onClick={() => setSelectedIds(toggleVisibleDeckSelection(selectedSet, visible))}
              className="font-semibold text-primary hover:underline disabled:opacity-50 cursor-pointer shrink-0"
            >
              {allVisibleSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
              {query.trim() ? " (kết quả)" : ""}
            </button>
          </div>

          {pagedDecks.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {pagedDecks.map((deck) => {
                const isChecked = selectedSet.has(deck.id);
                return (
                  <label
                    key={deck.id}
                    className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-sm cursor-pointer transition-colors ${
                      isChecked
                        ? "border-blue-500 bg-blue-50/70 text-slate-900"
                        : "border-slate-200 bg-white hover:border-slate-300 text-slate-700"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggle(deck.id)}
                      className="shrink-0 accent-blue-600"
                    />
                    <span className="flex-1 min-w-0 truncate font-medium text-xs sm:text-sm" title={deck.title}>
                      {deck.title}
                    </span>
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0 tabular-nums">
                      {deck.cards.length} thẻ
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-6 text-center rounded-xl border border-dashed border-slate-200">
              {mode === "folder" && !folderId ? "Hãy chọn thư mục để xem các bộ thẻ." : "Không có bộ thẻ phù hợp."}
            </p>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs">
              <span className="text-slate-500 tabular-nums">
                Trang {safePage} / {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  ‹ Trước
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Sau ›
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
