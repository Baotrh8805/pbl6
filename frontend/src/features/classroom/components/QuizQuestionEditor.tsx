import React from "react";
import type { QuizCustomQuestion } from "@/types/classroom.types";

interface QuizQuestionEditorProps {
    questions: QuizCustomQuestion[];
    onChange: (questions: QuizCustomQuestion[]) => void;
}

export const QuizQuestionEditor: React.FC<QuizQuestionEditorProps> = ({ questions, onChange }) => {
    const handleUpdateQuestion = (index: number, patch: Partial<QuizCustomQuestion>) => {
        const next = [...questions];
        next[index] = { ...next[index], ...patch };
        onChange(next);
    };

    const handleDeleteQuestion = (index: number) => {
        if (questions.length <= 1) {
            alert("Bài kiểm tra cần có ít nhất 1 câu hỏi.");
            return;
        }
        const next = questions.filter((_, i) => i !== index);
        onChange(next);
    };

    const handleDuplicateQuestion = (index: number) => {
        const q = questions[index];
        const clone: QuizCustomQuestion = {
            ...q,
            id: `q_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            prompt: `${q.prompt} (Bản sao)`,
            options: [...q.options],
        };
        const next = [...questions];
        next.splice(index + 1, 0, clone);
        onChange(next);
    };

    const handleAddOption = (qIndex: number) => {
        const q = questions[qIndex];
        if (q.options.length >= 6) return;
        const newOptions = [...q.options, `Lựa chọn ${q.options.length + 1}`];
        handleUpdateQuestion(qIndex, { options: newOptions });
    };

    const handleRemoveOption = (qIndex: number, optIndex: number) => {
        const q = questions[qIndex];
        if (q.options.length <= 2) {
            alert("Mỗi câu hỏi cần tối thiểu 2 phương án đáp án (ví dụ Đúng / Sai).");
            return;
        }
        const newOptions = q.options.filter((_, i) => i !== optIndex);
        let newCorrectIndex = q.correctIndex;
        if (optIndex === q.correctIndex) {
            newCorrectIndex = 0;
        } else if (optIndex < q.correctIndex) {
            newCorrectIndex = q.correctIndex - 1;
        }
        handleUpdateQuestion(qIndex, {
            options: newOptions,
            correctIndex: newCorrectIndex,
        });
    };

    const handleUpdateOptionText = (qIndex: number, optIndex: number, text: string) => {
        const q = questions[qIndex];
        const newOptions = [...q.options];
        newOptions[optIndex] = text;
        handleUpdateQuestion(qIndex, { options: newOptions });
    };

    const handleAddNewQuestion = () => {
        const newQ: QuizCustomQuestion = {
            id: `q_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            prompt: "",
            reading: "",
            options: ["", "", "", ""],
            correctIndex: 0,
            explanation: "",
            points: 10,
        };
        onChange([...questions, newQ]);
    };

    const letters = ["A", "B", "C", "D", "E", "F"];

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px] text-blue-600">quiz</span>
                    <span>Danh sách câu hỏi: <strong>{questions.length}</strong> câu</span>
                </div>
                <button
                    type="button"
                    onClick={handleAddNewQuestion}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                >
                    <span className="material-symbols-outlined text-[15px]">add</span>
                    <span>Thêm câu hỏi mới</span>
                </button>
            </div>

            <div className="space-y-4">
                {questions.map((q, qIndex) => {
                    return (
                        <div
                            key={q.id || qIndex}
                            className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5 hover:border-slate-300 transition-colors"
                        >
                            {/* Card Header: Số thứ tự + Hành động */}
                            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                                <div className="flex items-center gap-2">
                                    <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 text-xs font-black flex items-center justify-center">
                                        {qIndex + 1}
                                    </span>
                                    <span className="text-xs font-bold text-slate-800">
                                        Câu hỏi {qIndex + 1}
                                    </span>
                                    {q.cardId && (
                                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                                            Bộ thẻ
                                        </span>
                                    )}
                                </div>

                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => handleDuplicateQuestion(qIndex)}
                                        title="Nhân bản câu hỏi này"
                                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                                    >
                                        <span className="material-symbols-outlined text-[16px]">content_copy</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleDeleteQuestion(qIndex)}
                                        title="Xóa câu hỏi này"
                                        className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                                    >
                                        <span className="material-symbols-outlined text-[16px]">delete</span>
                                    </button>
                                </div>
                            </div>

                            {/* Nội dung câu hỏi */}
                            <div className="space-y-2">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                        Nội dung câu hỏi / Từ vựng / Ngữ pháp <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={q.prompt}
                                        onChange={(e) => handleUpdateQuestion(qIndex, { prompt: e.target.value })}
                                        placeholder="Ví dụ: 勉強 hoặc Điền trợ từ: 私はパン (　) 食べます。"
                                        className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                        Cách đọc Furigana / Ghi chú ngữ cảnh (tùy chọn)
                                    </label>
                                    <input
                                        type="text"
                                        value={q.reading || ""}
                                        onChange={(e) => handleUpdateQuestion(qIndex, { reading: e.target.value })}
                                        placeholder="Ví dụ: べんきょう (để trống nếu câu hỏi không cần)"
                                        className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                    />
                                </div>
                            </div>

                            {/* Các phương án đáp án */}
                            <div className="space-y-2 pt-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <label className="text-xs font-bold text-slate-700">
                                        Phương án đáp án (tích chọn nút tròn cho đáp án đúng):
                                    </label>
                                    {q.options.length < 6 && (
                                        <button
                                            type="button"
                                            onClick={() => handleAddOption(qIndex)}
                                            className="shrink-0 text-xs text-blue-600 hover:text-blue-800 font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap bg-blue-50/70 hover:bg-blue-100/70 px-2.5 py-1 rounded-lg transition-colors"
                                        >
                                            <span className="material-symbols-outlined text-[15px]">add_circle</span>
                                            <span>Thêm phương án</span>
                                        </button>
                                    )}
                                </div>

                                <div className="space-y-2">
                                    {q.options.map((optionText, optIndex) => {
                                        const isCorrect = q.correctIndex === optIndex;
                                        return (
                                            <div
                                                key={optIndex}
                                                className={`flex items-center gap-2 p-2 rounded-xl border transition-all ${
                                                    isCorrect
                                                        ? "bg-emerald-50/70 border-emerald-300 ring-1 ring-emerald-400"
                                                        : "bg-slate-50/80 border-slate-200 hover:border-slate-300"
                                                }`}
                                            >
                                                {/* Nút radio chọn đáp án đúng */}
                                                <button
                                                    type="button"
                                                    onClick={() => handleUpdateQuestion(qIndex, { correctIndex: optIndex })}
                                                    title={isCorrect ? "Đây là đáp án đúng" : "Bấm để đặt đây là đáp án đúng"}
                                                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                                        isCorrect
                                                            ? "bg-emerald-600 text-white shadow-xs"
                                                            : "bg-white border border-slate-300 text-slate-400 hover:border-emerald-500"
                                                    }`}
                                                >
                                                    {isCorrect ? (
                                                        <span className="material-symbols-outlined text-[15px] font-bold">check</span>
                                                    ) : (
                                                        <span className="text-[10px] font-bold">{letters[optIndex]}</span>
                                                    )}
                                                </button>

                                                {/* Nhãn chữ cái A, B, C, D */}
                                                <span className={`text-xs font-bold w-4 shrink-0 ${isCorrect ? "text-emerald-700" : "text-slate-500"}`}>
                                                    {letters[optIndex]}.
                                                </span>

                                                {/* Ô nhập nội dung đáp án */}
                                                <input
                                                    type="text"
                                                    value={optionText}
                                                    onChange={(e) => handleUpdateOptionText(qIndex, optIndex, e.target.value)}
                                                    placeholder={`Nhập phương án ${letters[optIndex]}...`}
                                                    className={`flex-1 px-2.5 py-1 text-xs rounded-lg border focus:outline-none transition-colors ${
                                                        isCorrect
                                                            ? "bg-white border-emerald-300 text-emerald-950 font-bold focus:ring-1 focus:ring-emerald-500"
                                                            : "bg-white border-slate-200 text-slate-800 focus:ring-1 focus:ring-blue-500"
                                                    }`}
                                                />

                                                {/* Nút xóa lựa chọn */}
                                                {q.options.length > 2 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveOption(qIndex, optIndex)}
                                                        title="Xóa lựa chọn này"
                                                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                                    >
                                                        <span className="material-symbols-outlined text-[15px]">close</span>
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Giải thích khi hoàn thành (tùy chọn) */}
                            <div>
                                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                    Giải thích đáp án chi tiết (Hiển thị khi học sinh xem lại bài thi - tùy chọn)
                                </label>
                                <input
                                    type="text"
                                    value={q.explanation || ""}
                                    onChange={(e) => handleUpdateQuestion(qIndex, { explanation: e.target.value })}
                                    placeholder="Ví dụ: Trợ từ を dùng để chỉ đối tượng trực tiếp của ngoại động từ 食べます."
                                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                />
                            </div>
                        </div>
                    );
                })}
            </div>

            <button
                type="button"
                onClick={handleAddNewQuestion}
                className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/50 text-slate-600 hover:text-blue-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
                <span className="material-symbols-outlined text-[16px]">add_circle</span>
                <span>Thêm câu hỏi mới (+1 câu)</span>
            </button>
        </div>
    );
};
