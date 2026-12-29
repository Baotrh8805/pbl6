import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { fieldClass, labelClass } from "@/components/ui/formStyles";
import { extractErrorMessage } from "@/services/apiClient";
import { createFolder, fetchFolders } from "@/services/folderService";
import { createDecksFromExtraction } from "@/services/extractionService";
import { useAsync } from "@/lib/useAsync";
import { JLPT_LEVELS } from "@/lib/deckUtils";
import { FolderFilterDropdown } from "@/features/folders/components/FolderFilterDropdown";
import { buildFolderMap } from "@/features/folders/components/folderTree";
import { ExpandableInput } from "@/features/insights/components/PreviewRemedialDeckModal";
import type { Deck, ExtractionItem, ExtractionJob } from "@/types/api.types";
import { defaultDeckLevel, defaultDeckTitle } from "../extractionUtils";
import { applyDraftSplit, draftCardDto, extractionDraftCards, moveDraftCard, splitDraftDecks, type DraftCard, type DraftDeck } from "../deckPlanUtils";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  job: ExtractionJob;
  items: ExtractionItem[];
  onCreated: (decks: Deck[]) => void;
}

export const CreateDecksModal: React.FC<Props> = ({ isOpen, onClose, ...props }) => {
  const formId = useId();
  const [saving, setSaving] = useState(false);
  const close = () => { if (!saving) onClose(); };
  return <Modal isOpen={isOpen} onClose={close} title="Chia & tạo bộ thẻ" icon="library_add" size="4xl"
    closeOnBackdrop={!saving}
    footer={<><Button type="button" variant="ghost" size="sm" onClick={close} disabled={saving}>Hủy</Button>
      <Button type="submit" form={formId} size="sm" isLoading={saving}>{saving ? "Đang tạo..." : "Tạo các bộ thẻ"}</Button></>}>
    <CreateDecksForm {...props} formId={formId} onSavingChange={setSaving} />
  </Modal>;
};

const CreateDecksForm: React.FC<Omit<Props, "isOpen" | "onClose"> & {
  formId: string; onSavingChange: (saving: boolean) => void;
}> = ({ formId, job, items, onSavingChange, onCreated }) => {
  const [folderAttempt, setFolderAttempt] = useState(0);
  const folderState = useAsync(fetchFolders, [folderAttempt]);
  const folderTree = folderState.data ?? [];
  const folderMap = buildFolderMap(folderTree);
  const title = defaultDeckTitle(job, "vocab").slice(0, 185);
  const [folderId, setFolderId] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderTitle, setNewFolderTitle] = useState("");
  const [creatingBusy, setCreatingBusy] = useState(false);
  const [folderCreateError, setFolderCreateError] = useState<string | null>(null);
  const [level, setLevel] = useState(() => defaultDeckLevel(job.stats, items.filter(i => i.selected),
    { kind: "vocab", levelFilter: job.options.levelFilter }) ?? job.options.userLevel);
  const [decks, setDecks] = useState(() => {
    const selected = extractionDraftCards(items);
    return splitDraftDecks(selected, Math.ceil(selected.length / 30), 30, title);
  });
  const [count, setCount] = useState(() => String(decks.length || 1));
  const [size, setSize] = useState("");
  const [splitPending, setSplitPending] = useState(false);
  const [splitError, setSplitError] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const cards = decks.flatMap(deck => deck.cards);
  const nonempty = decks.filter(deck => deck.cards.length);
  const applySplit = () => {
    const applied = applyDraftSplit(cards, count, size, title);
    setSplitError(applied.error);
    if (!applied.decks) return;
    setDecks(applied.decks.map((deck, index) => ({ ...deck, title: decks[index]?.title ?? deck.title })));
    setCount(String(applied.decks.length));
    setError(null);
    setSplitPending(false);
  };

  const handleCreateFolder = async () => {
    const trimmed = newFolderTitle.trim();
    if (!trimmed) {
      setFolderCreateError("Vui lòng nhập tên thư mục.");
      return;
    }
    setCreatingBusy(true);
    setFolderCreateError(null);
    try {
      const created = await createFolder({ title: trimmed, parentId: folderId || null });
      setFolderId(created.id);
      setFolderAttempt((n) => n + 1);
      setNewFolderTitle("");
      setCreatingFolder(false);
    } catch (err) {
      setFolderCreateError(extractErrorMessage(err));
    } finally {
      setCreatingBusy(false);
    }
  };

  const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (splitPending) { setError("Hãy bấm Áp dụng chia bộ để cập nhật danh sách trước khi tạo."); return; }
    if (!nonempty.length || nonempty.some(deck => !deck.title.trim())
      || cards.some(card => !card.term.trim() || !card.meaning.trim())) {
      setError("Mỗi bộ cần có tên; mỗi thẻ cần có từ vựng và nghĩa. Hãy sửa hoặc xóa thẻ còn trống.");
      return;
    }
    if (cards.length > 1000) { setError("Mỗi lần tạo tối đa 1.000 thẻ."); return; }
    setSaving(true);
    onSavingChange(true);
    setError(null);
    try {
      const created = await createDecksFromExtraction(job.id, {
        decks: nonempty.map(deck => ({ title: deck.title.trim(), level, folderId: folderId || null,
          cards: deck.cards.map(draftCardDto) })) });
      onCreated(created);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally { setSaving(false); onSavingChange(false); }
  };

  return <>
    <form id={formId} onSubmit={submit} className="space-y-5">
      {error && <p role="alert" className="p-3 rounded-xl bg-error/10 text-error text-sm">{error}</p>}
      <fieldset disabled={saving} className="space-y-4 disabled:opacity-60">
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-4">
          <p className="text-sm font-semibold text-blue-950">{cards.length} từ vựng · {nonempty.length} bộ thẻ</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={`${formId}-folder`} className={labelClass}>Thư mục</label>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingFolder((v) => !v);
                    setFolderCreateError(null);
                  }}
                  disabled={saving || creatingBusy}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer disabled:opacity-50"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[15px]">
                    {creatingFolder ? "close" : "create_new_folder"}
                  </span>
                  <span>{creatingFolder ? "Đóng" : "Tạo mới"}</span>
                </button>
              </div>
              <FolderFilterDropdown
                id={`${formId}-folder`}
                ariaLabel="Thư mục"
                fieldClassName="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                folders={folderTree}
                beforeFolders={[{ value: "", label: "Ngoài thư mục (gốc)", icon: "folder_open" }]}
                value={folderId}
                onChange={(nextValue) => setFolderId(nextValue)}
                disabled={saving || creatingBusy}
              />
              {creatingFolder && (
                <div className="mt-2 rounded-xl border border-blue-200 bg-white p-2.5 space-y-2 shadow-xs">
                  <p className="text-[11px] text-slate-500 truncate">
                    Tạo trong: <strong className="text-slate-700">{folderId ? (folderMap.get(folderId)?.path ?? "Thư mục đã chọn") : "Ngoài thư mục (gốc)"}</strong>
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newFolderTitle}
                      onChange={(e) => {
                        setNewFolderTitle(e.target.value);
                        if (folderCreateError) setFolderCreateError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleCreateFolder();
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          setCreatingFolder(false);
                          setFolderCreateError(null);
                        }
                      }}
                      placeholder="Nhập tên thư mục mới..."
                      maxLength={120}
                      autoFocus
                      disabled={creatingBusy}
                      className={`${fieldClass} flex-1 min-w-0`}
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleCreateFolder()}
                      isLoading={creatingBusy}
                    >
                      Tạo
                    </Button>
                  </div>
                  {folderCreateError && <p role="alert" className="text-xs text-error">{folderCreateError}</p>}
                </div>
              )}
            </div>
            <label className="space-y-1.5"><span className={labelClass}>Cấp độ các bộ thẻ</span>
              <SelectDropdown value={level} onValueChange={(nextValue) => setLevel(nextValue)} className={fieldClass}>
                {JLPT_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </SelectDropdown></label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
            <label className="space-y-1.5"><span className={labelClass}>Số bộ thẻ muốn chia</span>
              <input type="number" min={1} max={Math.min(150, cards.length) || 1} step={1}
                value={count} onChange={e => { setCount(e.target.value); setSplitPending(true); }} className={fieldClass} /></label>
            <label className="space-y-1.5"><span className={labelClass}>Số từ tối đa mỗi bộ</span>
              <input type="number" min={1} max={1000} step={1} placeholder={String(cards.length)}
                value={size} onChange={e => { setSize(e.target.value); setSplitPending(true); }} className={fieldClass} /></label>
            <Button type="button" variant="outline" onClick={applySplit} disabled={!cards.length}>Áp dụng chia bộ</Button>
          </div>
          {splitError && <p role="alert" className="text-sm text-error">{splitError}</p>}
        </div>
        {folderState.error && <p className="text-xs text-error">Không tải được thư mục: {folderState.error}</p>}
        {job.deckIds.length > 0 && <p className="text-xs text-on-surface-variant">Lượt quét này đã tạo {job.deckIds.length} bộ thẻ. Lần tạo này sẽ thêm các bộ mới.</p>}
        <div className="space-y-3">
          <h3 className="font-semibold text-sm">Danh sách bộ thẻ ({decks.length})</h3>
          {decks.map((deck, index) => <div key={deck.key} className="rounded-xl border border-purple-200 bg-purple-50/50 p-3.5 space-y-2">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
              <span className="text-xs font-bold text-purple-800 shrink-0">Bộ {index + 1}</span>
              <input aria-label={`Tên bộ ${index + 1}`} maxLength={200} required={deck.cards.length > 0} value={deck.title}
                onChange={e => setDecks(prev => prev.map(d => d.key === deck.key ? { ...d, title: e.target.value } : d))}
                className={`${fieldClass} flex-1 min-w-40`} />
              <span className="text-xs font-semibold text-purple-900 shrink-0">{deck.cards.length} từ</span>
              <Button type="button" size="sm" variant="outline" onClick={() => setPreviewKey(deck.key)}>Xem & chỉnh sửa</Button>
            </div>
            <p className="text-xs text-on-surface-variant truncate">{deck.cards.length
              ? deck.cards.slice(0, 8).map(card => card.term).join(" · ")
              : "Bộ trống sẽ không được tạo. Bạn có thể chuyển từ bộ khác sang đây."}</p>
          </div>)}
        </div>
      </fieldset>
    </form>
    {previewKey && <DeckPlanPreview decks={decks} deckKey={previewKey} onClose={() => setPreviewKey(null)}
      onSave={next => { setDecks(next); setPreviewKey(null); }} />}
  </>;
};

const DeckPlanPreview: React.FC<{ decks: DraftDeck[]; deckKey: string; onClose: () => void; onSave: (decks: DraftDeck[]) => void }>
  = ({ decks, deckKey, onClose, onSave }) => {
  const [drafts, setDrafts] = useState(() => decks.map(deck => ({ ...deck, cards: deck.cards.map(card => ({ ...card })) })));
  const [error, setError] = useState<string | null>(null);
  const deck = drafts.find(d => d.key === deckKey)!;
  const updateCard = (key: string, patch: Partial<DraftCard>) => setDrafts(prev => prev.map(d => d.key === deckKey
    ? { ...d, cards: d.cards.map(card => card.key === key ? { ...card, ...patch } : card) } : d));
  const save = () => {
    if (drafts.some(d => d.cards.length && !d.title.trim()) || drafts.flatMap(d => d.cards).some(c => !c.term.trim() || !c.meaning.trim())) {
      setError("Hãy nhập tên bộ thẻ, từ vựng và nghĩa hoặc xóa thẻ trống trước khi lưu."); return;
    }
    onSave(drafts);
  };
  return <Modal isOpen onClose={onClose} title="Xem & chỉnh sửa bộ thẻ" icon="edit_note" size="5xl"
    footer={<><Button type="button" variant="ghost" onClick={onClose}>Hủy</Button><Button type="button" onClick={save}>Lưu thay đổi</Button></>}>
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="rounded-xl border border-purple-200 bg-purple-50 p-4 space-y-2">
        <label className="block space-y-1.5"><span className={labelClass}>Tên bộ thẻ</span>
          <input maxLength={200} value={deck.title} onChange={e => setDrafts(prev => prev.map(d => d.key === deckKey
            ? { ...d, title: e.target.value } : d))} className={fieldClass} /></label>
        <p className="text-xs text-purple-800">{deck.cards.length} từ · Bấm vào ô để sửa. Dùng “Chuyển bộ” để di chuyển từ sang bộ khác.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm border-separate border-spacing-y-2">
          <thead><tr className="text-left text-xs text-on-surface-variant"><th className="p-2">STT</th><th className="p-2">Từ vựng</th>
            <th className="p-2">Cách đọc</th><th className="p-2 w-1/3">Nghĩa</th><th className="p-2">Chuyển bộ</th><th className="p-2">Xóa</th></tr></thead>
          <tbody>{deck.cards.map((card, index) => <tr key={card.key} className="bg-slate-50">
            <td className="p-2 text-xs text-slate-500">{index + 1}</td>
            <td className="p-2"><ExpandableInput value={card.term} label={`Từ vựng ${index + 1}`} isJapanese
              onChange={term => updateCard(card.key, { term, readingSegments: null })} /></td>
            <td className="p-2"><ExpandableInput value={card.reading || ""} label={`Cách đọc ${index + 1}`} isJapanese
              onChange={reading => updateCard(card.key, { reading, readingSegments: null })} /></td>
            <td className="p-2"><ExpandableInput value={card.meaning} label={`Nghĩa ${index + 1}`} multiline
              onChange={meaning => updateCard(card.key, { meaning })} expandWidthClass="w-[360px] -left-20" /></td>
            <td className="p-2"><SelectDropdown aria-label={`Chuyển ${card.term || "từ mới"} sang bộ khác`} value={deckKey}
              onValueChange={(nextValue) => setDrafts(prev => moveDraftCard(prev, card.key, deckKey, nextValue))}
              className="w-36 rounded-lg border border-purple-200 bg-white p-2 text-xs">
              {drafts.map((d, i) => <option key={d.key} value={d.key}>Bộ {i + 1}: {d.title}</option>)}
            </SelectDropdown></td>
            <td className="p-2"><button type="button" aria-label={`Xóa ${card.term || "từ mới"}`}
              onClick={() => setDrafts(prev => prev.map(d => d.key === deckKey ? { ...d, cards: d.cards.filter(c => c.key !== card.key) } : d))}
              className="text-error p-2 rounded-lg hover:bg-error/10">×</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!deck.cards.length && <p className="text-center text-sm text-on-surface-variant py-4">Bộ này chưa có thẻ.</p>}
      <Button type="button" variant="outline" onClick={() => setDrafts(prev => prev.map(d => d.key === deckKey
        ? { ...d, cards: [...d.cards, { key: crypto.randomUUID(), term: "", reading: "", meaning: "", kind: "vocab" }] } : d))}>Thêm từ mới</Button>
    </div>
  </Modal>;
};
