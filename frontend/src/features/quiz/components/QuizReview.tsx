import React, { useState } from "react";
import { Link } from "react-router-dom";
import type { TypedQuizAttempt } from "@/types/quiz.types";
import { HiyokoCelebration } from "@/components/ui/HiyokoCelebration";
import { selectQuizCelebration } from "@/lib/celebrations";
import { Ruby } from "@/lib/ja";
import { QUESTION_TYPE_LABELS, answerLang } from "../quizUtils";
import { modeLabel, quizPrimaryBtn, quizSecondaryBtn, quizShell } from "../quizUi";
import { FeedbackBlock } from "./FeedbackBlock";
import { FlagButton } from "./FlagButton";
import type { FlagTarget } from "./FlagQuestionModal";

interface QuizReviewProps {
    /** Lượt đã nộp (finished): tổng kết + xem lại toàn bộ đáp án và lời giải. */
    attempt: TypedQuizAttempt;
    deckId: string;
    /** Bài kiểm tra riêng (khi mở từ /quiz/custom/:quizId). */
    customQuizId?: string | null;
    /** Bài "Kiểm tra chương" mở từ lộ trình: nút chính là quay về lộ trình (chương hiện "Đã qua" nếu đạt ngưỡng). */
    pathId?: string | null;
    flaggedIds: ReadonlySet<string>;
    /** Thông báo sau khi báo lỗi, chỉ hiện dưới đúng câu vừa báo. */
    flagNotice: { questionId: string; text: string } | null;
    onFlag: (target: FlagTarget) => void;
    onRestart: () => void;
    /** Ôn lại riêng các câu trả lời chưa đúng mà không cần làm lại từ đầu. */
    onRetakeIncorrect?: (cardIds: string[]) => void;
    /** Hộp thoại báo lỗi (QuizPage giữ state), đặt trong khung trang như màn đang làm bài. */
    children?: React.ReactNode;
}

const formatDurationVi = (seconds: number | null | undefined): string | null => {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return null;
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    if (mins > 0) return `${mins} phút ${secs} giây`;
    return `${secs} giây`;
};

/** Màn xem lại sau khi nộp: điểm, thanh tỉ lệ, từng câu kèm phản hồi + nút báo lỗi câu hỏi. */
export const QuizReview: React.FC<QuizReviewProps> = ({
    attempt,
    deckId,
    customQuizId,
    pathId,
    flaggedIds,
    flagNotice,
    onFlag,
    onRestart,
    onRetakeIncorrect,
    children,
}) => {
    const isCustom = Boolean(customQuizId || attempt.customQuizId || !deckId);
    const durationText = formatDurationVi(attempt.durationSeconds);
    const total = attempt.total ?? attempt.questions.length;
    const score = attempt.score ?? 0;
    const pct = total ? Math.round((score / total) * 100) : 0;
    const [filter, setFilter] = useState<"all" | "wrong" | "correct">("all");
    const incorrectQuestions = attempt.questions.filter((q) => q.feedback && !q.feedback.correct);
    const correctQuestions = attempt.questions.filter((q) => q.feedback?.correct === true);
    const incorrectCardIds = incorrectQuestions.map((q) => q.cardId);

    const visibleQuestions = attempt.questions
        .map((q, index) => ({ q, index }))
        .filter(({ q }) => {
            if (filter === "wrong") return Boolean(q.feedback && !q.feedback.correct);
            if (filter === "correct") return q.feedback?.correct === true;
            return true;
        });

    const grade =
        pct >= 90
            ? { title: "Xuất sắc", tone: "bg-emerald-50 text-emerald-800 border-emerald-200", icon: "military_tech" }
            : pct >= 70
              ? { title: "Đạt chuẩn", tone: "bg-blue-50 text-blue-800 border-blue-200", icon: "verified" }
              : pct >= 50
                ? { title: "Cần củng cố", tone: "bg-amber-50 text-amber-800 border-amber-200", icon: "warning" }
                : { title: "Chưa đạt", tone: "bg-rose-50 text-rose-800 border-rose-200", icon: "error" };

    return (
        <section className={quizShell}>
            <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Cột trái sticky: Tổng kết điểm + Hành động */}
                <aside className="lg:col-span-4 lg:sticky lg:top-20 flex flex-col gap-4">
                    <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/90 shadow-xs flex flex-col gap-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${grade.tone}`}>
                                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{grade.icon}</span>
                                {grade.title}
                            </span>
                            <span className="text-xs text-slate-500 font-medium">
                                {modeLabel(attempt.mode)}
                            </span>
                        </div>

                        {attempt.quizTitle && (
                            <p className="text-sm font-bold text-slate-800 truncate" title={attempt.quizTitle}>
                                {attempt.quizTitle}
                            </p>
                        )}

                        {attempt.mode === "practice" && (
                            <p className="text-[11px] text-slate-500 -mt-2">
                                Chế độ luyện tập · không tính vào độ chính xác bài thi
                            </p>
                        )}

                        {attempt.expired && (
                            <span role="alert" className="inline-flex items-center gap-1 text-rose-700 text-xs font-semibold">
                                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">timer_off</span>
                                Hết giờ: chỉ tính đáp án đã lưu
                            </span>
                        )}

                        <div className="flex items-baseline justify-between gap-2">
                            <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums">{score}</span>
                                <span className="text-sm font-medium text-slate-500">/{total} câu đúng</span>
                            </div>
                            <span className="text-lg font-extrabold text-slate-800 tabular-nums">{pct}%</span>
                        </div>

                        <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                    pct >= 70 ? "bg-emerald-500" : pct >= 50 ? "bg-amber-500" : "bg-rose-500"
                                }`}
                                style={{ width: `${pct}%` }}
                            />
                        </div>

                        <div className="flex items-center justify-between text-xs font-semibold pt-0.5">
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">check_circle</span>
                                Đúng: {score}
                            </span>
                            <span className="inline-flex items-center gap-1 text-rose-700">
                                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">cancel</span>
                                Sai: {total - score}
                            </span>
                        </div>

                        {durationText && (
                            <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-600">
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                    <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-slate-400">schedule</span>
                                    Thời gian làm bài
                                </span>
                                <strong className="text-slate-900 tabular-nums">{durationText}</strong>
                            </div>
                        )}

                        {total > 0 && <HiyokoCelebration kind={selectQuizCelebration(score, total)} />}

                        {incorrectCardIds.length > 0 && onRetakeIncorrect && (
                            <div className="flex flex-col gap-2.5 pt-3 border-t border-slate-100">
                                <div className="text-xs text-slate-600 font-medium">
                                    Có <strong className="text-rose-700 font-bold">{incorrectCardIds.length}</strong> câu làm sai. Luyện tập lại riêng các câu này?
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onRetakeIncorrect(incorrectCardIds)}
                                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-xs transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                                >
                                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">replay</span>
                                    Ôn lại {incorrectCardIds.length} câu sai
                                </button>
                            </div>
                        )}

                        <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
                            {pathId && (
                                <Link
                                    to={`/roadmap/${encodeURIComponent(pathId)}`}
                                    className={`${quizPrimaryBtn} w-full inline-flex items-center justify-center gap-1.5`}
                                >
                                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">alt_route</span>
                                    Về lộ trình
                                </Link>
                            )}
                            <button
                                type="button"
                                onClick={onRestart}
                                className={`${pathId ? quizSecondaryBtn : quizPrimaryBtn} w-full inline-flex items-center justify-center gap-1.5 cursor-pointer`}
                            >
                                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">refresh</span>
                                Làm lại bài mới
                            </button>
                            {isCustom ? (
                                <Link
                                    to="/quiz"
                                    className={`${quizSecondaryBtn} w-full inline-flex items-center justify-center gap-1.5`}
                                >
                                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">quiz</span>
                                    Về Phòng thi Quiz
                                </Link>
                            ) : (
                                <>
                                    <Link
                                        to={`/decks/${deckId}`}
                                        className={`${quizSecondaryBtn} w-full inline-flex items-center justify-center gap-1.5`}
                                    >
                                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">style</span>
                                        Về bộ thẻ
                                    </Link>
                                    <Link
                                        to="/quiz"
                                        className="text-center text-xs font-semibold text-slate-500 hover:text-blue-600 pt-1 transition-colors"
                                    >
                                        Về Phòng thi Quiz
                                    </Link>
                                </>
                            )}
                        </div>
                    </div>

                    {children}
                </aside>

                {/* Cột phải: Bộ lọc + Lưới 2 cột chi tiết từng câu */}
                <div className="lg:col-span-8 flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-lg font-bold text-slate-900">Chi tiết từng câu</h2>

                        <div role="tablist" aria-label="Lọc câu hỏi" className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                            {(
                                [
                                    { key: "all", label: `Tất cả (${total})` },
                                    { key: "wrong", label: `Sai (${incorrectQuestions.length})` },
                                    { key: "correct", label: `Đúng (${correctQuestions.length})` },
                                ] as const
                            ).map((tab) => {
                                const active = filter === tab.key;
                                return (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setFilter(tab.key)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                            active
                                                ? "bg-white text-blue-700 shadow-xs"
                                                : "text-slate-600 hover:text-slate-900"
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {visibleQuestions.length === 0 ? (
                        <div className="p-8 rounded-2xl bg-white border border-dashed border-slate-200 text-center text-xs text-slate-500">
                            {filter === "wrong"
                                ? "Tuyệt vời! Bạn không có câu nào làm sai."
                                : "Chưa có câu nào trong mục này."}
                        </div>
                    ) : (
                        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            {visibleQuestions.map(({ q, index: i }) => {
                                const isCorrect = q.feedback?.correct === true;
                                const isIncorrect = q.feedback && !q.feedback.correct;
                                return (
                                    <li
                                        key={q.cardId}
                                        className={`p-4 sm:p-5 rounded-2xl bg-white border flex flex-col justify-between gap-2.5 shadow-xs transition-colors ${
                                            isCorrect
                                                ? "border-emerald-200/90 bg-emerald-50/20"
                                                : isIncorrect
                                                  ? "border-rose-200/90 bg-rose-50/20"
                                                  : "border-slate-200/90"
                                        }`}
                                    >
                                        <div className="flex flex-col gap-2.5">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="text-sm font-bold text-slate-900 flex items-center flex-wrap gap-1.5">
                                                    <span className="text-slate-400 font-medium mr-0.5">{i + 1}.</span>
                                                    <Ruby term={q.term} reading={q.reading ?? undefined} />
                                                    {q.type !== "meaning" && (
                                                        <span className="align-middle px-2 py-0.5 rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600">
                                                            {QUESTION_TYPE_LABELS[q.type]}
                                                        </span>
                                                    )}
                                                </div>
                                                {isCorrect && (
                                                    <span className="shrink-0 inline-flex items-center gap-1 text-emerald-700 text-xs font-bold">
                                                        <span aria-hidden="true" className="material-symbols-outlined text-[17px]">check_circle</span>
                                                        Đúng
                                                    </span>
                                                )}
                                                {isIncorrect && (
                                                    <span className="shrink-0 inline-flex items-center gap-1 text-rose-700 text-xs font-bold">
                                                        <span aria-hidden="true" className="material-symbols-outlined text-[17px]">cancel</span>
                                                        Sai
                                                    </span>
                                                )}
                                            </div>

                                            {q.prompt && <p className="text-xs text-slate-600 font-medium">{q.prompt}</p>}
                                            {q.inputMode !== "typing" && q.options.length > 0 ? (
                                                <div className="flex flex-col gap-1.5">
                                                    {q.feedback && !q.feedback.correct && q.chosen === null && (
                                                        <p className="text-[11px] font-semibold text-rose-700">Chưa trả lời</p>
                                                    )}
                                                    <ul className="flex flex-col gap-1.5" aria-label="Các phương án trả lời">
                                                        {q.options.map((opt, optIdx) => {
                                                            const letter = String.fromCharCode(65 + optIdx);
                                                            const isRightAnswer = q.feedback?.correctAnswer === opt;
                                                            const isChosen = q.chosen === opt;
                                                            const isWrongChosen = isChosen && !isRightAnswer;
                                                            const lang = answerLang(q.type);
                                                            return (
                                                                <li
                                                                    key={`${optIdx}-${opt}`}
                                                                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                                                                        isRightAnswer
                                                                            ? "bg-emerald-50/80 border-emerald-300 text-emerald-950 font-semibold"
                                                                            : isWrongChosen
                                                                              ? "bg-rose-50/80 border-rose-300 text-rose-950 font-medium"
                                                                              : "bg-slate-50/70 border-slate-200/80 text-slate-600"
                                                                    }`}
                                                                >
                                                                    <span className="flex items-center gap-2 min-w-0">
                                                                        <span
                                                                            className={`shrink-0 w-5 h-5 rounded-md inline-flex items-center justify-center text-[11px] font-bold ${
                                                                                isRightAnswer
                                                                                    ? "bg-emerald-600 text-white"
                                                                                    : isWrongChosen
                                                                                      ? "bg-rose-600 text-white"
                                                                                      : "bg-slate-200/80 text-slate-600"
                                                                            }`}
                                                                        >
                                                                            {letter}
                                                                        </span>
                                                                        <span lang={lang} className={`break-words ${lang ? "font-japanese" : ""}`}>
                                                                            {opt}
                                                                        </span>
                                                                    </span>
                                                                    {isRightAnswer && (
                                                                        <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                                                            <span aria-hidden="true" className="material-symbols-outlined text-[15px]">check_circle</span>
                                                                            {isChosen ? "Bạn chọn" : "Đáp án"}
                                                                        </span>
                                                                    )}
                                                                    {isWrongChosen && (
                                                                        <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-rose-700">
                                                                            <span aria-hidden="true" className="material-symbols-outlined text-[15px]">cancel</span>
                                                                            Bạn chọn
                                                                        </span>
                                                                    )}
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                    {q.feedback && <FeedbackBlock q={q} feedback={q.feedback} chosen={q.chosen} compact />}
                                                </div>
                                            ) : (
                                                q.feedback && <FeedbackBlock q={q} feedback={q.feedback} chosen={q.chosen} />
                                            )}
                                        </div>

                                        <div className="pt-1">
                                            <FlagButton q={q} flagged={!!q.questionId && flaggedIds.has(q.questionId)} onFlag={onFlag} />
                                            {flagNotice && flagNotice.questionId === q.questionId && (
                                                <p role="status" className="mt-2 text-xs rounded-xl bg-blue-50 border border-blue-200 p-3 text-blue-700 font-medium">
                                                    {flagNotice.text}
                                                </p>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ol>
                    )}
                </div>
            </div>
        </section>
    );
};
