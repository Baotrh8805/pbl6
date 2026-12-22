import { useMemo, useState } from "react";
import type { Deck, FolderNode } from "@/types/api.types";
import { filterAndSortDecks, type DeckFilterOptions } from "./classroomFormUtils";

const INITIAL_FILTER: DeckFilterOptions = { search: "", level: "ALL", folder: "ALL", sortBy: "newest" };

/** Bộ lọc bộ thẻ (tìm, cấp độ, thư mục, sắp xếp) cho modal tạo/sửa lớp học. */
export function useClassroomDeckFilter(decks: Deck[], folders: FolderNode[]) {
    const [filter, setFilter] = useState<DeckFilterOptions>(INITIAL_FILTER);
    const filtered = useMemo(() => filterAndSortDecks(decks, filter, folders), [decks, filter, folders]);
    return { filter, setFilter, filtered };
}
