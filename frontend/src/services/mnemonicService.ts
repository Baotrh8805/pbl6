// Thẻ bộ thủ kèm nguồn mẹo nhớ (C4, hợp đồng đợt 2 §4): chỉ mẹo quản trị viên duyệt mới hiện cho mọi người. Response đi qua
// parse* (features/kanji/mnemonicUtils) vì là dữ liệu không đáng tin.
import { apiClient } from "./apiClient.ts";
import { parseRadicalCards } from "../lib/kanjiUtils.ts";
import { parseRadicalMnemonicSources } from "../features/kanji/mnemonicUtils.ts";
import type { RadicalCardsResponse } from "../types/api.types.ts";
import type { RadicalMnemonicSource } from "../types/learner.types.ts";

export interface RadicalCardsWithSources {
    cards: RadicalCardsResponse;
    /** Nguồn mẹo từng chữ, gồm cả "approved" (mẹo đã duyệt) mà RadicalCardsResponse không giữ. */
    sources: Record<string, RadicalMnemonicSource>;
}

/**
 * POST /nlp/radicals/cards {kanji (≤ 30 từ UI)}: thẻ bộ thủ + nhóm theo bộ, kèm nguồn mẹo: server đợt 2 trả mẹo APPROVED
 * (`mnemonicSource: "approved"`) nếu có, không thì câu mẫu. Không gọi Gemini ở đây (withMnemonic=false): mẹo AI mới
 * phải qua kiểm duyệt.
 */
export const fetchRadicalCardsWithSources = async (kanji: string[]): Promise<RadicalCardsWithSources> => {
    const raw: unknown = (await apiClient.post("/nlp/radicals/cards", { kanji, withMnemonic: false }, { timeout: 120_000, skipDataChanged: true })).data;
    return { cards: parseRadicalCards(raw), sources: parseRadicalMnemonicSources(raw) };
};
