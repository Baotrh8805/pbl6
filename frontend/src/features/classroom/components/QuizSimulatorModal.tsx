import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { QuizCustomQuestion } from "@/types/classroom.types";

interface QuizSimulatorModalProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    durationMinutes: number;
    questions: QuizCustomQuestion[];
}

export const QuizSimulatorModal: React.FC<QuizSimulatorModalProps> = ({
    isOpen,
    onClose,
    title,
    durationMinutes,
    questions,
}) => {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
    const [showAnswers, setShowAnswers] = useState(false);

    // Kích hoạt showModal() của dialog để trình duyệt đưa lên Top Layer cao nhất
    useLayoutEffect(() => {
        const el = dialogRef.current;
        if (!el || !isOpen) return;
        if (!el.open) el.showModal();
        return () => {
            if (el.open) el.close();
        };
    }, [isOpen]);

    // Reset lại trạng thái khi mở modal
    useEffect(() => {
        if (isOpen) {
            setCurrentIndex(0);
            setSelectedAnswers({});
            setShowAnswers(false);
        }
    }, [isOpen]);

    if (!isOpen || questions.length === 0) return null;

    const currentQ = questions[currentIndex];
    const letters = ["A", "B", "C", "D", "E", "F"];
    const totalQuestions = questions.length;
    const answeredCount = Object.keys(selectedAnswers).length;

    const handleSelectOption = (optIndex: number) => {
        setSelectedAnswers((prev) => ({
            ...prev,
            [currentIndex]: optIndex,
        }));
    };

    const dialogContent = (
        <dialog
            ref={dialogRef}
            onCancel={(e) => {
                e.preventDefault();
                onClose();
            }}
            onClick={(e) => {
                if (!dialogRef.current) return;
                const rect = dialogRef.current.getBoundingClientRect();
                const isInDialog = (
                    rect.top <= e.clientY &&
                    e.clientY <= rect.top + rect.height &&
                    rect.left <= e.clientX &&
                    e.clientX <= rect.left + rect.width
                );
                if (!isInDialog) {
                    onClose();
                }
            }}
            className="backdrop:bg-black/70 backdrop:backdrop-blur-xs p-0 rounded-3xl border border-slate-200 bg-white shadow-2xl max-w-4xl w-[94vw] max-h-[92vh] m-auto overflow-hidden text-slate-800"
        >
            <div className="flex flex-col max-h-[92vh] overflow-hidden">
                {/* Header mô phỏng */}
                <header className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 border-b border-slate-800 shrink-0">
                    <div className="flex items-center gap-2.5">
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black tracking-wide uppercase">
                            Chế độ xem trước
                        </span>
                        <h2 className="text-sm font-bold text-white truncate max-w-md">
                            {title || "Bài kiểm tra chưa đặt tên"}
                        </h2>
                    </div>

                    <div className="flex items-center gap-3">
                        {/* Toggle xem đáp án đúng */}
                        <button
                            type="button"
                            onClick={() => setShowAnswers((v) => !v)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer ${
                                showAnswers
                                    ? "bg-emerald-500 text-white"
                                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                            }`}
                        >
                            <span className="material-symbols-outlined text-[15px]">
                                {showAnswers ? "visibility" : "visibility_off"}
                            </span>
                            <span>{showAnswers ? "Đang hiện đáp án đúng" : "Hiện đáp án đúng"}</span>
                        </button>

                        <div className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-200 font-mono text-xs font-bold flex items-center gap-1.5 border border-slate-700">
                            <span className="material-symbols-outlined text-[15px] text-amber-400">timer</span>
                            <span>{durationMinutes}:00</span>
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-[20px]">close</span>
                        </button>
                    </div>
                </header>

                <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
                    {/* Bảng điều hướng câu hỏi */}
                    <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-2">
                        <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-700">Điều hướng câu hỏi:</span>
                            <span className="text-slate-400 text-[11px]">
                                Đã thử: {answeredCount} / {totalQuestions} câu
                            </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-1">
                            {questions.map((_, idx) => {
                                const isAnswered = selectedAnswers[idx] !== undefined;
                                const isCurrent = idx === currentIndex;
                                return (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setCurrentIndex(idx)}
                                        className={`w-8 h-8 rounded-lg font-bold text-xs transition-all cursor-pointer flex items-center justify-center ${
                                            isCurrent
                                                ? "bg-blue-600 text-white ring-2 ring-blue-400"
                                                : isAnswered
                                                ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                                : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                                        }`}
                                    >
                                        {idx + 1}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Nội dung câu hỏi đang xem */}
                    {currentQ && (
                        <div className="p-6 md:p-8 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-6">
                            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                                <span className="px-3 py-1 rounded-xl bg-blue-50 text-blue-700 font-bold text-xs">
                                    Câu {currentIndex + 1} / {totalQuestions}
                                </span>
                                <span className="text-[11px] text-slate-400">Trải nghiệm giao diện học sinh</span>
                            </div>

                            {/* Khung đề bài */}
                            <div className="text-center py-6 px-4 bg-gradient-to-b from-slate-50 to-white rounded-2xl border border-slate-100 space-y-2">
                                {currentQ.reading && (
                                    <span className="text-sm font-semibold text-blue-600 block">
                                        {currentQ.reading}
                                    </span>
                                )}
                                <h3 className="text-2xl md:text-4xl font-black text-slate-900 tracking-tight leading-snug">
                                    {currentQ.prompt || "Chưa nhập nội dung câu hỏi"}
                                </h3>
                                <p className="text-xs text-slate-400 pt-1">
                                    Chọn đáp án chính xác nhất:
                                </p>
                            </div>

                            {/* Danh sách lựa chọn A, B, C, D */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {currentQ.options.map((option, optIdx) => {
                                    const isSelected = selectedAnswers[currentIndex] === optIdx;
                                    const isCorrect = optIdx === currentQ.correctIndex;
                                    const showAsCorrect = showAnswers && isCorrect;

                                    return (
                                        <button
                                            key={optIdx}
                                            type="button"
                                            onClick={() => handleSelectOption(optIdx)}
                                            className={`p-4 rounded-2xl border text-left transition-all flex items-start gap-3 cursor-pointer ${
                                                showAsCorrect
                                                    ? "bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400 text-emerald-950 font-bold"
                                                    : isSelected
                                                    ? "bg-blue-50 border-blue-600 ring-2 ring-blue-400 text-blue-900 font-semibold"
                                                    : "bg-white hover:bg-slate-50 border-slate-200 text-slate-800"
                                            }`}
                                        >
                                            <div
                                                className={`w-7 h-7 rounded-xl font-bold text-xs flex items-center justify-center shrink-0 transition-colors ${
                                                    showAsCorrect
                                                        ? "bg-emerald-600 text-white"
                                                        : isSelected
                                                        ? "bg-blue-600 text-white"
                                                        : "bg-slate-100 text-slate-600"
                                                }`}
                                            >
                                                {letters[optIdx]}
                                            </div>
                                            <span className="text-xs md:text-sm leading-relaxed pt-0.5 flex-1">
                                                {option || `[Phương án ${letters[optIdx]} trống]`}
                                            </span>
                                            {showAsCorrect && (
                                                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full shrink-0">
                                                    Đúng
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Giải thích nếu có */}
                            {currentQ.explanation && showAnswers && (
                                <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/70 text-xs text-blue-900 space-y-1">
                                    <span className="font-bold block">💡 Giải thích:</span>
                                    <span>{currentQ.explanation}</span>
                                </div>
                            )}

                            {/* Điều hướng trước/sau */}
                            <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                                <button
                                    type="button"
                                    onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                                    disabled={currentIndex === 0}
                                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
                                >
                                    ← Câu trước
                                </button>
                                <span className="text-xs text-slate-400">
                                    Câu {currentIndex + 1} / {totalQuestions}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setCurrentIndex((prev) => Math.min(totalQuestions - 1, prev + 1))}
                                    disabled={currentIndex === totalQuestions - 1}
                                    className="px-4 py-2 rounded-xl text-xs font-semibold text-blue-600 hover:text-blue-700 hover:bg-blue-50 disabled:opacity-40 transition-colors cursor-pointer"
                                >
                                    Câu kế tiếp →
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer Modal */}
                <footer className="px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between shrink-0">
                    <span className="text-xs text-slate-500">
                        Đây là giao diện mô phỏng để bạn xem trước đề trước khi phát hành cho lớp.
                    </span>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors cursor-pointer"
                    >
                        Quay lại chỉnh sửa đề
                    </button>
                </footer>
            </div>
        </dialog>
    );

    return createPortal(dialogContent, document.body);
};
