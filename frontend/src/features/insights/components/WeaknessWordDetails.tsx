import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { CardContent } from "@/features/decks/components/CardContent";
import { Ruby } from "@/lib/ja";
import { useAsync } from "@/lib/useAsync";
import { fetchDeck } from "@/services/deckService";
import type { WeakCard } from "@/types/api.types";

export const WeaknessWordDetails = ({ card, onClose }: { card: WeakCard; onClose: () => void }) => {
  const [reload, setReload] = useState(0);
  const result = useAsync(async () => {
    const deck = await fetchDeck(card.deckId);
    const source = deck.cards.find(item => item.id === card.cardId);
    if (!source) throw new Error("Thẻ này không còn trong bộ thẻ nguồn.");
    return source;
  }, [card.deckId, card.cardId, reload]);
  const source = result.data;
  return <Modal isOpen onClose={onClose} title="Nội dung thẻ" icon="style" size="2xl" footer={<Button type="button" variant="outline" size="sm" onClick={onClose}>Đóng</Button>}>
    {result.loading ? <p role="status" className="py-6 text-center text-sm text-slate-500">Đang tải nội dung thẻ…</p>
      : result.error ? <div role="alert" className="space-y-3"><p className="text-sm text-error">{result.error}</p><Button type="button" variant="outline" size="sm" onClick={() => setReload(n => n + 1)}>Thử lại</Button></div>
      : source && <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="px-5 py-6 text-center sm:px-6">
          <div lang="ja" className="break-words pt-2 text-3xl font-bold leading-relaxed text-slate-900 sm:text-4xl"><Ruby term={source.term} reading={source.reading ?? undefined} segments={source.readingSegments} /></div>
          {source.reading && <p lang="ja" className="mt-2 text-base text-slate-500">{source.reading}</p>}
          {source.hanViet && <p className="mt-2 text-sm font-semibold text-tertiary">{source.hanViet}</p>}
        </div>
        <div className="border-t border-slate-100 bg-blue-50/40 px-5 py-5 break-words sm:px-6">
          <CardContent text={source.meaning} headClassName="text-lg font-semibold leading-relaxed text-slate-900" restClassName="mt-3 text-base font-normal leading-relaxed text-slate-700" />
        </div>
      </article>}
  </Modal>;
};
