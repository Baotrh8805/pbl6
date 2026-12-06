import React from "react";
import { Button } from "@/components/ui/Button";
import { useAsync } from "@/lib/useAsync";
import { groupWordsByLevel } from "@/lib/hanVietUtils";
import { fetchKanjiDiagram } from "@/services/kanjiDiagramService";
import { HanVietWordList } from "@/features/hanviet/components/HanVietWordList";
import { toHanVietWord } from "../diagramWords";
import type { HanVietWordNode } from "@/types/api.types";
import type { KanjiDiagramResponse, KanjiDiagramWord } from "@/types/kanjiDiagram.types";

interface Props {
  data: KanjiDiagramResponse;
  kanji: string;
  selectedId: string | null;
  onSelect: (word: KanjiDiagramWord) => void;
  onAddWord: (word: HanVietWordNode) => void;
}

/** Full-size vocabulary below the diagram, using the same cards/actions as Hán–Việt. */
export const DiagramVocabulary: React.FC<Props> = ({ data, kanji, selectedId, onSelect, onAddWord }) => {
  const [reload, setReload] = React.useState(0);
  const needsFetch = kanji !== data.detail?.kanji;
  const related = useAsync(() => needsFetch ? fetchKanjiDiagram(kanji, "structure") : Promise.resolve(null), [kanji, needsFetch], reload);
  const words = (needsFetch ? related.data?.detail : data.detail)?.compounds ?? [];
  const nodes = words.map(toHanVietWord);
  const buckets = groupWordsByLevel({ query: kanji, nodes, edges: [] });
  return (
    <section aria-label={`Từ vựng của chữ ${kanji}`} className="flex flex-col gap-space-md">
      <h2 className="font-title-md text-title-md font-bold text-on-surface">
        Từ ghép theo cấp
        <span className="ml-2 text-label-sm font-medium text-outline">{words.length} từ của chữ <span lang="ja" className="font-japanese">{kanji}</span></span>
      </h2>
      {needsFetch && related.loading ? <p role="status" className="text-body-sm text-on-surface-variant">Đang tải từ vựng của chữ {kanji}…</p>
        : needsFetch && related.error ? <div role="alert" className="flex items-center gap-3 text-error text-body-sm"><p>{related.error}</p><Button size="sm" variant="outline" onClick={() => setReload(n => n + 1)}>Thử lại</Button></div>
        : buckets.length ? <HanVietWordList buckets={buckets} selectedId={selectedId} onSelect={id => { const word=words.find(w => toHanVietWord(w).id===id);if(word) onSelect(word); }} onAddWord={onAddWord} />
        : <p className="rounded-2xl border border-dashed border-surface-container-high bg-surface-container-lowest p-space-md text-body-sm text-on-surface-variant">Chưa có từ ghép trong dữ liệu cho chữ {kanji}.</p>}
    </section>
  );
};
