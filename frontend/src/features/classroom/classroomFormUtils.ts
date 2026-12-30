import { JLPT_LEVELS } from "@/lib/deckUtils";
import { WEEKDAYS, calculateDates } from "@/features/insights/remedialPreview";
import { collectSubtreeFolderIds } from "@/features/folders/components/folderTree";
import type { Deck, FolderNode } from "@/types/api.types";

export const CLASSROOM_JLPT_LEVELS = [...JLPT_LEVELS, "ALL"] as const;
export const CLASSROOM_FOLDER_OPTIONS = [
  { value: "ALL", label: "Tất cả thư mục", icon: "folder_open" },
  { value: "UNASSIGNED", label: "Chưa xếp thư mục" },
] as const;
export { WEEKDAYS };

export type DeckSortKey = "newest" | "oldest" | "cards_desc" | "cards_asc" | "title_asc";

export interface DeckFilterOptions {
  search: string;
  level: string;
  folder: string;
  sortBy: DeckSortKey;
}

/** Lọc và sắp xếp danh sách bộ thẻ dùng chung cho modal tạo/sửa lớp học. */
export function filterAndSortDecks(decks: Deck[], opts: DeckFilterOptions, folders: FolderNode[]): Deck[] {
  const q = opts.search.toLowerCase().trim();
  const branch = opts.folder === "ALL" || opts.folder === "UNASSIGNED" ? null : collectSubtreeFolderIds(folders, opts.folder);
  return decks
    .filter((d) => {
      const matchSearch = !q || d.title.toLowerCase().includes(q);
      const matchLevel = opts.level === "ALL" || d.level?.toUpperCase() === opts.level;
      const matchFolder =
        opts.folder === "ALL" ||
        (opts.folder === "UNASSIGNED" ? !d.folderId : Boolean(d.folderId && branch?.has(d.folderId)));
      return matchSearch && matchLevel && matchFolder;
    })
    .sort((a, b) => {
      if (opts.sortBy === "cards_desc") return (b.cards?.length || 0) - (a.cards?.length || 0);
      if (opts.sortBy === "cards_asc") return (a.cards?.length || 0) - (b.cards?.length || 0);
      if (opts.sortBy === "title_asc") return a.title.localeCompare(b.title);
      if (opts.sortBy === "oldest") return (a.createdAt || "").localeCompare(b.createdAt || "");
      return (b.createdAt || "").localeCompare(a.createdAt || "");
    });
}

/** Tính danh sách ngày học theo lịch tuần bắt đầu từ `startStr` (giờ địa phương); chưa chọn ngày nào thì giữ đủ `count` ô trống. */
export function calculateScheduleDates(startStr: string, days: number[], count: number): (string | null)[] {
  if (!startStr || days.length === 0) return Array(count).fill(null);
  return calculateDates(startStr, days, count);
}

/** Tổng số thẻ trong các bộ thẻ đã chọn. */
export function sumSelectedDeckCards(deckIds: string[], decks: Deck[]): number {
  return deckIds.reduce((sum, did) => {
    const d = decks.find((x) => x.id === did);
    return sum + (d?.cards?.length || 0);
  }, 0);
}

export interface SplitDeckDraft {
  tempId: string;
  title: string;
  description: string;
  level: string;
  cards: { term: string; reading: string; meaning: string; hanViet?: string; level?: string }[];
}

export const isTempDeckId = (id: string) =>
  id.startsWith("temp-ai-deck-") || id.startsWith("temp-split-deck-");

/**
 * Chia đều toàn bộ thẻ từ các bộ thẻ đã chọn thành từng bộ con cho mỗi buổi học,
 * thay vì gán nguyên cả danh sách bộ thẻ vào mỗi buổi.
 */
export function splitDecksEvenlyIntoLessons<T extends { title: string; deckIds?: string[] }>(
  selectedDeckIds: string[],
  myDecks: Deck[],
  lessons: T[],
  className: string,
  jlptLevel: string,
  autoRename: boolean
): { nextLessons: T[]; splitDecks: SplitDeckDraft[] } {
  const allCards = selectedDeckIds.flatMap((id) => {
    const deck = myDecks.find((d) => d.id === id);
    return (deck?.cards ?? []).map((c) => ({
      term: c.term,
      reading: c.reading ?? "",
      meaning: c.meaning,
      hanViet: c.hanViet ?? "",
      level: c.level ?? deck?.level ?? jlptLevel,
    }));
  });

  const n = lessons.length;
  if (n === 0 || allCards.length === 0) {
    return { nextLessons: lessons, splitDecks: [] };
  }

  const base = Math.floor(allCards.length / n);
  const rem = allCards.length % n;
  const stamp = Date.now();
  let offset = 0;
  const splitDecks: SplitDeckDraft[] = [];

  const nextLessons = lessons.map((l, i) => {
    const count = base + (i < rem ? 1 : 0);
    const chunk = allCards.slice(offset, offset + count);
    offset += count;
    if (chunk.length === 0) {
      return { ...l, deckIds: [] };
    }
    const tempId = `temp-split-deck-${stamp}-${i + 1}`;
    const deckTitle = `${className.trim() || "Lớp học"} - Buổi ${i + 1}`;
    splitDecks.push({
      tempId,
      title: deckTitle,
      level: jlptLevel,
      description: `Tự động chia từ ${selectedDeckIds.length} bộ thẻ (${chunk.length} thẻ)`,
      cards: chunk,
    });
    return {
      ...l,
      deckIds: [tempId],
      title: autoRename ? `Buổi ${i + 1}: ${deckTitle} (${chunk.length} thẻ)` : l.title,
    };
  });

  return { nextLessons, splitDecks };
}

/** Tạo thật các bộ thẻ nháp (AI hoặc chia đều) vào DB và trả về danh sách buổi học với ID thật. */
export async function materializeTempDecks<T extends { deckIds?: string[] }>(
  lessons: T[],
  tempDecks: SplitDeckDraft[],
  createDeckFn: (payload: {
    title: string;
    level: string;
    description?: string;
    visibility: "private" | "public";
    allowDuplicate?: boolean;
    cards: { term: string; reading: string | null; meaning: string; hanViet: string | null; level: string }[];
  }) => Promise<{ id: string }>
): Promise<T[]> {
  const tempToRealMap = new Map<string, string>();
  const resolved: T[] = [];

  for (const lesson of lessons) {
    const finalDeckIds: string[] = [];
    for (const did of lesson.deckIds || []) {
      if (isTempDeckId(did)) {
        if (!tempToRealMap.has(did)) {
          const draft = tempDecks.find((x) => x.tempId === did);
          if (draft && draft.cards.length > 0) {
            const created = await createDeckFn({
              title: draft.title,
              level: draft.level || "N5",
              description: draft.description,
              visibility: "private",
              allowDuplicate: true,
              cards: draft.cards.map((c) => ({
                term: c.term,
                reading: c.reading || null,
                meaning: c.meaning,
                hanViet: c.hanViet || null,
                level: draft.level || "N5",
              })),
            });
            tempToRealMap.set(did, created.id);
            finalDeckIds.push(created.id);
          }
        } else {
          finalDeckIds.push(tempToRealMap.get(did)!);
        }
      } else {
        finalDeckIds.push(did);
      }
    }
    resolved.push({ ...lesson, deckIds: finalDeckIds });
  }
  return resolved;
}
