import React from "react";
import { formatSummaryMeaning } from "@/lib/cardContent";
import type { Card } from "@/types/api.types";
import { formatDuration } from "@/features/study/studyUtils";

interface SwipeSummaryProps {
    round: number;
    durationMs: number;
    knownIds: readonly string[];
    unknownIds: readonly string[];
    cardsById: ReadonlyMap<string, Card>;
    onRetryUnknown: () => void;
    onRestartAll: () => void;
    onSwitchToDeep?: () => void;
    onSwitchToTable?: () => void;
    exitAction: React.ReactNode;
}

/**
 * Màn hình tổng kết riêng cho chế độ "Lướt thẻ" (không lưu tiến trình SRS):
 * Hiển thị số từ Thuộc rồi / Chưa thuộc và cho phép lặp lại các từ chưa thuộc cho tới khi nhớ hết.
 */
export const SwipeSummary: React.FC<SwipeSummaryProps> = ({
    round,
    durationMs,
    knownIds,
    unknownIds,
    cardsById,
    onRetryUnknown,
    onRestartAll,
    onSwitchToDeep,
    onSwitchToTable,
    exitAction,
}) => {
    const knownCount = knownIds.length;
    const unknownCount = unknownIds.length;
    const total = knownCount + unknownCount;
    const knownPct = total > 0 ? Math.round((knownCount / total) * 100) : 0;
    const switchMode = onSwitchToDeep ?? onSwitchToTable;

    const unknownCards = unknownIds
        .map((id) => cardsById.get(id))
        .filter((c): c is Card => Boolean(c));

    const statsOverview = (
        <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 shadow-xs">
                <dt className="text-label-sm text-slate-500">Thời gian</dt>
                <dd className="font-title-md text-title-md font-semibold text-slate-800 mt-0.5">
                    {formatDuration(durationMs)}
                </dd>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 shadow-xs">
                <dt className="text-label-sm text-emerald-700 font-medium">Thuộc rồi</dt>
                <dd className="font-title-md text-title-md font-bold text-emerald-700 tabular-nums mt-0.5">
                    {knownCount}
                </dd>
            </div>
            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80 shadow-xs">
                <dt className="text-label-sm text-rose-700 font-medium">Chưa thuộc</dt>
                <dd className="font-title-md text-title-md font-bold text-rose-700 tabular-nums mt-0.5">
                    {unknownCount}
                </dd>
            </div>
        </dl>
    );

    const progressBar = total > 0 && (
        <div className="flex flex-col gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-center justify-between text-label-sm">
                <span className="font-medium text-slate-600">Kết quả vòng {round}</span>
                <span className="font-bold text-emerald-700 tabular-nums">{knownPct}% đã thuộc</span>
            </div>
            <div aria-hidden="true" className="flex h-2.5 rounded-full overflow-hidden bg-slate-200 shadow-inner">
                {knownCount > 0 && (
                    <div
                        className="bg-emerald-500 transition-[flex-grow] duration-300"
                        style={{ flexGrow: knownCount }}
                        title={`Thuộc rồi: ${knownCount} thẻ`}
                    />
                )}
                {unknownCount > 0 && (
                    <div
                        className="bg-rose-500 transition-[flex-grow] duration-300"
                        style={{ flexGrow: unknownCount }}
                        title={`Chưa thuộc: ${unknownCount} thẻ`}
                    />
                )}
            </div>
            <p className="text-[11px] text-slate-500">
                Chế độ Lướt thẻ chỉ lưu tạm trong phiên hiện tại, không làm thay đổi lịch ôn tập.
            </p>
        </div>
    );

    const actions = (
        <div className="flex flex-col gap-2.5 w-full">
            {unknownCards.length > 0 && (
                <button
                    type="button"
                    onClick={onRetryUnknown}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-label-md font-bold shadow-xs hover:shadow transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
                >
                    <span aria-hidden="true" className="material-symbols-outlined text-[19px]">
                        replay
                    </span>
                    <span>Học lại {unknownCards.length} từ chưa thuộc</span>
                </button>
            )}

            <div className={`grid grid-cols-1 gap-2 ${switchMode ? "sm:grid-cols-2" : ""}`}>
                <button
                    type="button"
                    onClick={onRestartAll}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-label-md font-semibold transition-colors cursor-pointer"
                >
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                        restart_alt
                    </span>
                    <span>{switchMode ? "Lướt lại toàn bộ" : "Lướt lại các thẻ này"}</span>
                </button>
                {switchMode && (
                    <button
                        type="button"
                        onClick={switchMode}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-label-md font-semibold transition-colors cursor-pointer"
                    >
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                            {onSwitchToDeep ? "psychology" : "table_chart"}
                        </span>
                        <span>{onSwitchToDeep ? "Chuyển sang Học sâu" : "Chuyển sang Dạng bảng"}</span>
                    </button>
                )}
            </div>

            {exitAction}
        </div>
    );

    if (unknownCards.length > 0) {
        return (
            <div className="w-full max-w-4xl flex flex-col gap-5 text-left">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                    <div className="flex flex-col gap-3">
                        {statsOverview}
                        {progressBar}
                        {actions}
                    </div>

                    <section className="flex flex-col bg-slate-50/60 md:bg-transparent p-3 md:p-0 rounded-2xl border border-slate-200/60 md:border-0">
                        <h2 className="font-label-md text-label-md font-semibold text-slate-800 flex items-center justify-between px-0.5 shrink-0 mb-1.5">
                            <span className="flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[18px] text-rose-500" aria-hidden="true">
                                    error
                                </span>
                                Danh sách từ chưa thuộc
                            </span>
                            <span className="text-label-sm font-medium text-rose-700 bg-rose-50 border border-rose-200/80 px-2 py-0.5 rounded-full">
                                {unknownCards.length} thẻ
                            </span>
                        </h2>

                        <div className="max-h-[320px] rounded-xl border border-slate-200/80 bg-white shadow-xs overflow-hidden flex flex-col">
                            <ul className="flex flex-col divide-y divide-slate-100 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
                                {unknownCards.map((card) => {
                                    const showReading = Boolean(
                                        card.reading && card.reading.trim() && card.reading.trim() !== card.term.trim()
                                    );
                                    return (
                                        <li
                                            key={card.id}
                                            className="flex items-center gap-3 px-3.5 py-2 hover:bg-slate-50/80 transition-colors"
                                        >
                                            <div className="flex items-baseline gap-1.5 shrink-0 max-w-[48%]">
                                                <span lang="ja" className="font-semibold text-slate-900 text-base truncate">
                                                    {card.term}
                                                </span>
                                                {showReading && (
                                                    <span lang="ja" className="text-xs text-slate-500 font-normal shrink-0">
                                                        ({card.reading})
                                                    </span>
                                                )}
                                            </div>
                                            <span
                                                className="text-slate-600 text-label-md truncate flex-1"
                                                title={formatSummaryMeaning(card.meaning)}
                                            >
                                                {formatSummaryMeaning(card.meaning)}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    </section>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-md flex flex-col gap-3 text-left mx-auto">
            {statsOverview}
            {progressBar}
            {actions}
        </div>
    );
};
