import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { useAsync } from "@/lib/useAsync";
import { fetchCustomQuizHistory } from "@/services/customQuizService";
import { modeLabel } from "../quizUi";
import type { CustomQuizItem } from "@/types/quiz.types";

interface CustomQuizHistoryModalProps {
    quiz: CustomQuizItem | null;
    onClose: () => void;
}

const formatDurationShort = (seconds: number | null | undefined): string => {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    if (mins > 0) return `${mins}p ${String(secs).padStart(2, "0")}s`;
    return `${secs}s`;
};

export const CustomQuizHistoryModal: React.FC<CustomQuizHistoryModalProps> = ({ quiz, onClose }) => {
    const [tab, setTab] = useState<"mine" | "participants">("mine");
    const historyQuery = useAsync(
        async () => (quiz ? fetchCustomQuizHistory(quiz.id) : null),
        [quiz?.id]
    );

    if (!quiz) return null;
    const data = historyQuery.data;

    return (
        <Modal
            isOpen
            onClose={onClose}
            title="Lịch sử & Kết quả bài kiểm tra"
            subtitle={quiz.title}
            icon="history"
            size="2xl"
        >
            <div className="space-y-4">
                {data?.isOwner && (
                    <div role="tablist" className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "mine"}
                            onClick={() => setTab("mine")}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                tab === "mine" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            Lượt làm của tôi ({data.myResults.length})
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "participants"}
                            onClick={() => setTab("participants")}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                tab === "participants" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            Tất cả người tham gia ({data.participantResults.length})
                        </button>
                    </div>
                )}

                {historyQuery.loading ? (
                    <p className="text-xs text-slate-500 py-8 text-center">Đang tải lịch sử kết quả...</p>
                ) : historyQuery.error ? (
                    <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                        {historyQuery.error}
                    </p>
                ) : tab === "participants" && data?.isOwner ? (
                    data.participantResults.length === 0 ? (
                        <div className="p-8 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
                            Chưa có lượt nộp bài nào trên đề kiểm tra này.
                        </div>
                    ) : (
                        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white max-h-[60vh]">
                            <table className="w-full text-xs text-left">
                                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 sticky top-0">
                                    <tr>
                                        <th className="p-3">Người làm bài</th>
                                        <th className="p-3">Chế độ</th>
                                        <th className="p-3">Điểm số</th>
                                        <th className="p-3">Thời gian làm</th>
                                        <th className="p-3">Thời điểm nộp</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {data.participantResults.map((r, idx) => {
                                        const pct = r.total > 0 ? Math.round((r.score / r.total) * 100) : 0;
                                        return (
                                            <tr key={`${r.userId}-${r.createdAt}-${idx}`} className="hover:bg-slate-50/70">
                                                <td className="p-3">
                                                    <div className="font-semibold text-slate-900">{r.fullName}</div>
                                                    <div className="text-[11px] text-slate-500">{r.email}</div>
                                                </td>
                                                <td className="p-3 text-slate-600">{modeLabel(r.mode)}</td>
                                                <td className="p-3">
                                                    <span className="font-bold text-slate-900 mr-1.5">{r.score}/{r.total}</span>
                                                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                                        pct >= 80 ? "bg-emerald-100 text-emerald-800" : pct >= 50 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"
                                                    }`}>
                                                        {pct}%
                                                    </span>
                                                </td>
                                                <td className="p-3 font-medium text-slate-700 tabular-nums">
                                                    {formatDurationShort(r.durationSeconds)}
                                                </td>
                                                <td className="p-3 text-slate-500">
                                                    {new Date(r.createdAt).toLocaleString("vi-VN")}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )
                ) : !data || data.myResults.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-200 space-y-3">
                        <p className="text-xs text-slate-500">Bạn chưa làm bài kiểm tra này lần nào.</p>
                        <Link
                            to={`/quiz/custom/${encodeURIComponent(quiz.id)}`}
                            onClick={onClose}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs"
                        >
                            <span className="material-symbols-outlined text-[16px]">play_arrow</span>
                            Vào làm bài ngay
                        </Link>
                    </div>
                ) : (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white max-h-[60vh]">
                        <table className="w-full text-xs text-left">
                            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 sticky top-0">
                                <tr>
                                    <th className="p-3">Chế độ</th>
                                    <th className="p-3">Điểm số</th>
                                    <th className="p-3">Thời gian làm</th>
                                    <th className="p-3">Thời điểm nộp</th>
                                    <th className="p-3 text-right">Chi tiết</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {data.myResults.map((r, idx) => {
                                    const pct = r.total > 0 ? Math.round((r.score / r.total) * 100) : 0;
                                    return (
                                        <tr key={`${r.attemptId ?? idx}-${r.createdAt}`} className="hover:bg-slate-50/70">
                                            <td className="p-3 font-medium text-slate-700">
                                                {modeLabel(r.mode ?? "exam")}
                                            </td>
                                            <td className="p-3">
                                                <span className="font-bold text-slate-900 mr-1.5">{r.score}/{r.total}</span>
                                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                                    pct >= 80 ? "bg-emerald-100 text-emerald-800" : pct >= 50 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"
                                                }`}>
                                                    {pct}%
                                                </span>
                                            </td>
                                            <td className="p-3 font-medium text-slate-700 tabular-nums">
                                                {formatDurationShort(r.durationSeconds)}
                                            </td>
                                            <td className="p-3 text-slate-500">
                                                {new Date(r.createdAt).toLocaleString("vi-VN")}
                                            </td>
                                            <td className="p-3 text-right">
                                                {r.attemptId ? (
                                                    <Link
                                                        to={`/quiz/custom/${encodeURIComponent(quiz.id)}?attempt=${encodeURIComponent(r.attemptId)}`}
                                                        onClick={onClose}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold transition-colors"
                                                    >
                                                        Xem bài làm
                                                    </Link>
                                                ) : (
                                                    <span className="text-slate-400">—</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </Modal>
    );
};
