import type { Card, CardDto } from "@/types/api.types";

// Hàng thẻ trong trình soạn: thêm _key ổn định phía client để làm React key
// (hàng có thể thêm/xoá/chèn giữa). _key không bao giờ gửi lên API.
export type EditorCard = CardDto & { _key: string };

let keyCounter = 0;
const nextKey = () => `card-${++keyCounter}`;

export function createEmptyCard(): EditorCard {
  return { _key: nextKey(), term: "", reading: "", meaning: "" };
}

export function createEmptyCards(count: number): EditorCard[] {
  return Array.from({ length: count }, createEmptyCard);
}

/** Metadata của thẻ sinh từ bóc tách AI: chỉ pass-through (chưa có UI sửa) để PUT deck không xoá. */
function cardMeta(card: Card | CardDto): Pick<CardDto, "level" | "kind" | "readingSegments" | "hanViet"> {
  return {
    level: card.level ?? null,
    kind: card.kind,
    readingSegments: card.readingSegments ?? null,
    hanViet: card.hanViet ?? null,
  };
}

/** Thẻ đã lưu (từ API) hoặc thẻ nhập hàng loạt -> hàng soạn thảo. */
export function toEditorCard(card: Card | CardDto): EditorCard {
  return {
    _key: nextKey(),
    id: card.id,
    term: card.term,
    reading: card.reading || "",
    meaning: card.meaning,
    ...cardMeta(card),
  };
}

/**
 * Đảo 2 cột: cột trái (Thuật ngữ + Cách đọc) <-> cột phải (Nội dung).
 * Dòng đầu của nội dung thành Thuật ngữ; Thuật ngữ, Cách đọc và các dòng còn lại gộp thành nội dung mới.
 * Không mất chữ nào. Furigana từng đoạn gắn với thuật ngữ cũ nên bỏ.
 */
export function swapCardColumns(card: EditorCard): EditorCard {
  const [first = "", ...rest] = card.meaning.split("\n");
  const reading = card.reading?.trim() ?? "";
  const meaning = [card.term, reading, ...rest].filter((l) => l.trim().length > 0).join("\n");
  return { ...card, term: first.trim(), reading: "", meaning, readingSegments: null };
}

/** Bỏ _key, trim và loại hàng thiếu Thuật ngữ/Định nghĩa trước khi gửi API. */
export function toValidCardDtos(cards: EditorCard[]): CardDto[] {
  return cards
    .map((c) => ({
      id: c.id,
      term: c.term.trim(),
      reading: c.reading?.trim() || null,
      meaning: c.meaning.trim(),
      ...cardMeta(c),
    }))
    .filter((c) => c.term.length > 0 && c.meaning.length > 0);
}

/** Khoá gồm từ + cách đọc của mọi hàng: chỉ hai cột này ảnh hưởng gợi ý cấp độ, sửa nghĩa / ví dụ không đổi khoá. */
export function levelSourceKey(cards: Pick<CardDto, "term" | "reading">[]): string {
  return cards.map((c) => `${c.term}\u0000${c.reading ?? ""}`).join("\u0001");
}

export function parseLevelSourceKey(key: string): { term: string; reading: string }[] {
  return key.split("\u0001").map((row) => {
    const [term, reading = ""] = row.split("\u0000");
    return { term, reading };
  });
}
