import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { FolderFilterDropdown } from "@/features/folders/components/FolderFilterDropdown";
import {
    buildFolderMap,
    collectSubtreeFolderIds,
    flattenFolders,
} from "@/features/folders/components/folderTree";
import { QuizQuestionEditor } from "@/features/classroom/components/QuizQuestionEditor";
import { QuizSimulatorModal } from "@/features/classroom/components/QuizSimulatorModal";
import {
    QUESTION_TYPES,
    QUESTION_TYPE_LABELS,
    capabilityCount,
    toggleQuestionType,
} from "../quizUtils";
import {
    createCustomQuiz,
    fetchCustomQuiz,
    fetchMultiDeckCapabilities,
    previewCustomQuizQuestions,
    updateCustomQuiz,
} from "@/services/customQuizService";
import { extractErrorMessage } from "@/services/apiClient";
import type { Deck, FolderNode } from "@/types/api.types";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import type { QuizCustomQuestion } from "@/types/classroom.types";
import type {
    CustomQuizFixedQuestion,
    CustomQuizGenerationMode,
    CustomQuizItem,
    MultiDeckCapabilities,
    QuizQuestionType,
} from "@/types/quiz.types";

const LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;
const QUESTION_COUNT_PRESETS = [10, 20, 30, 50] as const;
const TIME_PRESETS: { label: string; seconds: number | null }[] = [
    { label: "Tự động (30s/câu)", seconds: null },
    { label: "5p", seconds: 5 * 60 },
    { label: "10p", seconds: 10 * 60 },
    { label: "15p", seconds: 15 * 60 },
    { label: "20p", seconds: 20 * 60 },
    { label: "30p", seconds: 30 * 60 },
    { label: "45p", seconds: 45 * 60 },
];

const FOLDER_ALL = "__all__";
const FOLDER_NONE = "__none__";
const FOLDER_SHARED = "__shared__";

function normalizeTermKey(term: string): string {
    return term
        .replace(/～/g, "\uE000")
        .normalize("NFKC")
        .replace(/\uE000/g, "～")
        .trim();
}

const createBlankQuestion = (): QuizCustomQuestion => ({
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    prompt: "",
    reading: "",
    options: ["", "", "", ""],
    correctIndex: 0,
    explanation: "",
    points: 10,
});

interface CreateCustomQuizModalProps {
    isOpen: boolean;
    onClose: () => void;
    decks: Deck[];
    folders?: FolderNode[];
    initialSourceDeckIds?: string[];
    editingQuiz?: CustomQuizItem | null;
    onSaved: (quiz: CustomQuizItem, startImmediately: boolean) => void;
}

export const CreateCustomQuizModal: React.FC<CreateCustomQuizModalProps> = ({
    isOpen,
    onClose,
    decks,
    folders = [],
    initialSourceDeckIds = [],
    editingQuiz = null,
    onSaved,
}) => {
    const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
    const [sourceFolderFilter, setSourceFolderFilter] = useState<string>(FOLDER_ALL);
    const [onlySelected, setOnlySelected] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");

    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [level, setLevel] = useState<string>("N5");
    const [levelTouched, setLevelTouched] = useState(false);
    const [generationMode, setGenerationMode] = useState<CustomQuizGenerationMode>("DYNAMIC");
    const [questionCount, setQuestionCount] = useState<number>(20);
    const [timeLimitSeconds, setTimeLimitSeconds] = useState<number | null>(null);
    const [questionTypes, setQuestionTypes] = useState<QuizQuestionType[]>(["meaning"]);
    const [shuffleQuestions, setShuffleQuestions] = useState(true);
    const [shuffleOptions, setShuffleOptions] = useState(true);

    const [fixedQuestions, setFixedQuestions] = useState<QuizCustomQuestion[]>(() => [createBlankQuestion()]);
    const [generatingDraft, setGeneratingDraft] = useState(false);
    const [simulatorOpen, setSimulatorOpen] = useState(false);

    const [multiCaps, setMultiCaps] = useState<MultiDeckCapabilities | null>(null);
    const [capsLoading, setCapsLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const wasOpenRef = useRef(false);

    // Khởi tạo / nạp lại khi mở modal
    useEffect(() => {
        if (!isOpen) {
            wasOpenRef.current = false;
            return;
        }
        if (wasOpenRef.current) return;
        wasOpenRef.current = true;
        setError("");
        setSearchQuery("");
        setOnlySelected(false);
        setSourceFolderFilter(FOLDER_ALL);

        if (editingQuiz) {
            setSelectedSourceIds(editingQuiz.sourceDecks.map((d) => d.id));
            setTitle(editingQuiz.title);
            setDescription(editingQuiz.description ?? "");
            setLevel(editingQuiz.level);
            setLevelTouched(true);
            setGenerationMode(editingQuiz.generationMode);
            setQuestionCount(editingQuiz.questionCount);
            setTimeLimitSeconds(editingQuiz.timeLimitSeconds);
            setQuestionTypes(editingQuiz.questionTypes.length > 0 ? [...editingQuiz.questionTypes] : ["meaning"]);
            setShuffleQuestions(editingQuiz.shuffleQuestions);
            setShuffleOptions(editingQuiz.shuffleOptions);
            if (editingQuiz.generationMode === "FIXED") {
                void fetchCustomQuiz(editingQuiz.id)
                    .then((detail) => {
                        if (detail.fixedQuestions && detail.fixedQuestions.length > 0) {
                            setFixedQuestions(
                                detail.fixedQuestions.map((fq) => ({
                                    id: fq.id || `q_${Math.random().toString(36).slice(2, 7)}`,
                                    cardId: fq.cardId ?? null,
                                    questionType: fq.type,
                                    prompt: fq.prompt,
                                    reading: fq.reading ?? "",
                                    options: [...fq.options],
                                    correctIndex: fq.correctIndex,
                                    explanation: fq.explanation ?? "",
                                    points: 10,
                                }))
                            );
                        }
                    })
                    .catch(() => {});
            } else {
                setFixedQuestions([createBlankQuestion()]);
            }
        } else {
            setSelectedSourceIds(initialSourceDeckIds);
            setTitle("");
            setDescription("");
            setLevel("N5");
            setLevelTouched(false);
            setGenerationMode("DYNAMIC");
            setQuestionCount(20);
            setTimeLimitSeconds(null);
            setQuestionTypes(["meaning"]);
            setShuffleQuestions(true);
            setShuffleOptions(true);
            setFixedQuestions([createBlankQuestion()]);
        }
    }, [isOpen, editingQuiz, initialSourceDeckIds]);

    // Tải năng lực câu hỏi trên các bộ thẻ đã chọn: chờ ngừng tick 300 ms, không gọi API mỗi lần tick một bộ
    const selectedKey = selectedSourceIds.join(",");
    const debouncedKey = useDebouncedValue(selectedKey, 300);
    useEffect(() => {
        if (!isOpen) return;
        if (!debouncedKey) {
            setMultiCaps(null);
            return;
        }
        let cancelled = false;
        setCapsLoading(true);
        fetchMultiDeckCapabilities(debouncedKey.split(","))
            .then((res) => {
                if (!cancelled) setMultiCaps(res);
            })
            .catch(() => {
                if (!cancelled) setMultiCaps(null);
            })
            .finally(() => {
                if (!cancelled) setCapsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, debouncedKey]);

    const ownedFolders = useMemo(() => folders.filter((f) => f.access !== "viewer"), [folders]);
    const flatFolders = useMemo(() => flattenFolders(ownedFolders), [ownedFolders]);
    const folderMap = useMemo(() => buildFolderMap(ownedFolders), [ownedFolders]);

    const folderFilterStats = useMemo(() => {
        let noFolderCount = 0;
        let sharedCount = 0;
        for (const d of decks) {
            if (d.access !== "owner") sharedCount++;
            else if (!d.folderId) noFolderCount++;
        }
        const byFolderId = new Map<string, number>();
        for (const f of flatFolders) {
            const subtreeIds = collectSubtreeFolderIds(ownedFolders, f.id);
            const count = decks.filter((d) => d.folderId && subtreeIds.has(d.folderId)).length;
            byFolderId.set(f.id, count);
        }
        return { noFolderCount, sharedCount, byFolderId };
    }, [decks, flatFolders, ownedFolders]);

    const activeFolderFilter = useMemo(() => {
        if (
            sourceFolderFilter === FOLDER_ALL ||
            sourceFolderFilter === FOLDER_NONE ||
            sourceFolderFilter === FOLDER_SHARED
        ) {
            return sourceFolderFilter;
        }
        return folderMap.has(sourceFolderFilter) ? sourceFolderFilter : FOLDER_ALL;
    }, [sourceFolderFilter, folderMap]);

    const allowedSubtreeIds = useMemo(() => {
        if (
            activeFolderFilter === FOLDER_ALL ||
            activeFolderFilter === FOLDER_NONE ||
            activeFolderFilter === FOLDER_SHARED
        ) {
            return null;
        }
        return collectSubtreeFolderIds(ownedFolders, activeFolderFilter);
    }, [activeFolderFilter, ownedFolders]);

    const selectedIdSet = useMemo(() => new Set(selectedSourceIds), [selectedSourceIds]);

    const filteredDecks = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return decks.filter((d) => {
            if (onlySelected && !selectedIdSet.has(d.id)) return false;
            if (activeFolderFilter === FOLDER_NONE) {
                if (d.access !== "owner" || d.folderId) return false;
            } else if (activeFolderFilter === FOLDER_SHARED) {
                if (d.access === "owner") return false;
            } else if (allowedSubtreeIds) {
                if (!d.folderId || !allowedSubtreeIds.has(d.folderId)) return false;
            }
            if (!q) return true;
            const folderTitle = d.folderId ? (folderMap.get(d.folderId)?.title ?? "") : "";
            return (
                d.title.toLowerCase().includes(q) ||
                (d.level ?? "").toLowerCase().includes(q) ||
                folderTitle.toLowerCase().includes(q)
            );
        });
    }, [decks, onlySelected, selectedIdSet, activeFolderFilter, allowedSubtreeIds, searchQuery, folderMap]);

    const effectiveSourceDecks = useMemo(() => {
        const map = new Map(decks.map((d) => [d.id, d]));
        return selectedSourceIds.map((id) => map.get(id)).filter((d): d is Deck => Boolean(d));
    }, [decks, selectedSourceIds]);

    const localDistinctTerms = useMemo(() => {
        const terms = new Set<string>();
        let rawTotal = 0;
        for (const d of effectiveSourceDecks) {
            for (const c of d.cards ?? []) {
                rawTotal++;
                const k = normalizeTermKey(c.term);
                if (k) terms.add(k);
            }
        }
        return { rawTotal, distinct: terms.size };
    }, [effectiveSourceDecks]);

    const suggestedTitle = useMemo(() => {
        if (effectiveSourceDecks.length === 0) return "";
        if (effectiveSourceDecks.length === 1) return `Đề kiểm tra: ${effectiveSourceDecks[0].title}`;
        if (effectiveSourceDecks.length === 2) {
            return `Đề tổng hợp: ${effectiveSourceDecks[0].title} + ${effectiveSourceDecks[1].title}`;
        }
        return `Đề tổng hợp: ${effectiveSourceDecks[0].title} + ${effectiveSourceDecks.length - 1} bộ khác`;
    }, [effectiveSourceDecks]);

    const displayLevel = levelTouched ? level : effectiveSourceDecks[0]?.level || level;

    const toggleSourceDeck = (deckId: string) => {
        setSelectedSourceIds((prev) =>
            prev.includes(deckId) ? prev.filter((id) => id !== deckId) : [...prev, deckId]
        );
    };

    const allFilteredSelected =
        filteredDecks.length > 0 && filteredDecks.every((d) => selectedIdSet.has(d.id));

    const handleToggleFilteredGroup = () => {
        if (filteredDecks.length === 0) return;
        const filteredIds = new Set(filteredDecks.map((d) => d.id));
        if (allFilteredSelected) {
            setSelectedSourceIds((prev) => prev.filter((id) => !filteredIds.has(id)));
        } else {
            setSelectedSourceIds((prev) => {
                const existing = new Set(prev);
                const additions = filteredDecks.map((d) => d.id).filter((id) => !existing.has(id));
                return [...prev, ...additions];
            });
        }
    };

    const handleGenerateDraftQuestions = async () => {
        if (selectedSourceIds.length === 0) {
            setError("Hãy chọn ít nhất 1 bộ thẻ ở cột bên trái để sinh câu hỏi nháp.");
            return;
        }
        setGeneratingDraft(true);
        setError("");
        try {
            const draft = await previewCustomQuizQuestions(
                selectedSourceIds,
                questionCount,
                questionTypes.length > 0 ? questionTypes : ["meaning"]
            );
            if (draft.length === 0) {
                setError("Các bộ thẻ đã chọn chưa đủ dữ liệu để sinh câu hỏi trắc nghiệm.");
                return;
            }
            setFixedQuestions(
                draft.map((q) => ({
                    id: q.id || `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    cardId: q.cardId ?? null,
                    questionType: q.type,
                    prompt: q.prompt,
                    reading: q.reading ?? "",
                    options: [...q.options],
                    correctIndex: q.correctIndex,
                    explanation: q.explanation ?? "",
                    points: 10,
                }))
            );
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setGeneratingDraft(false);
        }
    };

    const handleSubmit = async (startImmediately: boolean) => {
        const finalTitle = (title.trim() || suggestedTitle).trim();
        if (!finalTitle) {
            setError("Vui lòng nhập tên bài kiểm tra.");
            return;
        }
        if (generationMode === "DYNAMIC" && selectedSourceIds.length === 0) {
            setError("Chế độ Đề động cần chọn ít nhất 1 bộ thẻ nguồn ở cột bên trái.");
            return;
        }
        if (generationMode === "DYNAMIC" && questionTypes.length === 0) {
            setError("Vui lòng chọn ít nhất 1 dạng câu hỏi.");
            return;
        }

        let mappedFixed: CustomQuizFixedQuestion[] | undefined;
        if (generationMode === "FIXED") {
            if (fixedQuestions.length === 0) {
                setError("Đề cố định cần có ít nhất 1 câu hỏi.");
                return;
            }
            mappedFixed = [];
            for (let i = 0; i < fixedQuestions.length; i++) {
                const q = fixedQuestions[i];
                const prompt = q.prompt.trim();
                if (!prompt) {
                    setError(`Câu hỏi số ${i + 1} chưa có nội dung.`);
                    return;
                }
                const cleanOpts = q.options.map((o) => o.trim());
                if (cleanOpts.some((o) => !o)) {
                    setError(`Câu hỏi số ${i + 1} có phương án trả lời đang bỏ trống.`);
                    return;
                }
                if (new Set(cleanOpts).size !== cleanOpts.length) {
                    setError(`Câu hỏi số ${i + 1} có các phương án trả lời bị trùng nhau.`);
                    return;
                }
                mappedFixed.push({
                    id: q.id,
                    cardId: q.cardId || undefined,
                    prompt,
                    reading: q.reading?.trim() || undefined,
                    options: cleanOpts,
                    correctIndex: q.correctIndex >= 0 && q.correctIndex < cleanOpts.length ? q.correctIndex : 0,
                    explanation: q.explanation?.trim() || undefined,
                    type: (q.questionType as QuizQuestionType | undefined) || "meaning",
                });
            }
        }

        const maxDynamic = (multiCaps?.distinctTerms ?? localDistinctTerms.distinct) > 0
            ? Math.min(100, multiCaps?.distinctTerms ?? localDistinctTerms.distinct)
            : 100;
        const effectiveQuestionCount = Math.min(questionCount, maxDynamic);

        setSubmitting(true);
        setError("");
        try {
            const payload = {
                title: finalTitle,
                description: description.trim() || null,
                level: displayLevel,
                sourceDeckIds: selectedSourceIds,
                questionCount: generationMode === "FIXED" ? fixedQuestions.length : effectiveQuestionCount,
                timeLimitSeconds,
                questionTypes: questionTypes.length > 0 ? questionTypes : (["meaning"] as QuizQuestionType[]),
                generationMode,
                fixedQuestions: mappedFixed,
                shuffleQuestions,
                shuffleOptions,
            };
            const saved = editingQuiz
                ? await updateCustomQuiz(editingQuiz.id, payload)
                : await createCustomQuiz(payload);
            onSaved(saved, startImmediately);
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setSubmitting(false);
        }
    };

    const distinctCount = multiCaps?.distinctTerms ?? localDistinctTerms.distinct;
    const rawCardCount = multiCaps?.totalCards ?? localDistinctTerms.rawTotal;
    const simulatorMinutes = timeLimitSeconds
        ? Math.max(1, Math.round(timeLimitSeconds / 60))
        : Math.max(1, Math.ceil((fixedQuestions.length * 30) / 60));

    return (
        <>
            <Modal
                isOpen={isOpen}
                onClose={onClose}
                size="3xl"
                icon="assignment_add"
                title={editingQuiz ? "Chỉnh sửa bài kiểm tra" : "Tạo bài kiểm tra riêng"}
                closeOnBackdrop={!submitting}
                footer={
                    <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                        <div className="text-xs text-slate-500">
                            {selectedSourceIds.length > 0 ? (
                                <span>
                                    Nguồn đã chọn:{" "}
                                    <strong className="text-slate-800">{selectedSourceIds.length} bộ thẻ</strong>{" "}
                                    · <strong className="text-blue-700">{distinctCount} từ vựng duy nhất</strong>
                                    {rawCardCount > distinctCount && (
                                        <span className="text-slate-400"> (gộp từ {rawCardCount} thẻ)</span>
                                    )}
                                </span>
                            ) : generationMode === "FIXED" ? (
                                <span>Đề tự soạn cố định: <strong className="text-slate-800">{fixedQuestions.length} câu hỏi</strong></span>
                            ) : (
                                <span>Chọn ít nhất 1 bộ thẻ ở cột trái</span>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
                                Hủy
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => void handleSubmit(false)}
                                disabled={submitting}
                                isLoading={submitting}
                            >
                                {editingQuiz ? "Lưu thay đổi" : "Lưu bài kiểm tra"}
                            </Button>
                            <Button
                                type="button"
                                variant="primary"
                                onClick={() => void handleSubmit(true)}
                                disabled={submitting}
                                isLoading={submitting}
                            >
                                <span className="material-symbols-outlined text-[18px]">play_arrow</span>
                                <span>{editingQuiz ? "Lưu & Vào thi" : "Lưu & Vào thi ngay"}</span>
                            </Button>
                        </div>
                    </div>
                }
            >
                <div className="flex flex-col gap-4">
                    {error && (
                        <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                            {error}
                        </div>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                        {/* CỘT TRÁI: CHỌN BỘ THẺ NGUỒN */}
                        <div className="lg:col-span-5 p-4 rounded-2xl bg-slate-50 border border-slate-200/90 flex flex-col gap-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                    1. Chọn bộ thẻ nguồn
                                </span>
                                <div className="flex items-center gap-1.5">
                                    {selectedSourceIds.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setSelectedSourceIds([])}
                                            className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                                        >
                                            Xoá chọn
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setOnlySelected((v) => !v)}
                                        disabled={selectedSourceIds.length === 0 && !onlySelected}
                                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition-colors ${
                                            onlySelected
                                                ? "bg-blue-600 text-white cursor-pointer"
                                                : selectedSourceIds.length > 0
                                                  ? "bg-blue-100 text-blue-800 hover:bg-blue-200 cursor-pointer"
                                                  : "bg-blue-100/70 text-blue-700/80 cursor-default"
                                        }`}
                                    >
                                        Đã chọn {selectedSourceIds.length}
                                    </button>
                                </div>
                            </div>

                            <div className="relative">
                                <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[16px]">
                                    search
                                </span>
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Tìm bộ thẻ theo tên, cấp độ..."
                                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>

                            {(flatFolders.length > 0 || folderFilterStats.sharedCount > 0) && (
                                <div className="flex items-center gap-1.5">
                                    <div className="relative flex-1 min-w-0">
                                        <FolderFilterDropdown
                                            ariaLabel="Lọc bộ thẻ nguồn theo thư mục"
                                            icon="folder"
                                            value={activeFolderFilter}
                                            folders={ownedFolders}
                                            folderLabel={(f) => `${f.title} (${folderFilterStats.byFolderId.get(f.id) ?? 0})`}
                                            beforeFolders={[
                                                { value: FOLDER_ALL, label: `Tất cả thư mục (${decks.length})`, icon: "folder_open" },
                                            ]}
                                            afterFolders={[
                                                {
                                                    value: FOLDER_NONE,
                                                    label: `Ngoài cùng (Không thư mục) (${folderFilterStats.noFolderCount})`,
                                                    count: folderFilterStats.noFolderCount,
                                                },
                                                {
                                                    value: FOLDER_SHARED,
                                                    label: `Được chia sẻ / Cộng đồng (${folderFilterStats.sharedCount})`,
                                                    count: folderFilterStats.sharedCount,
                                                },
                                            ].filter((opt) => opt.count > 0)}
                                            onChange={setSourceFolderFilter}
                                            fieldClassName="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 font-medium"
                                        />
                                    </div>
                                    {filteredDecks.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={handleToggleFilteredGroup}
                                            className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                                allFilteredSelected
                                                    ? "bg-slate-200/80 border-slate-300 text-slate-800 hover:bg-slate-200"
                                                    : "bg-white border-slate-200 text-blue-700 hover:bg-blue-50 hover:border-blue-300"
                                            }`}
                                        >
                                            {allFilteredSelected ? "Bỏ nhóm" : `Chọn (${filteredDecks.length})`}
                                        </button>
                                    )}
                                </div>
                            )}

                            <div className="max-h-[380px] overflow-y-auto space-y-2 pr-1">
                                {filteredDecks.length === 0 ? (
                                    <p className="text-xs text-slate-500 text-center py-8">
                                        Không tìm thấy bộ thẻ nào phù hợp.
                                    </p>
                                ) : (
                                    filteredDecks.map((d) => {
                                        const checked = selectedIdSet.has(d.id);
                                        const folderName = d.folderId ? folderMap.get(d.folderId)?.title : null;
                                        return (
                                            <label
                                                key={d.id}
                                                className={`flex items-start gap-2.5 p-3 rounded-xl border transition-all cursor-pointer ${
                                                    checked
                                                        ? "border-blue-500 bg-blue-50/80 shadow-2xs"
                                                        : "border-slate-200 bg-white hover:border-slate-300"
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => toggleSourceDeck(d.id)}
                                                    className="mt-0.5 w-4 h-4 accent-blue-600 rounded shrink-0"
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <div className="text-xs font-bold text-slate-900 truncate">{d.title}</div>
                                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                                                        <span className="font-bold text-slate-700">{d.level}</span>
                                                        <span>·</span>
                                                        <span>{d.cards.length} thẻ</span>
                                                        {folderName && (
                                                            <>
                                                                <span>·</span>
                                                                <span className="truncate max-w-[130px]">📁 {folderName}</span>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            </label>
                                        );
                                    })
                                )}
                            </div>
                        </div>

                        {/* CỘT PHẢI: CẤU HÌNH ĐỀ KIỂM TRA */}
                        <div className="lg:col-span-7 flex flex-col gap-4">
                            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 space-y-3.5">
                                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                                    2. Thông tin & Cơ chế phát đề
                                </span>

                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                                    <div className="sm:col-span-9">
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                                            Tên bài kiểm tra
                                        </label>
                                        <input
                                            type="text"
                                            value={title}
                                            onChange={(e) => setTitle(e.target.value)}
                                            placeholder={suggestedTitle || "Ví dụ: Đề tổng hợp Từ vựng N2 Chương 1–3"}
                                            maxLength={200}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        />
                                    </div>
                                    <div className="sm:col-span-3">
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                                            Cấp độ
                                        </label>
                                        <select
                                            value={displayLevel}
                                            onChange={(e) => {
                                                setLevel(e.target.value);
                                                setLevelTouched(true);
                                            }}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            {LEVELS.map((lvl) => (
                                                <option key={lvl} value={lvl}>
                                                    {lvl}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        Mô tả / Ghi chú phạm vi ôn tập (không bắt buộc)
                                    </label>
                                    <input
                                        type="text"
                                        value={description}
                                        onChange={(e) => setDescription(e.target.value)}
                                        placeholder="Ví dụ: Kiểm tra độ thuộc bài tổng hợp trước kỳ thi thử..."
                                        maxLength={500}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>

                                {/* Chọn chế độ DYNAMIC vs FIXED */}
                                <div>
                                    <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                                        Cơ chế phát đề
                                    </span>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => setGenerationMode("DYNAMIC")}
                                            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                                generationMode === "DYNAMIC"
                                                    ? "border-2 border-blue-600 bg-blue-50/60 shadow-2xs"
                                                    : "border-slate-200 bg-slate-50/50 hover:bg-slate-50"
                                            }`}
                                        >
                                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                                                <span className="material-symbols-outlined text-[16px] text-blue-600">autorenew</span>
                                                <span>Đề động (Khuyên dùng)</span>
                                            </div>
                                            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                                                Mỗi lần vào thi tự bốc câu mới phân bổ đều giữa các bộ thẻ nguồn để kiểm tra độ thuộc bài.
                                            </p>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setGenerationMode("FIXED")}
                                            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                                generationMode === "FIXED"
                                                    ? "border-2 border-blue-600 bg-blue-50/60 shadow-2xs"
                                                    : "border-slate-200 bg-slate-50/50 hover:bg-slate-50"
                                            }`}
                                        >
                                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                                                <span className="material-symbols-outlined text-[16px] text-amber-600">edit_note</span>
                                                <span>Đề cố định & Tùy chỉnh</span>
                                            </div>
                                            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                                                Xem trước, chỉnh sửa câu hỏi & đáp án (hoặc tự soạn đề). Mọi người chia sẻ sẽ làm đúng 1 đề này.
                                            </p>
                                        </button>
                                    </div>
                                </div>

                                {/* Thời gian thi */}
                                <div>
                                    <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                                        Thời gian làm bài (ở chế độ Thi tính giờ)
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {TIME_PRESETS.map((preset) => {
                                            const active = timeLimitSeconds === preset.seconds;
                                            return (
                                                <button
                                                    key={preset.label}
                                                    type="button"
                                                    onClick={() => setTimeLimitSeconds(preset.seconds)}
                                                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                                        active
                                                            ? "border-blue-600 bg-blue-600 text-white"
                                                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                                    }`}
                                                >
                                                    {preset.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>

                            {/* KHỐI CẤU HÌNH CHI TIẾT THEO CHẾ ĐỘ */}
                            {generationMode === "DYNAMIC" ? (
                                <div className="p-4 rounded-2xl bg-white border border-slate-200/90 space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                            3. Số câu & Dạng câu hỏi mỗi lượt
                                        </span>
                                        {(capsLoading || selectedKey !== debouncedKey) && (
                                            <span className="text-[11px] text-slate-400">Đang tính số thẻ đáp ứng...</span>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                        {(() => {
                                            const maxDynamicQuestions = distinctCount > 0 ? Math.min(100, distinctCount) : 100;
                                            const effectiveQuestionCount = Math.min(questionCount, maxDynamicQuestions);
                                            return (
                                                <>
                                                    {QUESTION_COUNT_PRESETS.map((n) => {
                                                        const overLimit = distinctCount > 0 && n > maxDynamicQuestions;
                                                        const active = effectiveQuestionCount === n && !overLimit;
                                                        return (
                                                            <button
                                                                key={n}
                                                                type="button"
                                                                disabled={overLimit}
                                                                title={overLimit ? `Kho thẻ nguồn hiện có tối đa ${maxDynamicQuestions} câu` : undefined}
                                                                onClick={() => setQuestionCount(n)}
                                                                className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                                                                    overLimit
                                                                        ? "border-slate-200 bg-slate-50 text-slate-400 opacity-60 cursor-not-allowed"
                                                                        : active
                                                                          ? "border-blue-600 bg-blue-600 text-white cursor-pointer"
                                                                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer"
                                                                }`}
                                                            >
                                                                {n} câu
                                                            </button>
                                                        );
                                                    })}
                                                    <label className="inline-flex items-center gap-2 ml-auto text-xs text-slate-600">
                                                        <span>Tự nhập{distinctCount > 0 ? ` (tối đa ${maxDynamicQuestions})` : ""}:</span>
                                                        <input
                                                            type="number"
                                                            min={1}
                                                            max={maxDynamicQuestions}
                                                            value={effectiveQuestionCount}
                                                            onChange={(e) => {
                                                                const v = Math.floor(Number(e.target.value));
                                                                if (Number.isFinite(v)) {
                                                                    setQuestionCount(Math.min(maxDynamicQuestions, Math.max(1, v)));
                                                                }
                                                            }}
                                                            className="w-16 px-2 py-1 rounded-lg border border-slate-200 text-right font-bold text-slate-900"
                                                        />
                                                    </label>
                                                </>
                                            );
                                        })()}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {QUESTION_TYPES.map((type) => {
                                            const count = capabilityCount(multiCaps?.capabilities ?? null, type);
                                            const disabled = selectedSourceIds.length > 0 && multiCaps !== null && count === 0;
                                            const checked = !disabled && questionTypes.includes(type);
                                            return (
                                                <label
                                                    key={type}
                                                    className={`relative group flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs transition-all ${
                                                        disabled
                                                            ? "border-slate-200 bg-slate-50 opacity-55 cursor-not-allowed"
                                                            : checked
                                                              ? "border-blue-500 bg-blue-50/70 font-semibold text-blue-900 cursor-pointer"
                                                              : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                                                    }`}
                                                >
                                                    <span className="flex items-center gap-2 min-w-0">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            disabled={disabled}
                                                            onChange={(e) =>
                                                                setQuestionTypes(toggleQuestionType(questionTypes, type, e.target.checked))
                                                            }
                                                            className="accent-blue-600 rounded"
                                                        />
                                                        <span className="truncate">{QUESTION_TYPE_LABELS[type]}</span>
                                                    </span>
                                                    {count !== null && (
                                                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-600 shrink-0">
                                                            {count} thẻ
                                                        </span>
                                                    )}
                                                    <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-75 z-50">
                                                        {QUESTION_TYPE_LABELS[type]}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <div className="p-4 rounded-2xl bg-white border border-slate-200/90 space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                                                3. Trình xem trước & Tùy chỉnh câu hỏi
                                            </span>
                                            <p className="text-[11px] text-slate-500">
                                                Bốc câu hỏi nháp từ các bộ thẻ bên trái rồi chỉnh sửa theo ý bạn, hoặc tự thêm câu hỏi mới.
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                disabled={generatingDraft || selectedSourceIds.length === 0}
                                                onClick={() => void handleGenerateDraftQuestions()}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                                            >
                                                <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
                                                <span>{generatingDraft ? "Đang sinh đề..." : `Rút ${questionCount} câu từ bộ thẻ`}</span>
                                            </button>
                                            <button
                                                type="button"
                                                disabled={fixedQuestions.length === 0}
                                                onClick={() => setSimulatorOpen(true)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
                                            >
                                                <span className="material-symbols-outlined text-[16px] text-amber-400">play_circle</span>
                                                <span>Mô phỏng thi</span>
                                            </button>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/80">
                                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={shuffleQuestions}
                                                onChange={(e) => setShuffleQuestions(e.target.checked)}
                                                className="accent-blue-600 rounded"
                                            />
                                            <span>Xáo trộn thứ tự câu hỏi</span>
                                        </label>
                                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={shuffleOptions}
                                                onChange={(e) => setShuffleOptions(e.target.checked)}
                                                className="accent-blue-600 rounded"
                                            />
                                            <span>Xáo trộn đáp án A-B-C-D</span>
                                        </label>
                                        <label className="inline-flex items-center gap-1.5 ml-auto">
                                            <span className="text-slate-500">Số câu muốn rút:</span>
                                            <input
                                                type="number"
                                                min={1}
                                                max={100}
                                                value={questionCount}
                                                onChange={(e) => {
                                                    const v = Math.floor(Number(e.target.value));
                                                    if (Number.isFinite(v)) setQuestionCount(Math.min(100, Math.max(1, v)));
                                                }}
                                                className="w-14 px-2 py-0.5 rounded border border-slate-200 bg-white text-right font-bold"
                                            />
                                        </label>
                                    </div>

                                    <div className="max-h-[340px] overflow-y-auto pr-1">
                                        <QuizQuestionEditor questions={fixedQuestions} onChange={setFixedQuestions} />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </Modal>

            <QuizSimulatorModal
                isOpen={simulatorOpen}
                onClose={() => setSimulatorOpen(false)}
                title={title.trim() || suggestedTitle || "Bài kiểm tra mới"}
                durationMinutes={simulatorMinutes}
                questions={fixedQuestions}
            />
        </>
    );
};
