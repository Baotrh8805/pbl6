import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useAsync } from "@/lib/useAsync";
import { fetchDictEntry, searchDictionary } from "@/services/dictionaryService";
import type { HanVietWordNode } from "@/types/api.types";
import type { DictEntry, DictKey } from "@/types/dictionary.types";
import { DictEntryView } from "./DictEntryView";

interface Props { word: HanVietWordNode; onClose: () => void }

/** The existing dictionary detail view, opened in place from vocabulary cards. */
const WordLookupModal: React.FC<Props> = ({ word, onClose }) => {
  const [entryKey, setEntryKey] = useState<DictKey | null>(() => /^w:\d+$|^w:jlpt:/.test(word.id) ? word.id : null);
  const [history, setHistory] = useState<DictKey[]>([]);
  const [edited, setEdited] = useState<DictEntry | null>(null);
  const [reload, setReload] = useState(0);
  const result = useAsync(async () => {
    let key = entryKey;
    if (!key) {
      const found = await searchDictionary(word.label, "ja", 0, 50);
      const normalize = (s: string) => s.normalize("NFKC").replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).trim();
      const exact = found.items.filter(item => normalize(item.headKanji || "") === normalize(word.label) || normalize(item.headKana || "") === normalize(word.label));
      const matchingReading = (exact.length ? exact : found.items).find(item => normalize(item.reading || item.headKana || "") === normalize(word.reading));
      key = matchingReading?.key ?? exact[0]?.key ?? null;
    }
    if (!key) throw new Error("Không tìm thấy mục từ phù hợp trong từ điển.");
    return fetchDictEntry(key, word.label);
  }, [entryKey, word.id, word.label, word.reading, reload]);
  const entry = result.data && edited?.key === result.data.key ? edited : result.data;
  const openEntry = (key: DictKey) => {
    if (entry?.key === key) return;
    if (entry) setHistory(current => [...current, entry.key]);
    setEntryKey(key);
  };
  return (
    <Modal isOpen onClose={onClose} title="Xem từ vựng" subtitle={word.label} icon="menu_book" size="4xl"
      footer={<>
        {history.length > 0 && <Button size="sm" variant="outline" onClick={() => { setEntryKey(history[history.length - 1]); setHistory(current => current.slice(0, -1)); }}>Quay lại từ trước</Button>}
        <Link onClick={onClose} to={entry ? `/dictionary?e=${encodeURIComponent(entry.key)}` : `/dictionary?q=${encodeURIComponent(word.label)}`} className="text-sm font-semibold text-primary hover:underline">Mở trang từ điển</Link>
        <Button size="sm" variant="outline" onClick={onClose}>Đóng</Button>
      </>}>
      {result.loading ? <p role="status" className="text-body-sm text-on-surface-variant">Đang tra từ điển…</p>
        : result.error ? <div role="alert" className="flex flex-col items-start gap-3"><p className="text-sm text-error">{result.error}</p><Button size="sm" variant="outline" onClick={() => setReload(value => value + 1)}>Thử lại</Button></div>
        : entry && <DictEntryView key={entry.key} entry={entry} onOpen={openEntry} onChange={setEdited} />}
    </Modal>
  );
};

export default WordLookupModal;
