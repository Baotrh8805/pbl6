import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchDecks } from "@/services/deckService";
import { fetchReviews } from "@/services/studyService";
import type { Review } from "@/lib/srs";
import { findNextDeckToStudy, type DeckSuggestion } from "../deckRecommendation";

const LEVEL_BADGES: Record<string, string> = {
    N5: "bg-blue-100 text-blue-900 border-blue-300",
    N4: "bg-emerald-100 text-emerald-900 border-emerald-300",
    N3: "bg-amber-100 text-amber-900 border-amber-300",
    N2: "bg-rose-100 text-rose-900 border-rose-300",
    N1: "bg-purple-100 text-purple-900 border-purple-300",
};

export interface NextDeckSuggestionProps {
    currentDeckId?: string;
    preferredLevel?: string;
    /** reviews dự phòng nếu không tải lại được từ server */
    fallbackReviews?: Record<string, Review>;
}

export const NextDeckSuggestion: React.FC<NextDeckSuggestionProps> = ({
    currentDeckId,
    preferredLevel,
    fallbackReviews = {},
}) => {
    const [loading, setLoading] = useState(true);
    const [suggestion, setSuggestion] = useState<DeckSuggestion | null>(null);

    useEffect(() => {
        let active = true;

        const loadSuggestion = async () => {
            try {
                setLoading(true);
                const [decks, freshReviews] = await Promise.all([
                    fetchDecks(),
                    fetchReviews().catch(() => fallbackReviews),
                ]);

                if (!active) return;
                const next = findNextDeckToStudy(decks, freshReviews, {
                    currentDeckId,
                    preferredLevel,
                });
                setSuggestion(next);
            } catch {
                if (active) setSuggestion(null);
            } finally {
                if (active) setLoading(false);
            }
        };

        void loadSuggestion();

        return () => {
            active = false;
        };
    }, [currentDeckId, preferredLevel, fallbackReviews]);

    if (loading) {
        return (
            <div className="w-full max-w-md p-4 rounded-2xl bg-white border border-slate-200/80 animate-pulse text-left shadow-2xs">
                <div className="flex items-center justify-between mb-3">
                    <div className="h-4 bg-slate-200 rounded w-24" />
                    <div className="h-4 bg-slate-100 rounded w-20" />
                </div>
                <div className="h-5 bg-slate-200 rounded w-3/4 mb-2" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
            </div>
        );
    }

    if (!suggestion) {
        return (
            <div className="w-full max-w-md p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200/70 text-emerald-800 text-sm flex items-center justify-center gap-2 shadow-2xs">
                <span className="material-symbols-outlined text-[20px] text-emerald-600" aria-hidden="true">
                    celebration
                </span>
                <span className="font-medium">
                    Tuyệt vời! Bạn đã hoàn thành tất cả bộ thẻ cần ôn hôm nay 🎉
                </span>
            </div>
        );
    }

    const { deck, dueCount, newCount, totalCards, reason } = suggestion;
    const badgeStyle = LEVEL_BADGES[deck.level] || "bg-slate-100 text-slate-700 border-slate-300";

    return (
        <div className="w-full max-w-md flex flex-col gap-1.5 text-left">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 px-1">
                <span className="material-symbols-outlined text-[16px] text-amber-500" aria-hidden="true">
                    auto_awesome
                </span>
                Gợi ý bộ thẻ ôn tiếp theo
            </span>

            <Link
                to={`/decks/${deck.id}/study`}
                className="group block bg-white hover:bg-slate-50/80 rounded-2xl border border-slate-200/90 hover:border-blue-400 p-4 shadow-xs hover:shadow-md transition-all"
            >
                <div className="flex items-center justify-between gap-2 mb-2">
                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${badgeStyle}`}>
                        {deck.level}
                    </span>

                    {reason === "due" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            <span className="material-symbols-outlined text-[14px]">schedule</span>
                            {dueCount} thẻ đến hạn
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                            <span className="material-symbols-outlined text-[14px]">school</span>
                            {newCount} thẻ mới
                        </span>
                    )}
                </div>

                <div className="mb-3">
                    <h3 className="font-semibold text-slate-900 group-hover:text-blue-600 transition-colors truncate text-sm">
                        {deck.title}
                    </h3>
                    {deck.description ? (
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                            {deck.description}
                        </p>
                    ) : (
                        <p className="text-xs text-slate-400 mt-0.5">
                            Tổng cộng {totalCards} thẻ
                        </p>
                    )}
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-blue-600 group-hover:text-blue-700">
                    <span>Ôn bộ thẻ này ngay</span>
                    <span className="inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                        Bắt đầu <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                    </span>
                </div>
            </Link>
        </div>
    );
};
