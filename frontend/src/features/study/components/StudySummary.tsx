import React from "react";
import { formatSummaryMeaning } from "@/lib/cardContent";
import type { Card } from "@/types/api.types";
import { GRADES } from "@/features/study/grades";
import { formatDuration, type StudySummaryData } from "@/features/study/studyUtils";

interface StudySummaryProps {
    summary: StudySummaryData;
    cardsById: ReadonlyMap<string, Card>;
    /** Luyện lại các thẻ bấm "Lại" (chế độ Luyện, không đổi lịch ôn); không truyền thì ẩn nút. */
    onRetry?: (cardIds: string[]) => void;
    /** Phần điều hướng, gợi ý tiếp theo hiển thị cùng cột bên trái */
    children?: React.ReactNode;
    /** Nút hành động chính của bên trái (Quay lại / Về lớp học) và các link phụ đi kèm */
    leftAction?: React.ReactNode;
}

/** Màn tổng kết cuối phiên: thời gian, phân bố 4 mức, tỷ lệ ghi nhớ, thẻ hay quên + "Luyện lại". */
export const StudySummary: React.FC<StudySummaryProps> = ({ summary, cardsById, onRetry, children, leftAction }) => {
    const hardest = summary.hardest.filter((h) => cardsById.has(h.cardId));
    const rememberedCount = (summary.grades.good ?? 0) + (summary.grades.easy ?? 0);
    const retentionRate = summary.total > 0 ? Math.round((rememberedCount / summary.total) * 100) : 0;

    // 3 Thẻ thống kê cốt lõi
    const statsOverview = (
        <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 shadow-xs">
                <dt className="text-label-sm text-slate-500">Thời gian</dt>
                <dd className="font-title-md text-title-md font-semibold text-slate-800 mt-0.5">{formatDuration(summary.durationMs)}</dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 shadow-xs">
                <dt className="text-label-sm text-slate-500">Lượt chấm</dt>
                <dd className="font-title-md text-title-md font-semibold text-slate-800 tabular-nums mt-0.5">{summary.total}</dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 shadow-xs">
                <dt className="text-label-sm text-slate-500">Ghi nhớ</dt>
                <dd className="font-title-md text-title-md font-semibold text-emerald-600 tabular-nums mt-0.5">{retentionRate}%</dd>
            </div>
        </dl>
    );

    // Thanh phân bố 4 mức điểm
    const breakdownBar = summary.total > 0 && (
        <div className="flex flex-col gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-label-sm font-medium text-slate-600">Phân bố kết quả chấm điểm</span>
            <div aria-hidden="true" className="flex h-2.5 rounded-full overflow-hidden bg-slate-200 shadow-inner">
                {GRADES.map((g) =>
                    summary.grades[g.grade] > 0 ? (
                        <div
                            key={g.grade}
                            className={`${g.barClassName} transition-[flex-grow] duration-300`}
                            style={{ flexGrow: summary.grades[g.grade] }}
                            title={`${g.label}: ${summary.grades[g.grade]} thẻ`}
                        />
                    ) : null
                )}
            </div>
            <ul className="flex flex-wrap justify-between gap-x-2 gap-y-1 text-label-sm pt-0.5">
                {GRADES.map((g) => (
                    <li key={g.grade} className="inline-flex items-center gap-1.5 text-slate-600">
                        <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full ${g.dotClassName}`} />
                        <span>{g.label}</span>
                        <span className="font-semibold text-slate-900 tabular-nums">{summary.grades[g.grade]}</span>
                    </li>
                ))}
            </ul>
        </div>
    );

    // Khi có thẻ cần chú ý: Bố cục 2 cột (Cột trái: Kết quả & Gợi ý; Cột phải: Bảng từ vựng cuộn)
    // Hàng nút hành động đáy (Bottom Action Bar) đặt song song 2 nút cam & xanh thẳng hàng 100%
    if (hardest.length > 0) {
        return (
            <div className="w-full max-w-4xl flex flex-col gap-5 text-left">
                {/* Hàng 1: Khối nội dung 2 cột */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                    {/* Cột trái: Thống kê + Phân bổ + Gợi ý bộ thẻ */}
                    <div className="flex flex-col gap-3">
                        {statsOverview}
                        {breakdownBar}
                        {children}
                    </div>

                    {/* Cột phải: Danh sách thẻ cần chú ý */}
                    <section className="flex flex-col bg-slate-50/60 md:bg-transparent p-3 md:p-0 rounded-2xl border border-slate-200/60 md:border-0">
                        <h2 className="font-label-md text-label-md font-semibold text-slate-800 flex items-center justify-between px-0.5 shrink-0 mb-1.5">
                            <span className="flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[18px] text-rose-500" aria-hidden="true">
                                    error
                                </span>
                                Thẻ cần chú ý
                            </span>
                            <span className="text-label-sm font-medium text-slate-600 bg-white md:bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-full">
                                {hardest.length} thẻ
                            </span>
                        </h2>

                        {/* Khung cuộn từ vựng: max-h-[320px] cuộn mượt khi danh sách dài */}
                        <div className="max-h-[320px] rounded-xl border border-slate-200/80 bg-white shadow-xs overflow-hidden flex flex-col">
                            <ul className="flex flex-col divide-y divide-slate-100 overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-slate-300 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-slate-400 [&::-webkit-scrollbar-track]:bg-slate-50">
                                {hardest.map((h) => {
                                    const card = cardsById.get(h.cardId);
                                    if (!card) return null;
                                    const showReading = Boolean(card.reading && card.reading.trim() && card.reading.trim() !== card.term.trim());
                                    return (
                                        <li key={h.cardId} className="flex items-center gap-3 px-3.5 py-2 hover:bg-slate-50/80 transition-colors">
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
                                            <span className="text-slate-600 text-label-md truncate flex-1" title={formatSummaryMeaning(card.meaning)}>
                                                {formatSummaryMeaning(card.meaning)}
                                            </span>
                                            <span className="text-[12px] font-medium text-rose-700 bg-rose-50 border border-rose-200/60 px-2 py-0.5 rounded-full shrink-0">
                                                Lại ×{h.count}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    </section>
                </div>

                {/* Hàng 2: Hàng nút hành động đáy (Bottom Action Bar) - 2 nút cam & xanh luôn nằm trên cùng 1 hàng ngang song song */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-100 items-start">
                    {/* Nút xanh bên trái (Quay lại) */}
                    <div className="w-full">
                        {leftAction}
                    </div>

                    {/* Nút cam bên phải (Luyện lại {N} thẻ này) */}
                    {onRetry && (
                        <div className="flex flex-col gap-2">
                            <button
                                type="button"
                                onClick={() => onRetry(hardest.map((h) => h.cardId))}
                                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-label-md font-semibold shadow-xs hover:shadow transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
                            >
                                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                                    replay
                                </span>
                                Luyện lại {hardest.length} thẻ này
                            </button>
                            <span className="text-center text-slate-500 text-label-md font-normal leading-normal">
                                (Chế độ luyện tập, không đổi lịch ôn)
                            </span>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    // Khi không có thẻ cần chú ý: Thu về 1 cột căn giữa
    return (
        <div className="w-full max-w-md flex flex-col gap-3 text-left mx-auto">
            {statsOverview}
            {breakdownBar}
            {children}
            {leftAction}
        </div>
    );
};
