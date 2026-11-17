import { useEffect, useMemo, useState } from "react";
import { useAsync } from "@/lib/useAsync";
import { fetchDecks } from "@/services/deckService";
import { fetchFolders } from "@/services/folderService";
import { flattenFolders } from "@/features/folders/components/folderTree";
import { fieldClass } from "@/components/ui/formStyles";
import type { Deck } from "@/types/api.types";
import { filterExistingDecks, retainVisibleDeckSelection, toggleVisibleDeckSelection } from "../existingDeckSearch";

export const ExistingDeckSourcePicker = ({ mode, onChange }: { mode: "folder" | "decks"; onChange: (decks: Deck[]) => void }) => {
  const [folderId, setFolderId] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);
  const [query, setQuery] = useState("");
  const folders = useAsync(fetchFolders, []);
  const source = useAsync(() => mode === "folder" && !folderId ? Promise.resolve([]) : fetchDecks(mode === "folder" ? folderId : null), [mode, folderId]);
  const decks = useMemo(() => (source.data ?? []).filter(deck => mode !== "folder" || deck.folderId === folderId), [source.data, mode, folderId]);
  const visible = useMemo(() => filterExistingDecks(decks, query), [decks, query]);
  const selected = useMemo(() => visible.filter(deck => selectedIds ? selectedIds.has(deck.id) : mode === "folder"), [visible, selectedIds, mode]);
  useEffect(() => { onChange(selected); }, [selected, onChange]);
  const selectedSet = new Set(selected.map(deck => deck.id));
  const toggle = (id: string) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelectedIds(next);
  };
  const allVisibleSelected = visible.length > 0 && visible.every(deck => selectedSet.has(deck.id));
  const search = (nextQuery: string) => {
    const nextVisible = filterExistingDecks(decks, nextQuery);
    const nextSelected = retainVisibleDeckSelection(selectedSet, nextVisible);
    setQuery(nextQuery);
    setSelectedIds(nextSelected);
    onChange(nextVisible.filter(deck => nextSelected.has(deck.id)));
  };
  return <div className="space-y-3 rounded-xl border border-slate-200 p-4">
    {mode === "folder" && <label className="block space-y-1.5 text-sm font-semibold">Thư mục nguồn
      <select value={folderId} onChange={e => { setFolderId(e.target.value); setSelectedIds(null); onChange([]); }} className={fieldClass}>
        <option value="">Chọn thư mục</option>
        {flattenFolders(folders.data ?? []).map(folder => <option key={folder.id} value={folder.id}>{folder.path}</option>)}
      </select></label>}
    {(source.error || folders.error) && <p role="alert" className="text-sm text-error">{source.error || folders.error}</p>}
    {source.loading ? <p role="status" className="text-sm text-slate-500">Đang tải bộ thẻ…</p> : <>
      <input type="search" aria-label="Tìm bộ thẻ nguồn" placeholder="Tìm theo tên bộ thẻ…" value={query} onChange={e => search(e.target.value)} className={fieldClass} />
      <p role="status" aria-live="polite" className="text-xs font-semibold text-primary">
        {query.trim() ? `Tìm thấy ${visible.length}/${decks.length} bộ cho “${query.trim()}”` : `${decks.length} bộ thẻ`}
      </p>
      <div className="flex justify-between gap-3 text-xs">
        <span>Đã chọn {selected.length} bộ · {selected.reduce((sum, deck) => sum + deck.cards.length, 0)} thẻ</span>
        <button type="button" disabled={!visible.length} onClick={() => setSelectedIds(toggleVisibleDeckSelection(selectedSet, visible))} className="font-semibold text-primary disabled:opacity-50">
          {allVisibleSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}{query.trim() ? " (kết quả)" : ""}
        </button>
      </div>
      <div className="max-h-64 overflow-y-auto space-y-2">
        {visible.map(deck => <label key={deck.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm cursor-pointer">
          <input type="checkbox" checked={selectedSet.has(deck.id)} onChange={() => toggle(deck.id)} />
          <span className="flex-1 min-w-0 break-words">{deck.title}</span><span className="text-xs text-slate-500 shrink-0">{deck.cards.length} thẻ</span>
        </label>)}
        {!visible.length && <p className="text-sm text-slate-500">{mode === "folder" && !folderId ? "Hãy chọn thư mục để xem các bộ thẻ." : "Không có bộ thẻ phù hợp."}</p>}
      </div>
    </>}
  </div>;
};
