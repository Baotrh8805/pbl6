import React, { useState } from "react";
import { Link } from "react-router-dom";
import type { QuizMode } from "@/types/api.types";
import type { QuizQuestionType, TypedQuizAttempt } from "@/types/quiz.types";
import type { QuizCapabilitiesState } from "../useQuizCapabilities";
import { SECONDS_PER_QUESTION, modeLabel, quizPrimaryBtn, quizShell } from "../quizUi";
import { QUESTION_TYPE_LABELS, QUIZ_SIZE_OPTIONS, quizSizeNote } from "../quizUtils";
import { QuestionTypeFieldset } from "./QuestionTypeFieldset";

interface QuizStartScreenProps {
    deckId: string;
    /** Mở từ lộ trình (?path=): thêm lối về đúng lộ trình đó. */
    pathId?: string | null;
    /** Lượt đang làm dở trên server: phải tiếp tục và nộp trước khi tạo bài mới. */
    openAttempt: TypedQuizAttempt | null;
    onResume: () => void;
    mode: QuizMode;
    onModeChange: (mode: QuizMode) => void;
    questionTypes: QuizQuestionType[];
    onQuestionTypesChange: (types: QuizQuestionType[]) => void;
    capabilities: QuizCapabilitiesState;
    size: number;
    onSizeChange: (size: number) => void;
    busy: boolean;
    error: string;
    /** Server có số liệu mà không loại nào được chọn còn dùng được: chặn "Bắt đầu" (fieldset tự nói lý do). */
    typesBlocked: boolean;
    onStart: () => void;
}

/** Màn bắt đầu: chọn chế độ, loại câu, số câu — hoặc tiếp tục bài đang làm dở. */
export const QuizStartScreen: React.FC<QuizStartScreenProps> = ({
    deckId,
    pathId,
    openAttempt,
    onResume,
    mode,
    onModeChange,
    questionTypes,
    onQuestionTypesChange,
    capabilities,
    size,
    onSizeChange,
    busy,
    error,
    typesBlocked,
    onStart,
}) => {
    const sizeNote = quizSizeNote(size, capabilities.cardCount);
    const [customSizeText, setCustomSizeText] = useState(String(size));
    const [prevSize, setPrevSize] = useState(size);
    if (size !== prevSize) {
        setPrevSize(size);
        setCustomSizeText(String(size));
    }

    const controlsDisabled = busy || openAttempt !== null;

    const handleCustomInput = (raw: string) => {
        setCustomSizeText(raw);
        if (raw.trim() === "") return;
        const parsed = Math.floor(Number(raw));
        if (Number.isFinite(parsed) && parsed >= 1) {
            onSizeChange(Math.min(100, parsed));
        }
    };

    const handleCustomBlur = () => {
        const parsed = Math.floor(Number(customSizeText));
        if (!Number.isFinite(parsed) || parsed < 1) {
            setCustomSizeText(String(size));
            return;
        }
        const clamped = Math.min(100, Math.max(1, parsed));
        if (clamped !== size) onSizeChange(clamped);
        setCustomSizeText(String(clamped));
    };

    return (
        <section className={quizShell}>
            <div className="max-w-5xl mx-auto flex flex-col gap-6">
                <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        {pathId && (
                            <Link to={`/roadmap/${encodeURIComponent(pathId)}`} className="text-xs text-blue-600 font-semibold hover:underline flex items-center gap-1">
                                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_back</span>
                                Về lộ trình
                            </Link>
                        )}
                        <Link to={`/decks/${deckId}`} className="text-xs text-blue-600 font-semibold hover:underline flex items-center gap-1">
                            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_back</span>
                            Về bộ thẻ
                        </Link>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Kiểm tra nhanh</h1>
                </div>

                {openAttempt && (
                    <div role="region" aria-label="Bài đang làm dở" className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                            <p className="text-xs text-slate-700">
                                Bạn có bài <strong>{modeLabel(openAttempt.mode)}</strong> đang làm dở (
                                {openAttempt.questions.filter((q) => q.chosen !== null).length}/
                                {openAttempt.questions.length} câu đã trả lời).
                            </p>
                            <p className="text-xs text-slate-500">
                                Muốn làm bài mới, hãy tiếp tục và nộp bài này trước. Bài dở sẽ được chấm theo các câu đã trả lời.
                            </p>
                        </div>
                        <button type="button" onClick={onResume} className={`${quizPrimaryBtn} sm:w-auto shrink-0`}>
                            Tiếp tục bài đang làm
                        </button>
                    </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Cột trái: Cách làm + Loại câu hỏi */}
                    <div className="lg:col-span-8 flex flex-col gap-6">
                        <fieldset className="flex flex-col gap-2" disabled={controlsDisabled}>
                            <legend className="text-xs uppercase tracking-wider font-semibold text-slate-500 mb-1.5">Chọn cách làm</legend>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {(["practice", "exam"] as const).map((m) => (
                                    <label
                                        key={m}
                                        className={`flex items-start gap-3 p-4 rounded-2xl border cursor-pointer transition-all h-full ${
                                            mode === m
                                                ? "border-2 border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/20 shadow-xs"
                                                : "border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50 shadow-xs"
                                        }`}
                                    >
                                        <input type="radio" name="quiz-mode" checked={mode === m} onChange={() => onModeChange(m)} className="mt-1 accent-blue-600" />
                                        <span>
                                            <span className="block font-bold text-slate-900 text-sm">{modeLabel(m)}</span>
                                            <span className="block text-xs text-slate-600 mt-0.5 leading-relaxed">
                                                {m === "practice"
                                                    ? "Hiện đáp án ngay sau mỗi câu, không tính giờ."
                                                    : `Tính giờ ${SECONDS_PER_QUESTION} giây/câu, chấm điểm khi nộp bài.`}
                                            </span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        <QuestionTypeFieldset
                            deckId={deckId}
                            selected={questionTypes}
                            onChange={onQuestionTypesChange}
                            capabilities={capabilities}
                            disabled={controlsDisabled}
                        />
                    </div>

                    {/* Cột phải: Tóm tắt cấu hình + Số câu hỏi + Nút Bắt đầu */}
                    <aside className="lg:col-span-4 lg:sticky lg:top-20 rounded-2xl bg-white border border-slate-200/90 shadow-sm p-5 space-y-5">
                        <div className="space-y-3 border-b border-slate-100 pb-4">
                            <h2 className="text-sm font-bold text-slate-900">Tóm tắt bài kiểm tra</h2>
                            <dl className="space-y-2 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                    <dt className="text-slate-500">Cách làm</dt>
                                    <dd className="font-semibold text-slate-900">{modeLabel(mode)}</dd>
                                </div>
                                <div className="flex items-start justify-between gap-2">
                                    <dt className="text-slate-500 shrink-0">Dạng câu</dt>
                                    <dd className="flex flex-wrap justify-end gap-1">
                                        {questionTypes.length === 0 ? (
                                            <span className="text-rose-600 font-medium">Chưa chọn</span>
                                        ) : (
                                            questionTypes.map((t) => (
                                                <span key={t} className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold text-[11px]">
                                                    {QUESTION_TYPE_LABELS[t]}
                                                </span>
                                            ))
                                        )}
                                    </dd>
                                </div>
                                {capabilities.cardCount != null && (
                                    <div className="flex items-center justify-between gap-2">
                                        <dt className="text-slate-500">Tổng số thẻ</dt>
                                        <dd className="font-semibold text-slate-900 tabular-nums">{capabilities.cardCount} thẻ</dd>
                                    </div>
                                )}
                            </dl>
                        </div>

                        <div className="space-y-3">
                            <span className="block text-xs uppercase tracking-wider font-semibold text-slate-500">Số câu hỏi</span>
                            <div role="group" aria-label="Chọn nhanh số câu hỏi" className="grid grid-cols-3 gap-2">
                                {QUIZ_SIZE_OPTIONS.map((n) => {
                                    const active = size === n;
                                    return (
                                        <button
                                            key={n}
                                            type="button"
                                            disabled={controlsDisabled}
                                            aria-pressed={active}
                                            onClick={() => {
                                                onSizeChange(n);
                                                setCustomSizeText(String(n));
                                            }}
                                            className={`py-2 px-2 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                                active
                                                    ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                                                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                            }`}
                                        >
                                            {n} câu
                                        </button>
                                    );
                                })}
                            </div>

                            <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
                                <span className="font-medium text-slate-600">Hoặc nhập số câu</span>
                                <input
                                    type="number"
                                    min={1}
                                    max={100}
                                    step={1}
                                    inputMode="numeric"
                                    disabled={controlsDisabled}
                                    value={customSizeText}
                                    onChange={(e) => handleCustomInput(e.target.value)}
                                    onBlur={handleCustomBlur}
                                    aria-label="Nhập số câu hỏi tùy chỉnh"
                                    className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-right font-bold text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-50"
                                />
                            </label>

                            {sizeNote && (
                                <p id="quiz-size-note" className="flex items-start gap-1.5 text-xs text-slate-500">
                                    <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-blue-600 shrink-0">
                                        info
                                    </span>
                                    <span>{sizeNote}</span>
                                </p>
                            )}
                        </div>

                        {error && (
                            <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                                {error}
                            </p>
                        )}

                        <button
                            type="button"
                            onClick={onStart}
                            disabled={controlsDisabled || typesBlocked}
                            className={quizPrimaryBtn}
                        >
                            {busy ? "Đang tạo đề..." : "Bắt đầu"}
                        </button>
                    </aside>
                </div>
            </div>
        </section>
    );
};
