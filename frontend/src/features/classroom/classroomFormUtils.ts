import { JLPT_LEVELS } from "@/lib/deckUtils";
import { WEEKDAYS } from "@/features/insights/remedialPreview";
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

/** Tính danh sách ngày học theo lịch tuần bắt đầu từ `startStr`. */
export function calculateScheduleDates(startStr: string, days: number[], count: number): (string | null)[] {
  if (!startStr || days.length === 0) return Array(count).fill(null);
  const res: (string | null)[] = [];
  const curr = new Date(startStr);
  let safety = 0;
  while (res.length < count && safety < 300) {
    safety++;
    if (days.includes(curr.getDay())) {
      res.push(curr.toISOString().split("T")[0]);
    }
    curr.setDate(curr.getDate() + 1);
  }
  return res;
}

/** Tổng số thẻ trong các bộ thẻ đã chọn. */
export function sumSelectedDeckCards(deckIds: string[], decks: Deck[]): number {
  return deckIds.reduce((sum, did) => {
    const d = decks.find((x) => x.id === did);
    return sum + (d?.cards?.length || 0);
  }, 0);
}
