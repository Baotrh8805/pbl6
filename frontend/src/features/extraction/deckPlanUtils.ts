import type { CardDto, ExtractionItem } from "../../types/api.types.ts";
import { hasItemMeaning, itemMeaning } from "./extractionUtils.ts";

export interface DraftCard extends CardDto {
  key: string;
  pos?: string | null;
  example?: string | null;
  exampleVi?: string | null;
}
export interface DraftDeck { key: string; title: string; cards: DraftCard[] }

export const extractionDraftCards = (items: ExtractionItem[]): DraftCard[] => items
  .filter(item => item.kind === "vocab" && item.selected && hasItemMeaning(item))
  .map(item => ({ key: item.id, term: item.term, reading: item.reading, meaning: itemMeaning(item),
    level: item.level, kind: item.kind, readingSegments: item.readingSegments, hanViet: item.hanViet,
    pos: item.pos, example: item.example, exampleVi: item.exampleVi }));

/** Xếp đầy bộ trước theo giới hạn, giữ ít nhất một thẻ cho mỗi bộ còn lại. */
export function splitDraftDecks(cards: DraftCard[], count: number, maxPerDeck: number, title: string): DraftDeck[] {
  if (!cards.length || !Number.isInteger(count) || count < 1 || count > Math.min(cards.length, 150)
    || !Number.isInteger(maxPerDeck) || maxPerDeck < 1 || maxPerDeck > 1000 || count * maxPerDeck < cards.length) return [];
  let offset = 0;
  return Array.from({ length: count }, (_, i) => {
    const remainingDecks = count - i - 1;
    const size = Math.min(maxPerDeck, cards.length - offset - remainingDecks);
    const group = cards.slice(offset, offset + size);
    offset += group.length;
    return { key: `deck-${i + 1}`, title: count === 1 ? title : `${title.slice(0, 185)} · Bộ ${i + 1}`, cards: group };
  });
}

/** Dùng chung việc đọc hai ô cấu hình và áp dụng, kể cả ô giới hạn đang để trống. */
export function applyDraftSplit(cards: DraftCard[], countText: string, sizeText: string, title: string):
  { decks: DraftDeck[]; error: null } | { decks: null; error: string } {
  const count = Number(countText.trim());
  // Không nhập giới hạn: dùng mức vừa đủ cho số bộ yêu cầu. Có nhập: ưu tiên xếp đầy theo mức đó.
  const maxPerDeck = sizeText.trim() === ""
    ? (Number.isInteger(count) && count > 0 ? Math.ceil(cards.length / count) : cards.length)
    : Number(sizeText.trim());
  if (!title.trim() || !Number.isInteger(count) || count < 1 || count > Math.min(cards.length, 150)
    || !Number.isInteger(maxPerDeck) || maxPerDeck < 1 || maxPerDeck > 1000) {
    return { decks: null, error: "Nhập tên và số nguyên dương hợp lệ: tối đa 150 bộ, mỗi bộ có ít nhất một từ." };
  }
  const minimumSize = Math.ceil(cards.length / count);
  if (maxPerDeck < minimumSize) {
    return { decks: null, error: `${cards.length} từ chưa đủ chỗ trong ${count} bộ × ${maxPerDeck} từ. Hãy nhập ít nhất ${minimumSize} từ mỗi bộ hoặc tăng số bộ.` };
  }
  return { decks: splitDraftDecks(cards, count, maxPerDeck, title.trim()), error: null };
}

export function moveDraftCard(decks: DraftDeck[], cardKey: string, source: string, target: string): DraftDeck[] {
  if (source === target || !decks.some(deck => deck.key === target)) return decks;
  const card = decks.find(deck => deck.key === source)?.cards.find(card => card.key === cardKey);
  if (!card) return decks;
  return decks.map(deck => deck.key === source ? { ...deck, cards: deck.cards.filter(c => c.key !== cardKey) }
    : deck.key === target ? { ...deck, cards: [...deck.cards, card] } : deck);
}

export function draftCardDto(card: DraftCard): CardDto & { pos?: string | null } {
  return { term: card.term.trim(), reading: card.reading?.trim() || null,
    meaning: [card.meaning.trim(), card.hanViet ? `Hán-Việt: ${card.hanViet}` : null, card.example, card.exampleVi]
      .filter(Boolean).join("\n").slice(0, 2000),
    level: card.level, kind: card.kind, readingSegments: card.readingSegments, hanViet: card.hanViet, pos: card.pos };
}
