import React from "react";
import type { TypedQuizFeedback, TypedQuizQuestion } from "@/types/quiz.types";
import { answerLang, normalizeTypedAnswer } from "../quizUtils";

/**
 * Khối phản hồi một câu: chữ + biểu tượng (không chỉ dựa vào màu). Câu không phải nghĩa: đáp án là chữ Nhật (lang="ja");
 * câu gõ luôn hiện đáp án chuẩn (gõ "kaku" đúng vẫn nên thấy かく) và chuỗi đã chuẩn hoá khi sai; câu chia thể có câu ví dụ.
 */
export const FeedbackBlock: React.FC<{
    q: TypedQuizQuestion;
    feedback: TypedQuizFeedback;
    chosen: string | null;
    /** Khi đã hiển thị đủ 4 phương án ở màn xem lại, chỉ giữ giải thích & ví dụ để tránh lặp. */
    compact?: boolean;
}> = ({ q, feedback, chosen, compact = false }) => {
    const typing = q.inputMode === "typing";
    const lang = answerLang(q.type);
    const jaClass = lang ? "font-japanese" : "";
    if (compact && !typing) {
        if (!feedback.explanation && !feedback.example) return null;
        return (
            <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-700 space-y-1.5">
                {feedback.explanation && (
                    <p lang="ja" className="text-on-surface-variant whitespace-pre-line">
                        {feedback.explanation}
                    </p>
                )}
                {feedback.example && (
                    <p>
                        <span className="font-semibold text-slate-800">Ví dụ: </span>
                        <span lang="ja" className="font-japanese whitespace-pre-line">
                            {feedback.example}
                        </span>
                    </p>
                )}
            </div>
        );
    }
    return (
        <div
            className={`rounded-2xl p-4 border shadow-xs ${
                feedback.correct
                    ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                    : "bg-rose-50/70 border-rose-200 text-rose-950"
            }`}
        >
            <p className={`text-xs font-bold flex items-center gap-1 ${feedback.correct ? "text-emerald-700" : "text-rose-700"}`}>
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                    {feedback.correct ? "check_circle" : "cancel"}
                </span>
                {feedback.correct ? "Chính xác" : chosen ? "Chưa đúng" : "Chưa trả lời"}
            </p>
            {(!feedback.correct || typing) && (
                <p className="text-body-sm mt-1">
                    {feedback.correct ? "Đáp án" : "Đáp án đúng"}:{" "}
                    <strong lang={lang} className={jaClass}>
                        {feedback.correctAnswer}
                    </strong>
                </p>
            )}
            {!feedback.correct && chosen && (
                <p className="text-body-sm text-on-surface-variant">
                    {typing ? "Bạn trả lời" : "Bạn chọn"}:{" "}
                    <span lang={lang} className={jaClass}>
                        {chosen}
                    </span>
                    {typing && normalizeTypedAnswer(chosen) !== chosen && (
                        <>
                            {" "}
                            (chấm theo{" "}
                            <span lang="ja" className="font-japanese">
                                {normalizeTypedAnswer(chosen) || "trống"}
                            </span>
                            )
                        </>
                    )}
                </p>
            )}
            {feedback.explanation && (
                <p lang="ja" className="text-body-sm text-on-surface-variant mt-2 whitespace-pre-line">
                    {feedback.explanation}
                </p>
            )}
            {feedback.example && (
                <p className="text-body-sm mt-2">
                    <span className="font-semibold">Ví dụ: </span>
                    <span lang="ja" className="font-japanese whitespace-pre-line">
                        {feedback.example}
                    </span>
                </p>
            )}
            <span className="sr-only">{q.term}</span>
        </div>
    );
};
