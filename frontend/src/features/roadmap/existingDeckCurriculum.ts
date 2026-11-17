import type { Deck, ExtractionItem } from "../../types/api.types.ts";

/** Dùng nội dung thẻ hiện có, giữ thứ tự và chia bộ lớn thành phần tối đa 500 từ. */
export function existingDeckCurriculum(decks: Deck[]) {
  const items: Array<ExtractionItem & { chapterNo: number }> = [];
  const chapters: { index: number; title: string; vocab: number; grammar: number }[] = [];
  for (const deck of decks) {
    const cards = deck.cards.filter(card => card.kind !== "grammar" && card.term.trim() && card.meaning.trim());
    for (let offset = 0; offset < cards.length; offset += 500) {
      const chunk = cards.slice(offset, offset + 500);
      const index = chapters.length + 1;
      chapters.push({ index, title: cards.length > 500 ? `${deck.title} · Phần ${offset / 500 + 1}` : deck.title,
        vocab: chunk.length, grammar: 0 });
      for (const card of chunk) items.push({ id: card.id, kind: "vocab", position: items.length + 1,
        term: card.term.trim(), surface: null, reading: card.reading, readingSegments: card.readingSegments ?? null,
        hanViet: card.hanViet ?? null, pos: null, meaningEn: null, meaningVi: card.meaning.trim(),
        level: card.level ?? null, levelConfidence: card.level ? 1 : 0, levelSources: [], frequency: 1,
        example: null, exampleVi: null, selected: true, chapterNo: index });
    }
  }
  if (chapters.length > 150) throw new Error("Nguồn đã chọn có quá nhiều thẻ. Hãy chọn ít bộ hơn (tối đa 150 phần, mỗi phần 500 từ).");
  return { items, stats: { chapters, chaptersDetected: chapters.length > 1 } };
}
