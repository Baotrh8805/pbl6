import type { Deck } from "@/types/api.types";
import { isDue, type Review } from "@/lib/srs";

export interface DeckSuggestion {
    deck: Deck;
    dueCount: number;
    newCount: number;
    totalCards: number;
    reason: "due" | "new";
}

export interface RecommendationOptions {
    currentDeckId?: string;
    preferredLevel?: string;
    now?: Date;
}

/**
 * Tìm 1 bộ thẻ tốt nhất để gợi ý người dùng ôn tiếp sau khi xong phiên hiện tại.
 *
 * Tiêu chí sắp xếp:
 * 1. Nhóm 1: Có thẻ đến hạn (dueCount > 0):
 *    - Ưu tiên cùng cấp độ JLPT (nếu có preferredLevel)
 *    - Ưu tiên số thẻ đến hạn nhiều hơn (dueCount giảm dần)
 *    - Ưu tiên thời gian cập nhật gần nhất
 * 2. Nhóm 2: Không có bộ nào đến hạn nhưng có bộ có thẻ mới (newCount > 0):
 *    - Ưu tiên cùng cấp độ JLPT
 *    - Ưu tiên số thẻ mới nhiều hơn
 *    - Ưu tiên thời gian cập nhật gần nhất
 * 3. Không có bộ nào còn thẻ cần học/ôn -> null
 */
export function findNextDeckToStudy(
    decks: Deck[],
    reviews: Record<string, Review>,
    options: RecommendationOptions = {}
): DeckSuggestion | null {
    const { currentDeckId, preferredLevel, now = new Date() } = options;

    const candidates = decks.filter((d) => d.id !== currentDeckId && (d.cards?.length ?? 0) > 0);
    if (candidates.length === 0) return null;

    // Phân tích số thẻ đến hạn và thẻ mới cho từng bộ
    const analyzed = candidates.map((d) => {
        let dueCount = 0;
        let newCount = 0;
        for (const c of d.cards) {
            const r = reviews[c.id];
            if (r) {
                if (isDue(r, now)) dueCount++;
            } else {
                newCount++;
            }
        }
        return {
            deck: d,
            dueCount,
            newCount,
            totalCards: d.cards.length,
        };
    });

    // 1. Ưu tiên bộ có thẻ đến hạn
    const dueDecks = analyzed.filter((item) => item.dueCount > 0);
    if (dueDecks.length > 0) {
        dueDecks.sort((a, b) => {
            if (preferredLevel) {
                const aMatch = a.deck.level === preferredLevel ? 1 : 0;
                const bMatch = b.deck.level === preferredLevel ? 1 : 0;
                if (bMatch !== aMatch) return bMatch - aMatch;
            }
            if (b.dueCount !== a.dueCount) return b.dueCount - a.dueCount;
            const aTime = Date.parse(a.deck.updatedAt ?? a.deck.createdAt ?? "") || 0;
            const bTime = Date.parse(b.deck.updatedAt ?? b.deck.createdAt ?? "") || 0;
            return bTime - aTime;
        });

        const top = dueDecks[0];
        return {
            deck: top.deck,
            dueCount: top.dueCount,
            newCount: top.newCount,
            totalCards: top.totalCards,
            reason: "due",
        };
    }

    // 2. Không có bộ đến hạn -> Gợi ý bộ có thẻ mới chưa học
    const newDecks = analyzed.filter((item) => item.newCount > 0);
    if (newDecks.length > 0) {
        newDecks.sort((a, b) => {
            if (preferredLevel) {
                const aMatch = a.deck.level === preferredLevel ? 1 : 0;
                const bMatch = b.deck.level === preferredLevel ? 1 : 0;
                if (bMatch !== aMatch) return bMatch - aMatch;
            }
            if (b.newCount !== a.newCount) return b.newCount - a.newCount;
            const aTime = Date.parse(a.deck.updatedAt ?? a.deck.createdAt ?? "") || 0;
            const bTime = Date.parse(b.deck.updatedAt ?? b.deck.createdAt ?? "") || 0;
            return bTime - aTime;
        });

        const top = newDecks[0];
        return {
            deck: top.deck,
            dueCount: top.dueCount,
            newCount: top.newCount,
            totalCards: top.totalCards,
            reason: "new",
        };
    }

    return null;
}
