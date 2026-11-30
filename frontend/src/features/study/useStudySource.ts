import { computeSpacedRepetitionReviews, sessionCardToCard } from "@/features/roadmap/roadmapUtils";
import type { Review } from "@/lib/srs";
import { useAsync } from "@/lib/useAsync";
import { enrollDeck, fetchDeck } from "@/services/deckService";
import { fetchLearningPath, fetchPathPlacements, fetchSession } from "@/services/learningPathService";
import { fetchReviews } from "@/services/studyService";
import type { Card, Deck, SessionResponse } from "@/types/api.types";

export interface StudyData {
    /** Thẻ dùng được trong phiên: cả bộ thẻ, hoặc thẻ server trả cho phiên lộ trình (nhiều bộ, đã đủ nội dung). */
    cards: Card[];
    /** null ở chế độ phiên lộ trình. */
    deck: Deck | null;
    /** Rỗng ở chế độ phiên lộ trình: server đã gán mode từng thẻ. */
    reviews: Record<string, Review>;
    session: SessionResponse | null;
}

interface StudySessionRequest {
    pathId: string;
    kind: SessionResponse["kind"];
    chapterId?: string;
    day?: number;
}

export function useStudySource(deckId: string, sessionReq: StudySessionRequest | null, fetchKey: string) {
    return useAsync<StudyData>(async () => {
        if (sessionReq) {
            if (sessionReq.kind === "review") {
                let sessionCards: SessionResponse["cards"] = [];
                const savedKey = `path_review_${sessionReq.pathId}_day_${sessionReq.day ?? 1}`;
                try {
                    const raw = sessionStorage.getItem(savedKey);
                    if (raw) {
                        const saved: unknown = JSON.parse(raw);
                        if (Array.isArray(saved)) sessionCards = saved;
                    }
                } catch {}

                if (sessionCards.length === 0) {
                    try {
                        const [placements, p] = await Promise.all([
                            fetchPathPlacements(sessionReq.pathId),
                            fetchLearningPath(sessionReq.pathId),
                        ]);
                        const reviewsByDay = computeSpacedRepetitionReviews(
                            placements,
                            p.totalDays || 1,
                            p.chapters ?? []
                        );
                        const dayCards = reviewsByDay.get(sessionReq.day ?? 1) ?? [];
                        sessionCards = dayCards.map((c) => ({
                            cardId: c.cardId || "",
                            deckId: sessionReq.pathId,
                            chapterTitle: c.sourceChapterTitle,
                            term: c.term,
                            reading: c.reading || null,
                            readingSegments: null,
                            meaning: c.meaning,
                            hanViet: null,
                            level: null,
                            kind: "vocab",
                            mode: "due",
                        }));
                    } catch {}
                }

                const session: SessionResponse = {
                    kind: "review",
                    date: new Date().toISOString().split("T")[0],
                    dayIndex: sessionReq.day ?? 1,
                    state: "during",
                    counts: { new: 0, due: sessionCards.length, catchup: 0, total: sessionCards.length },
                    cards: sessionCards,
                };
                return { cards: session.cards.map(sessionCardToCard), deck: null, reviews: {}, session };
            }

            const session = await fetchSession(sessionReq.pathId, sessionReq.kind, sessionReq.chapterId);
            return { cards: session.cards.map(sessionCardToCard), deck: null, reviews: {}, session };
        }
        if (!deckId) throw new Error("Thiếu bộ thẻ hoặc phiên học.");
        const deck = await fetchDeck(deckId);
        // Tự động thêm lối tắt tham chiếu vào danh sách học (mục Cộng đồng) nếu là bộ thẻ công khai của người khác
        if (deck.access !== "owner") {
            enrollDeck(deckId).catch(() => {});
        }
        return { cards: deck.cards, deck, reviews: await fetchReviews(), session: null };
    }, [fetchKey]);
}
