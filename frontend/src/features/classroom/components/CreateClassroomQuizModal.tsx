import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { QuizQuestionEditor } from "./QuizQuestionEditor";
import { QuizSimulatorModal } from "./QuizSimulatorModal";
import { generateQuizPreview, createClassroomQuiz } from "@/services/classroomService";
import type {
    ClassroomLesson,
    ClassroomQuiz,
    QuizCustomQuestion,
} from "@/types/classroom.types";
import type { Deck } from "@/types/api.types";
import { extractErrorMessage } from "@/services/apiClient";

/** Số câu mặc định: tối đa 10 câu cho một buổi, 20 cho cả lớp; chưa có thẻ thì 5 / 10. */
const defaultQuestionCount = (cards: number, forLesson: boolean) =>
    cards > 0 ? Math.min(cards, forLesson ? 10 : 20) : forLesson ? 5 : 10;

interface CreateClassroomQuizModalProps {
    isOpen: boolean;
    onClose: () => void;
    classroomId: number;
    lessons: ClassroomLesson[];
    initialLesson?: ClassroomLesson | null;
    myDecks: Deck[];
    onQuizCreated: (createdQuiz: ClassroomQuiz) => void;
}

export const CreateClassroomQuizModal: React.FC<CreateClassroomQuizModalProps> = ({
    isOpen,
    onClose,
    classroomId,
    lessons,
    initialLesson,
    myDecks,
    onQuizCreated,
}) => {
    // Tab chọn phương thức tạo đề
    const [activeTab, setActiveTab] = useState<"DECK" | "MANUAL">("DECK");

    // Thông tin cơ bản
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [durationMinutes, setDurationMinutes] = useState(15);
    const [shuffleOptions, setShuffleOptions] = useState(true);
    const [shuffleQuestions, setShuffleQuestions] = useState(true);

    // Cấu hình từ Buổi học / Bộ thẻ (Tab 1)
    const [quizLessonId, setQuizLessonId] = useState<number | null>(null);
    const [quizScopeType, setQuizScopeType] = useState<"LESSON_ONLY" | "CUMULATIVE_UP_TO_LESSON" | "CLASSROOM_ALL">("LESSON_ONLY");
    const [quizRequiredLessonId, setQuizRequiredLessonId] = useState<number | null>(null);
    const [includeExtraDecks, setIncludeExtraDecks] = useState(false);
    const [selectedExtraDecks, setSelectedExtraDecks] = useState<string[]>([]);
    const [extraDeckSearch, setExtraDeckSearch] = useState("");
    // null = chưa chọn: dùng số mặc định tính theo thẻ hiện có (defaultQuestionCount)
    const [pickedQuestionCount, setQuestionCount] = useState<number | null>(null);

    // Danh sách câu hỏi tùy chỉnh (cho cả 2 Tab)
    const [previewQuestions, setPreviewQuestions] = useState<QuizCustomQuestion[]>([]);
    const [isPreviewLoaded, setIsPreviewLoaded] = useState(false);
    const [generatingPreview, setGeneratingPreview] = useState(false);

    // Modal mô phỏng làm bài
    const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);
    const [saving, setSaving] = useState(false);

    // Helper format nhãn buổi học
    const formatLessonLabel = (l: ClassroomLesson) => {
        const trimmed = (l.title || "").trim();
        const prefixRegex = new RegExp(`^Buổi\\s*${l.orderIndex}[:\\s-]*`, "i");
        if (prefixRegex.test(trimmed)) {
            return trimmed;
        }
        return `Buổi ${l.orderIndex}: ${trimmed}`;
    };

    // Helper trích xuất dải thẻ từ tiêu đề buổi học
    const extractLessonRange = (titleVal?: string | null): { start: number; end: number; count: number } | null => {
        if (!titleVal) return null;
        const m = titleVal.match(/(\d+)\s*-\s*(\d+)/);
        if (!m) return null;
        const start = parseInt(m[1], 10);
        const end = parseInt(m[2], 10);
        if (isNaN(start) || isNaN(end) || start <= 0 || end < start) return null;
        return { start, end, count: end - start + 1 };
    };

    // Đếm số thẻ của một buổi học cụ thể
    const getCardsCountForLesson = (lesson: ClassroomLesson): number => {
        const range = extractLessonRange(lesson.title);
        if (range) return range.count;
        if (!lesson.deckIds || lesson.deckIds.length === 0) return 0;
        return myDecks
            .filter((d) => lesson.deckIds?.includes(d.id))
            .reduce((sum, d) => sum + (d.cards?.length || 0), 0);
    };

    // Đếm số thẻ tích lũy cuốn chiếu từ Buổi 1 đến buổi mục tiêu
    const getCardsCountForCumulative = (targetLesson: ClassroomLesson): number => {
        const targetIdx = lessons.findIndex((l) => l.id === targetLesson.id);
        if (targetIdx === -1) return getCardsCountForLesson(targetLesson);
        return lessons
            .slice(0, targetIdx + 1)
            .reduce((sum, l) => sum + getCardsCountForLesson(l), 0);
    };

    // Đếm tổng số thẻ của tất cả các buổi học trong lớp
    const getCardsCountForClassroomAll = (): number => {
        return lessons.reduce((sum, l) => sum + getCardsCountForLesson(l), 0);
    };

    // Tính khi render, không lưu lúc mở modal: bộ thẻ của shell có thể tải xong sau khi giáo viên đã mở modal và đang nhập
    const questionCount = pickedQuestionCount ?? defaultQuestionCount(
        initialLesson ? getCardsCountForLesson(initialLesson) : getCardsCountForClassroomAll(), Boolean(initialLesson));

    // Khởi tạo form khi mở modal
    useEffect(() => {
        if (!isOpen) return;

        if (initialLesson) {
            setActiveTab("DECK");
            setQuizLessonId(initialLesson.id);
            setQuizScopeType("LESSON_ONLY");
            setQuizRequiredLessonId(null);
            setIncludeExtraDecks(false);
            setSelectedExtraDecks([]);

            const label = formatLessonLabel(initialLesson);
            setTitle(`Kiểm tra 15 phút - ${label}`);
        } else {
            setActiveTab("DECK");
            setQuizLessonId(null);
            setQuizScopeType("CLASSROOM_ALL");
            setQuizRequiredLessonId(null);
            setIncludeExtraDecks(false);
            setSelectedExtraDecks([]);

            setTitle("Bài kiểm tra trắc nghiệm tổng hợp (20 câu)");
        }

        setQuestionCount(null);
        setDescription("");
        setDurationMinutes(15);
        setShuffleOptions(true);
        setShuffleQuestions(true);
        setPreviewQuestions([]);
        setIsPreviewLoaded(false);
    }, [isOpen, initialLesson]);

    // Khi chuyển đổi sang Tab Tự Soạn Thủ Công
    const handleSwitchToManual = () => {
        setActiveTab("MANUAL");
        if (!title || title.startsWith("Kiểm tra 15 phút") || title.startsWith("Bài kiểm tra trắc nghiệm tổng hợp")) {
            setTitle("Bài kiểm tra tùy chỉnh / Tự soạn");
        }
        if (previewQuestions.length === 0) {
            setPreviewQuestions([
                {
                    id: `q_${Date.now()}_1`,
                    prompt: "",
                    reading: "",
                    options: ["", "", "", ""],
                    correctIndex: 0,
                    explanation: "",
                    points: 10,
                },
            ]);
        }
        setIsPreviewLoaded(true);
    };

    // Khi chuyển lại Tab Sinh đề từ bộ thẻ
    const handleSwitchToDeck = () => {
        setActiveTab("DECK");
        setIsPreviewLoaded(previewQuestions.length > 0 && previewQuestions.some((q) => q.cardId));
    };

    // Sinh đề xem trước từ bộ thẻ
    const handleGeneratePreview = async () => {
        setGeneratingPreview(true);
        try {
            let finalCardRange: string | undefined = undefined;
            if (quizLessonId && quizScopeType === "LESSON_ONLY") {
                const currentLesson = lessons.find((l) => l.id === quizLessonId);
                const currentLessonRange = extractLessonRange(currentLesson?.title);
                if (currentLessonRange) {
                    finalCardRange = `${currentLessonRange.start}-${currentLessonRange.end}`;
                }
            }

            const questions = await generateQuizPreview(classroomId, {
                lessonId: quizLessonId,
                scopeType: quizLessonId ? quizScopeType : "CLASSROOM_ALL",
                questionCount,
                extraDeckIds: !quizLessonId && includeExtraDecks ? selectedExtraDecks : [],
                cardRange: finalCardRange,
            });

            setPreviewQuestions(questions);
            setIsPreviewLoaded(true);
        } catch (err: any) {
            alert(extractErrorMessage(err));
        } finally {
            setGeneratingPreview(false);
        }
    };

    // Tính toán số lượng thẻ khả dụng
    let availableInScope = 0;
    if (quizLessonId) {
        const curLesson = lessons.find((l) => l.id === quizLessonId);
        if (curLesson) {
            availableInScope =
                quizScopeType === "LESSON_ONLY"
                    ? getCardsCountForLesson(curLesson)
                    : getCardsCountForCumulative(curLesson);
        }
    } else {
        const classroomCards = getCardsCountForClassroomAll();
        const extraCards = selectedExtraDecks.reduce(
            (sum, did) => sum + (myDecks.find((d) => d.id === did)?.cards?.length || 0),
            0
        );
        availableInScope = classroomCards + (includeExtraDecks ? extraCards : 0);
    }

    // Xử lý lưu bài kiểm tra
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) {
            alert("Vui lòng nhập tiêu đề bài kiểm tra.");
            return;
        }

        if (activeTab === "MANUAL") {
            if (previewQuestions.length === 0) {
                alert("Vui lòng thêm ít nhất một câu hỏi.");
                return;
            }
            const invalidQ = previewQuestions.find((q) => !q.prompt.trim());
            if (invalidQ) {
                alert("Vui lòng điền đầy đủ nội dung câu hỏi cho tất cả các câu.");
                return;
            }
        }

        if (activeTab === "DECK" && !quizLessonId && includeExtraDecks && selectedExtraDecks.length === 0) {
            alert("Bạn đã bật tùy chọn 'Thêm bộ thẻ bên ngoài', vui lòng tick chọn ít nhất 1 bộ thẻ hoặc bỏ chọn.");
            return;
        }

        let finalCardRange: string | undefined = undefined;
        if (quizLessonId && quizScopeType === "LESSON_ONLY") {
            const currentLesson = lessons.find((l) => l.id === quizLessonId);
            const currentLessonRange = extractLessonRange(currentLesson?.title);
            if (currentLessonRange) {
                finalCardRange = `${currentLessonRange.start}-${currentLessonRange.end}`;
            }
        }

        setSaving(true);
        try {
            const created = await createClassroomQuiz(classroomId, {
                lessonId: quizLessonId,
                title: title.trim(),
                description: description.trim() || undefined,
                durationMinutes,
                questionCount: isPreviewLoaded && previewQuestions.length > 0 ? previewQuestions.length : questionCount,
                cardRange: finalCardRange,
                scopeType: activeTab === "MANUAL" ? "MANUAL" : quizLessonId ? quizScopeType : "CLASSROOM_ALL",
                requiredLessonId: !quizLessonId ? quizRequiredLessonId : null,
                extraDeckIds: !quizLessonId && includeExtraDecks ? selectedExtraDecks : [],
                sourceType: activeTab,
                questions: isPreviewLoaded && previewQuestions.length > 0 ? previewQuestions : undefined,
                shuffleOptions,
                shuffleQuestions,
            });

            onQuizCreated(created);
            onClose();
        } catch (err: any) {
            alert(extractErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const modalFooter = (
        <div className="flex items-center justify-between w-full">
            <div>
                {isPreviewLoaded && previewQuestions.length > 0 && (
                    <button
                        type="button"
                        onClick={() => setIsSimulatorOpen(true)}
                        className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px] text-amber-500">play_circle</span>
                        <span>Mô phỏng thi</span>
                    </button>
                )}
            </div>
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-bold text-xs transition-colors cursor-pointer"
                >
                    Hủy bỏ
                </button>
                <button
                    type="submit"
                    form="create-classroom-quiz-form"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                >
                    <span className="material-symbols-outlined text-[16px]">
                        {saving ? "hourglass_top" : "publish"}
                    </span>
                    <span>{saving ? "Đang lưu bài thi..." : "Hoàn tất & Phát hành"}</span>
                </button>
            </div>
        </div>
    );

    return (
        <>
            <Modal
                isOpen={isOpen}
                onClose={onClose}
                title="Tạo bài kiểm tra riêng cho Lớp học"
                size="3xl"
                footer={modalFooter}
            >
                <div className="space-y-5 text-xs max-h-[75vh] overflow-y-auto pr-1">
                    {/* Tab Navigation: Chọn hình thức tạo đề */}
                    <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-slate-100 border border-slate-200">
                        <button
                            type="button"
                            onClick={handleSwitchToDeck}
                            className={`flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                                activeTab === "DECK"
                                    ? "bg-white text-purple-700 shadow-sm"
                                    : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            <span className="material-symbols-outlined text-[17px]">style</span>
                            <span>1. Sinh từ Buổi học / Bộ thẻ</span>
                        </button>

                        <button
                            type="button"
                            onClick={handleSwitchToManual}
                            className={`flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                                activeTab === "MANUAL"
                                    ? "bg-white text-blue-700 shadow-sm"
                                    : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            <span className="material-symbols-outlined text-[17px]">edit_document</span>
                            <span>2. Tự soạn đề thi thủ công</span>
                        </button>
                    </div>

                    <form id="create-classroom-quiz-form" onSubmit={handleSubmit} className="space-y-4">
                        {/* Tiêu đề & Mô tả */}
                        <div className="space-y-3">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">
                                    Tiêu đề bài kiểm tra <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="Ví dụ: Kiểm tra 15 phút - Buổi 1: Từ vựng N3"
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 text-xs"
                                />
                            </div>

                            <div>
                                <label className="block font-medium text-slate-600 mb-1">
                                    Mô tả / Hướng dẫn làm bài (tùy chọn)
                                </label>
                                <input
                                    type="text"
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder="Ví dụ: Bài thi gồm 10 câu trắc nghiệm, mỗi câu 10 điểm. Không sử dụng tài liệu."
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 text-xs"
                                />
                            </div>
                        </div>

                        {/* Gán vào Buổi học */}
                        <div>
                            <label className="block font-bold text-slate-700 mb-1">Gắn vào Buổi học</label>
                            <SelectDropdown
                                value={quizLessonId ?? ""}
                                onValueChange={(nextValue) => {
                                    const val = nextValue ? Number(nextValue) : null;
                                    setQuizLessonId(val);
                                    if (val) {
                                        setQuizScopeType("LESSON_ONLY");
                                        const les = lessons.find((l) => l.id === val);
                                        if (les) {
                                            const label = formatLessonLabel(les);
                                            setTitle(`Kiểm tra 15 phút - ${label}`);
                                        }
                                    } else {
                                        setQuizScopeType("CLASSROOM_ALL");
                                        setTitle("Bài kiểm tra trắc nghiệm tổng hợp");
                                    }
                                    setIsPreviewLoaded(false);
                                }}
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 text-xs bg-white cursor-pointer"
                            >
                                <option value="">🌐 (Bài kiểm tra chung của lớp - Không gắn vào buổi lẻ)</option>
                                {lessons.map((l) => (
                                    <option key={l.id} value={l.id}>
                                        {formatLessonLabel(l)}
                                    </option>
                                ))}
                            </SelectDropdown>
                        </div>

                        {/* ===================== TAB 1: TỪ BUỔI HỌC / BỘ THẺ ===================== */}
                        {activeTab === "DECK" && (
                            <div className="space-y-4 pt-1">
                                {quizLessonId ? (
                                    /* Chọn phạm vi cho Buổi học */
                                    <div className="space-y-2">
                                        <label className="block font-bold text-slate-700">
                                            Nguồn câu hỏi cho bài kiểm tra Buổi học:
                                        </label>
                                        {(() => {
                                            const curLesson = lessons.find((l) => l.id === quizLessonId);
                                            const singleCount = curLesson ? getCardsCountForLesson(curLesson) : 0;
                                            const cumCount = curLesson ? getCardsCountForCumulative(curLesson) : 0;

                                            return (
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                    <div
                                                        onClick={() => {
                                                            setQuizScopeType("LESSON_ONLY");
                                                            setIsPreviewLoaded(false);
                                                        }}
                                                        className={`p-3 rounded-2xl border-2 transition-all cursor-pointer flex items-start gap-2.5 ${
                                                            quizScopeType === "LESSON_ONLY"
                                                                ? "border-purple-600 bg-purple-50/70 shadow-xs"
                                                                : "border-slate-200 bg-white hover:border-slate-300"
                                                        }`}
                                                    >
                                                        <input
                                                            type="radio"
                                                            name="quizScope"
                                                            checked={quizScopeType === "LESSON_ONLY"}
                                                            onChange={() => {
                                                                setQuizScopeType("LESSON_ONLY");
                                                                setIsPreviewLoaded(false);
                                                            }}
                                                            className="mt-0.5 text-purple-600"
                                                        />
                                                        <div className="space-y-0.5">
                                                            <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                                                                <span>Chỉ thẻ tại buổi này</span>
                                                                <span className="px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-800 text-[10px] font-bold">
                                                                    {singleCount} thẻ
                                                                </span>
                                                            </div>
                                                            <p className="text-[11px] text-slate-500">
                                                                Đề thi chỉ bốc từ nội dung học của riêng buổi này.
                                                            </p>
                                                        </div>
                                                    </div>

                                                    <div
                                                        onClick={() => {
                                                            setQuizScopeType("CUMULATIVE_UP_TO_LESSON");
                                                            setIsPreviewLoaded(false);
                                                        }}
                                                        className={`p-3 rounded-2xl border-2 transition-all cursor-pointer flex items-start gap-2.5 ${
                                                            quizScopeType === "CUMULATIVE_UP_TO_LESSON"
                                                                ? "border-purple-600 bg-purple-50/70 shadow-xs"
                                                                : "border-slate-200 bg-white hover:border-slate-300"
                                                        }`}
                                                    >
                                                        <input
                                                            type="radio"
                                                            name="quizScope"
                                                            checked={quizScopeType === "CUMULATIVE_UP_TO_LESSON"}
                                                            onChange={() => {
                                                                setQuizScopeType("CUMULATIVE_UP_TO_LESSON");
                                                                setIsPreviewLoaded(false);
                                                            }}
                                                            className="mt-0.5 text-purple-600"
                                                        />
                                                        <div className="space-y-0.5">
                                                            <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                                                                <span>Lũy kế từ Buổi 1</span>
                                                                <span className="px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-800 text-[10px] font-bold">
                                                                    {cumCount} thẻ
                                                                </span>
                                                            </div>
                                                            <p className="text-[11px] text-slate-500">
                                                                Bốc cuốn chiếu từ Buổi 1 đến buổi hiện tại.
                                                            </p>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                    </div>
                                ) : (
                                    /* Cấu hình bài thi chung cả lớp */
                                    <div className="space-y-3">
                                        <div className="p-3.5 rounded-2xl bg-purple-50/80 border border-purple-200/90 text-xs flex items-start gap-2.5">
                                            <span className="material-symbols-outlined text-[20px] text-purple-600 shrink-0 mt-0.5">
                                                school
                                            </span>
                                            <div className="space-y-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="font-bold text-slate-900">
                                                        Kho thẻ mặc định: Toàn bộ bài học trong lớp
                                                    </span>
                                                    <span className="px-2 py-0.5 rounded-md bg-purple-200/80 text-purple-900 font-bold text-[10px]">
                                                        {getCardsCountForClassroomAll()} thẻ
                                                    </span>
                                                </div>
                                                <p className="text-[11px] text-slate-600">
                                                    Đề thi sẽ tổng hợp kiến thức từ tất cả các buổi học của lớp, tự động lọc trùng.
                                                </p>
                                            </div>
                                        </div>

                                        {/* Điều kiện tiên quyết */}
                                        <div className="space-y-1">
                                            <label className="block font-bold text-slate-700">
                                                Yêu cầu hoàn thành trước khi thi:
                                            </label>
                                            <SelectDropdown
                                                value={quizRequiredLessonId ?? ""}
                                                onValueChange={(nextValue) => setQuizRequiredLessonId(nextValue ? Number(nextValue) : null)}
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 text-xs bg-white cursor-pointer"
                                            >
                                                <option value="">🔓 Không yêu cầu (Học viên có thể thi bất cứ lúc nào)</option>
                                                {lessons.map((l) => (
                                                    <option key={l.id} value={l.id}>
                                                        🔒 Phải hoàn thành đến {formatLessonLabel(l)} mới được làm bài thi
                                                    </option>
                                                ))}
                                            </SelectDropdown>
                                        </div>

                                        {/* Tùy chọn thêm bộ thẻ bên ngoài */}
                                        <div className="space-y-2 pt-2 border-t border-slate-100">
                                            <label className="flex items-center gap-2 cursor-pointer select-none">
                                                <input
                                                    type="checkbox"
                                                    checked={includeExtraDecks}
                                                    onChange={(e) => {
                                                        setIncludeExtraDecks(e.target.checked);
                                                        setIsPreviewLoaded(false);
                                                    }}
                                                    className="w-4 h-4 text-purple-600 rounded-md"
                                                />
                                                <span className="font-bold text-slate-700">
                                                    Chọn thêm bộ thẻ bên ngoài vào đề thi
                                                </span>
                                            </label>

                                            {includeExtraDecks && (
                                                <div className="space-y-2 pl-6 pt-1">
                                                    <div className="flex items-center justify-between text-[11px]">
                                                        <span className="text-slate-500 font-medium">
                                                            Đã chọn: <strong>{selectedExtraDecks.length} bộ thẻ ngoài</strong>
                                                        </span>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedExtraDecks(myDecks.map((d) => d.id));
                                                                    setIsPreviewLoaded(false);
                                                                }}
                                                                className="text-purple-600 font-semibold hover:underline"
                                                            >
                                                                Chọn tất cả
                                                            </button>
                                                            <span>·</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedExtraDecks([]);
                                                                    setIsPreviewLoaded(false);
                                                                }}
                                                                className="text-slate-500 font-semibold hover:underline"
                                                            >
                                                                Bỏ chọn
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <input
                                                        type="text"
                                                        value={extraDeckSearch}
                                                        onChange={(e) => setExtraDeckSearch(e.target.value)}
                                                        placeholder="🔍 Tìm kiếm bộ thẻ ngoài..."
                                                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 text-xs"
                                                    />

                                                    <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
                                                        {myDecks
                                                            .filter((d) => (d.title || "").toLowerCase().includes(extraDeckSearch.toLowerCase()))
                                                            .map((deck) => {
                                                                const isChecked = selectedExtraDecks.includes(deck.id);
                                                                return (
                                                                    <label
                                                                        key={deck.id}
                                                                        className={`p-2 px-3 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                                                            isChecked ? "bg-purple-50/50" : "hover:bg-slate-50"
                                                                        }`}
                                                                    >
                                                                        <div className="flex items-center gap-2">
                                                                            <input
                                                                                type="checkbox"
                                                                                checked={isChecked}
                                                                                onChange={(e) => {
                                                                                    setIsPreviewLoaded(false);
                                                                                    if (e.target.checked) {
                                                                                        setSelectedExtraDecks((prev) => [...prev, deck.id]);
                                                                                    } else {
                                                                                        setSelectedExtraDecks((prev) => prev.filter((id) => id !== deck.id));
                                                                                    }
                                                                                }}
                                                                                className="w-4 h-4 text-purple-600 rounded-md"
                                                                            />
                                                                            <span className="font-semibold text-slate-800 block text-xs">
                                                                                {deck.title}
                                                                            </span>
                                                                        </div>
                                                                        <span className="text-[10px] font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-md shrink-0">
                                                                            {deck.cards?.length || 0} thẻ
                                                                        </span>
                                                                    </label>
                                                                );
                                                            })}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Số câu hỏi dự thảo & Nút Xem trước */}
                                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <span className="font-bold text-slate-800 block">Số lượng câu hỏi cần sinh:</span>
                                            <span className="text-[11px] text-slate-500">
                                                Kho thẻ có {availableInScope} thẻ khả dụng
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {[5, 10, 15, 20, 30].map((num) => (
                                                <button
                                                    key={num}
                                                    type="button"
                                                    onClick={() => {
                                                        setQuestionCount(num);
                                                        setIsPreviewLoaded(false);
                                                    }}
                                                    className={`px-2.5 py-1 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                                                        questionCount === num
                                                            ? "bg-purple-600 text-white"
                                                            : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                                                    }`}
                                                >
                                                    {num}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Nút Sinh đề xem trước */}
                                    <button
                                        type="button"
                                        onClick={handleGeneratePreview}
                                        disabled={generatingPreview || availableInScope === 0}
                                        className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                                    >
                                        <span className="material-symbols-outlined text-[17px]">
                                            {generatingPreview ? "sync" : "preview"}
                                        </span>
                                        <span>
                                            {generatingPreview
                                                ? "Đang sinh đề thi dự thảo..."
                                                : isPreviewLoaded
                                                ? "Sinh lại bộ câu hỏi ngẫu nhiên khác"
                                                : "Sinh đề & Xem trước nội dung câu hỏi"}
                                        </span>
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* ===================== CÀI ĐẶT THỜI GIAN & ĐẢO ĐỀ ===================== */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1.5">
                                    Thời gian làm bài:
                                </label>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {[5, 10, 15, 20, 30, 45].map((mins) => (
                                        <button
                                            key={mins}
                                            type="button"
                                            onClick={() => setDurationMinutes(mins)}
                                            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-colors cursor-pointer ${
                                                durationMinutes === mins
                                                    ? "bg-blue-600 text-white shadow-xs"
                                                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                                            }`}
                                        >
                                            {mins}p
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="space-y-2 pt-2 md:pt-0 border-t md:border-t-0 md:border-l border-slate-200/80 md:pl-4">
                                <label className="block font-bold text-slate-700 mb-1">
                                    Tùy chọn đề thi:
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={shuffleQuestions}
                                        onChange={(e) => setShuffleQuestions(e.target.checked)}
                                        className="w-4 h-4 text-blue-600 rounded-md"
                                    />
                                    <span className="font-semibold text-slate-700">Xáo trộn thứ tự câu hỏi</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={shuffleOptions}
                                        onChange={(e) => setShuffleOptions(e.target.checked)}
                                        className="w-4 h-4 text-blue-600 rounded-md"
                                    />
                                    <span className="font-semibold text-slate-700">Xáo trộn đáp án A-B-C-D</span>
                                </label>
                            </div>
                        </div>

                        {/* ===================== TRÌNH CHỈNH SỬA CÂU HỎI (KHI ĐÃ CÓ ĐỀ) ===================== */}
                        {isPreviewLoaded && previewQuestions.length > 0 && (
                            <div className="space-y-3 pt-2 border-t border-slate-200">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                                            <span className="material-symbols-outlined text-[18px] text-blue-600">edit_note</span>
                                            <span>Trình tùy chỉnh câu hỏi & đáp án</span>
                                        </h3>
                                        <p className="text-[11px] text-slate-500">
                                            Bạn có thể sửa câu hỏi, thay đổi đáp án hoặc tích chọn đáp án đúng theo ý mình.
                                        </p>
                                    </div>

                                    {/* Nút mô phỏng làm bài */}
                                    <button
                                        type="button"
                                        onClick={() => setIsSimulatorOpen(true)}
                                        className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                                    >
                                        <span className="material-symbols-outlined text-[16px] text-amber-400">play_circle</span>
                                        <span>Mô phỏng thi</span>
                                    </button>
                                </div>

                                <QuizQuestionEditor
                                    questions={previewQuestions}
                                    onChange={setPreviewQuestions}
                                />
                            </div>
                        )}
                    </form>
                </div>
            </Modal>

            {/* Modal mô phỏng bài thi cho giáo viên */}
            <QuizSimulatorModal
                isOpen={isSimulatorOpen}
                onClose={() => setIsSimulatorOpen(false)}
                title={title}
                durationMinutes={durationMinutes}
                questions={previewQuestions}
            />
        </>
    );
};
