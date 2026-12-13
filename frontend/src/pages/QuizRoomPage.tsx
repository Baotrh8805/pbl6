import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useDialog } from "@/components/ui/dialogContext";
import { FolderFilterDropdown } from "@/features/folders/components/FolderFilterDropdown";
import {
    buildFolderMap,
    collectSubtreeFolderIds,
    flattenFolders,
} from "@/features/folders/components/folderTree";
import { CreateCustomQuizModal } from "@/features/quiz/components/CreateCustomQuizModal";
import { ShareCustomQuizModal } from "@/features/quiz/components/ShareCustomQuizModal";
import { CustomQuizHistoryModal } from "@/features/quiz/components/CustomQuizHistoryModal";
import { modeLabel } from "@/features/quiz/quizUi";
import { QUESTION_TYPE_LABELS } from "@/features/quiz/quizUtils";
import { fetchDecks } from "@/services/deckService";
import { fetchFolders } from "@/services/folderService";
import {
    deleteOrLeaveCustomQuiz,
    fetchCustomQuizSamplePreview,
    fetchCustomQuizzes,
} from "@/services/customQuizService";
import {
    fetchQuizPreview,
    fetchQuizResultHistory,
} from "@/services/studyService";
import { extractErrorMessage } from "@/services/apiClient";
import { JLPT_LEVELS, secondsLeft } from "@/lib/deckUtils";
import { useAsync } from "@/lib/useAsync";
import { Ruby } from "@/lib/ja";
import type { Deck, FolderNode, QuizResult } from "@/types/api.types";
import type { CustomQuizItem, PagedQuizResults, TypedQuestion } from "@/types/quiz.types";

const SECONDS_PER_Q = 30;
const FOLDER_ALL = "__all__";
const FOLDER_NONE = "__none__";
const FOLDER_SHARED = "__shared__";

type RoomTab = "custom" | "decks" | "history";
type CustomScopeFilter = "all" | "mine" | "shared";

const LEVEL_BADGES: Record<string, string> = {
    N5: "bg-blue-100 text-blue-900 border-blue-300",
    N4: "bg-emerald-100 text-emerald-900 border-emerald-300",
    N3: "bg-amber-100 text-amber-900 border-amber-300",
    N2: "bg-rose-100 text-rose-900 border-rose-300",
    N1: "bg-purple-100 text-purple-900 border-purple-300",
};

const formatDurationShort = (seconds: number | null | undefined): string => {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    if (mins > 0) return `${mins}p ${String(secs).padStart(2, "0")}s`;
    return `${secs}s`;
};

const formatQuizTimeSetting = (timeLimitSeconds: number | null, questionCount: number): string => {
    const sec = timeLimitSeconds ?? questionCount * SECONDS_PER_Q;
    const mins = Math.ceil(sec / 60);
    return timeLimitSeconds ? `${mins} phút` : `~${mins} phút`;
};

const QuizRoomSkeleton: React.FC = () => (
    <div className="flex flex-col gap-6 animate-pulse" aria-label="Đang tải dữ liệu phòng thi">
        <div className="flex flex-col xl:flex-row items-start xl:items-end justify-between gap-4 pb-1 border-b border-slate-200/80">
            <div className="space-y-2 max-w-2xl w-full">
                <div className="h-5 w-48 rounded-full bg-slate-200" />
                <div className="h-8 w-3/4 rounded-xl bg-slate-200" />
            </div>
            <div className="flex gap-2">
                <div className="h-10 w-40 rounded-xl bg-slate-200" />
                <div className="h-10 w-28 rounded-xl bg-slate-100" />
            </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs flex flex-col justify-between gap-3 h-36">
                    <div className="flex items-center justify-between">
                        <div className="h-4 w-24 rounded bg-slate-100" />
                        <div className="w-9 h-9 rounded-xl bg-slate-100" />
                    </div>
                    <div className="h-8 w-20 rounded bg-slate-200" />
                    <div className="h-2 w-full rounded-full bg-slate-100" />
                </div>
            ))}
        </div>
        <div className="h-12 w-full bg-slate-100 rounded-2xl" />
        <div className="grid gap-5 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs flex flex-col justify-between gap-4 h-48">
                    <div className="space-y-2">
                        <div className="h-5 w-20 rounded-full bg-slate-200" />
                        <div className="h-5 w-3/4 rounded bg-slate-200" />
                        <div className="h-4 w-1/2 rounded bg-slate-100" />
                    </div>
                    <div className="flex gap-2 pt-3 border-t border-slate-100">
                        <div className="h-10 flex-1 rounded-xl bg-slate-200" />
                        <div className="h-10 w-24 rounded-xl bg-slate-100" />
                    </div>
                </div>
            ))}
        </div>
    </div>
);

export const QuizRoomPage: React.FC = () => {
    const navigate = useNavigate();
    const dialog = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    const tabParam = searchParams.get("tab");
    const activeTab: RoomTab =
        tabParam === "decks" || tabParam === "history" || tabParam === "custom" ? tabParam : "custom";

    const setActiveTab = (next: RoomTab) => {
        setSearchParams(next === "custom" ? {} : { tab: next }, { replace: true });
    };

    const [reloadTick, setReloadTick] = useState(0);
    const { data, error, loading } = useAsync(
        async () => {
            const [decks, folders, customQuizzes] = await Promise.all([
                fetchDecks(),
                fetchFolders().catch(() => [] as FolderNode[]),
                fetchCustomQuizzes(),
            ]);
            return { decks, folders, customQuizzes };
        },
        [],
        reloadTick
    );

    // State cho các Modal
    const [createModalOpen, setCreateModalOpen] = useState(false);
    const [editingQuiz, setEditingQuiz] = useState<CustomQuizItem | null>(null);
    const [preselectedDeckIds, setPreselectedDeckIds] = useState<string[]>([]);
    const [sharingQuiz, setSharingQuiz] = useState<CustomQuizItem | null>(null);
    const [historyQuiz, setHistoryQuiz] = useState<CustomQuizItem | null>(null);

    // State bộ lọc cho Tab 1 (Bài kiểm tra riêng)
    const [customScope, setCustomScope] = useState<CustomScopeFilter>("all");
    const [customLevel, setCustomLevel] = useState<string>("");
    const [customSearch, setCustomSearch] = useState<string>("");
    const [openMenuQuizId, setOpenMenuQuizId] = useState<string | null>(null);

    // State bộ lọc cho Tab 2 (Đề có sẵn theo bộ thẻ)
    const [deckLevel, setDeckLevel] = useState<string>("");
    const [deckFolderFilter, setDeckFolderFilter] = useState<string>(FOLDER_ALL);
    const [deckSearch, setDeckSearch] = useState<string>("");

    // State xem câu mẫu dùng chung cho cả Tab 1 & Tab 2
    const [previewTargetId, setPreviewTargetId] = useState<string | null>(null);
    const [sampleQuestions, setSampleQuestions] = useState<TypedQuestion[]>([]);
    const [previewBusy, setPreviewBusy] = useState(false);
    const [previewError, setPreviewError] = useState("");
    const latestPreview = useRef<string | null>(null);

    // State cho Tab 3 (Lịch sử phân trang)
    const [historyTypeFilter, setHistoryTypeFilter] = useState<"all" | "custom" | "deck">("all");
    const [historyModeFilter, setHistoryModeFilter] = useState<"all" | "exam" | "practice">("all");
    const [historyPage, setHistoryPage] = useState(0);
    const [historyData, setHistoryData] = useState<PagedQuizResults | null>(null);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historyError, setHistoryError] = useState("");

    // Đóng menu "..." khi click ra ngoài
    useEffect(() => {
        if (!openMenuQuizId) return;
        const onDocClick = (e: MouseEvent) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest?.("[data-quiz-menu-root]")) return;
            setOpenMenuQuizId(null);
        };
        document.addEventListener("mousedown", onDocClick);
        return () => document.removeEventListener("mousedown", onDocClick);
    }, [openMenuQuizId]);

    // Tải lịch sử phân trang khi đang ở Tab 3 hoặc đổi bộ lọc
    useEffect(() => {
        if (activeTab !== "history") return;
        let cancelled = false;
        setHistoryLoading(true);
        setHistoryError("");
        fetchQuizResultHistory({
            type: historyTypeFilter,
            mode: historyModeFilter,
            page: historyPage,
            size: 12,
        })
            .then((res) => {
                if (!cancelled) setHistoryData(res);
            })
            .catch((e) => {
                if (!cancelled) setHistoryError(extractErrorMessage(e));
            })
            .finally(() => {
                if (!cancelled) setHistoryLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [activeTab, historyTypeFilter, historyModeFilter, historyPage, reloadTick]);

    const loadPreview = async (key: string, fetcher: () => Promise<TypedQuestion[]>) => {
        if (previewTargetId === key) {
            latestPreview.current = null;
            setPreviewTargetId(null);
            return;
        }
        latestPreview.current = key;
        setPreviewBusy(true);
        setPreviewError("");
        setSampleQuestions([]);
        setPreviewTargetId(key);
        try {
            const questions = await fetcher();
            if (latestPreview.current === key) setSampleQuestions(questions);
        } catch (e) {
            if (latestPreview.current === key) setPreviewError(extractErrorMessage(e));
        } finally {
            if (latestPreview.current === key) setPreviewBusy(false);
        }
    };

    const decks = useMemo(() => data?.decks ?? [], [data?.decks]);
    const folders = useMemo(() => data?.folders ?? [], [data?.folders]);
    const customQuizzes = useMemo(() => data?.customQuizzes ?? [], [data?.customQuizzes]);

    // Cây thư mục cho bộ lọc Tab 2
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

    const activeDeckFolder = useMemo(() => {
        if (
            deckFolderFilter === FOLDER_ALL ||
            deckFolderFilter === FOLDER_NONE ||
            deckFolderFilter === FOLDER_SHARED
        ) {
            return deckFolderFilter;
        }
        return folderMap.has(deckFolderFilter) ? deckFolderFilter : FOLDER_ALL;
    }, [deckFolderFilter, folderMap]);

    const allowedSubtreeIds = useMemo(() => {
        if (
            activeDeckFolder === FOLDER_ALL ||
            activeDeckFolder === FOLDER_NONE ||
            activeDeckFolder === FOLDER_SHARED
        ) {
            return null;
        }
        return collectSubtreeFolderIds(ownedFolders, activeDeckFolder);
    }, [activeDeckFolder, ownedFolders]);

    const filteredDecks = useMemo(() => {
        const q = deckSearch.trim().toLowerCase();
        return decks.filter((d: Deck) => {
            if (deckLevel && d.level !== deckLevel) return false;
            if (activeDeckFolder === FOLDER_NONE) {
                if (d.access !== "owner" || d.folderId) return false;
            } else if (activeDeckFolder === FOLDER_SHARED) {
                if (d.access === "owner") return false;
            } else if (allowedSubtreeIds) {
                if (!d.folderId || !allowedSubtreeIds.has(d.folderId)) return false;
            }
            if (!q) return true;
            const folderTitle = d.folderId ? (folderMap.get(d.folderId)?.title ?? "") : "";
            return (
                d.title.toLowerCase().includes(q) ||
                (d.description ?? "").toLowerCase().includes(q) ||
                folderTitle.toLowerCase().includes(q)
            );
        });
    }, [decks, deckLevel, activeDeckFolder, allowedSubtreeIds, deckSearch, folderMap]);

    const mineCustomCount = useMemo(() => customQuizzes.filter((q) => q.isOwner).length, [customQuizzes]);
    const sharedCustomCount = useMemo(() => customQuizzes.filter((q) => !q.isOwner).length, [customQuizzes]);

    const filteredCustomQuizzes = useMemo(() => {
        const q = customSearch.trim().toLowerCase();
        return customQuizzes.filter((item) => {
            if (customScope === "mine" && !item.isOwner) return false;
            if (customScope === "shared" && item.isOwner) return false;
            if (customLevel && item.level !== customLevel) return false;
            if (!q) return true;
            const inTitle = item.title.toLowerCase().includes(q);
            const inDesc = (item.description ?? "").toLowerCase().includes(q);
            const inSource = item.sourceDecks.some((sd) => sd.title.toLowerCase().includes(q));
            return inTitle || inDesc || inSource;
        });
    }, [customQuizzes, customScope, customLevel, customSearch]);

    // Chỉ tải skeleton ở lần đầu chưa có data
    if (loading && !data) {
        return <QuizRoomSkeleton />;
    }

    if (error && !data) {
        return (
            <section aria-live="polite" className="py-6 flex flex-col items-start gap-3">
                <p className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
                    {error || "Không thể tải dữ liệu Phòng thi Quiz."}
                </p>
                <Link to="/" className="text-blue-600 hover:underline font-semibold text-sm">
                    ← Về trang tổng quan
                </Link>
            </section>
        );
    }

    const openCreateModal = (initialDeckIds: string[] = []) => {
        setEditingQuiz(null);
        setPreselectedDeckIds(initialDeckIds);
        setCreateModalOpen(true);
    };

    const openEditModal = (quiz: CustomQuizItem) => {
        setOpenMenuQuizId(null);
        setEditingQuiz(quiz);
        setPreselectedDeckIds([]);
        setCreateModalOpen(true);
    };

    const handleDeleteOrLeaveQuiz = async (quiz: CustomQuizItem) => {
        setOpenMenuQuizId(null);
        const ok = await dialog.confirm({
            title: quiz.isOwner ? "Xoá bài kiểm tra này?" : "Bỏ lưu bài kiểm tra được chia sẻ?",
            message: quiz.isOwner
                ? `Bài kiểm tra "${quiz.title}" và lịch sử của đề này sẽ bị xoá vĩnh viễn. Các bộ thẻ từ vựng gốc của bạn vẫn được giữ nguyên 100%.`
                : `Bài kiểm tra "${quiz.title}" sẽ được gỡ khỏi danh sách Được chia sẻ của bạn.`,
            confirmLabel: quiz.isOwner ? "Xoá bài kiểm tra" : "Bỏ lưu",
            cancelLabel: "Hủy",
            tone: "danger",
        });
        if (!ok) return;
        try {
            await deleteOrLeaveCustomQuiz(quiz.id);
            setReloadTick((t) => t + 1);
        } catch (e) {
            await dialog.alert({
                title: "Không thể thực hiện",
                message: extractErrorMessage(e),
                tone: "danger",
            });
        }
    };

    const renderSamplePreviewBox = (key: string) => {
        if (previewTargetId !== key) return null;
        return (
            <div
                aria-live="polite"
                className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-col gap-2"
            >
                {previewBusy && (
                    <p className="text-slate-500 flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px] animate-spin text-blue-600">
                            progress_activity
                        </span>
                        Đang tải câu hỏi mẫu...
                    </p>
                )}
                {previewError && <p className="text-rose-700">{previewError}</p>}
                {!previewBusy && !previewError && sampleQuestions.length === 0 && (
                    <p className="text-slate-500">Chưa có câu hỏi mẫu cho đề này.</p>
                )}
                {sampleQuestions.map((q, idx) => (
                    <div
                        key={`${q.cardId}-${idx}`}
                        className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-col gap-1"
                    >
                        <div className="font-bold text-slate-900 text-sm">
                            Câu {idx + 1}: <Ruby term={q.term} reading={q.reading ?? undefined} />
                            {q.type !== "meaning" && (
                                <span className="ml-2 align-middle px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
                                    {QUESTION_TYPE_LABELS[q.type]}
                                </span>
                            )}
                        </div>
                        {q.prompt && <div className="text-xs text-slate-600">{q.prompt}</div>}
                        <div className="text-xs text-slate-500">
                            {q.inputMode === "typing"
                                ? "Tự gõ cách đọc, không có phương án gợi ý"
                                : `Phương án: ${q.options.join(" · ")}`}
                        </div>
                    </div>
                ))}
            </div>
        );
    };

    return (
        <section className="flex flex-col gap-6 pb-12">
            {/* 1. Header & Cụm nút chính */}
            <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 pb-3 border-b border-slate-200/80">
                <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
                    Phòng thi Quiz
                </h1>

                <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
                    <button
                        type="button"
                        onClick={() => openCreateModal()}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition-all font-bold text-xs shadow-xs active:scale-95 cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[18px]">add_circle</span>
                        <span>Tạo bài kiểm tra</span>
                    </button>

                    {(customQuizzes[0] || decks[0]) && (
                        <Link
                            to={
                                customQuizzes[0]
                                    ? `/quiz/custom/${encodeURIComponent(customQuizzes[0].id)}`
                                    : `/decks/${encodeURIComponent(decks[0].id)}/quiz`
                            }
                            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-secondary text-white hover:bg-[#047857] transition-all font-semibold text-xs shadow-xs active:scale-95"
                        >
                            <span className="material-symbols-outlined text-[18px]">flash_on</span>
                            <span>Thi nhanh</span>
                        </Link>
                    )}
                </div>
            </div>

            {/* 2. Thanh 3 Tab tách bạch rõ ràng */}
            <div
                role="tablist"
                aria-label="Phân loại đề kiểm tra và lịch sử"
                className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-slate-100 border border-slate-200/90"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "custom"}
                    onClick={() => setActiveTab("custom")}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        activeTab === "custom"
                            ? "bg-white text-blue-700 shadow-xs"
                            : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                    }`}
                >
                    <span className="material-symbols-outlined text-[18px]">assignment</span>
                    <span>Bài kiểm tra riêng</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] ${
                        activeTab === "custom" ? "bg-blue-50 text-blue-700" : "bg-slate-200/80 text-slate-600"
                    }`}>
                        {customQuizzes.length}
                    </span>
                </button>

                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "decks"}
                    onClick={() => setActiveTab("decks")}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        activeTab === "decks"
                            ? "bg-white text-blue-700 shadow-xs"
                            : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                    }`}
                >
                    <span className="material-symbols-outlined text-[18px]">library_books</span>
                    <span>Đề có sẵn theo bộ thẻ</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] ${
                        activeTab === "decks" ? "bg-blue-50 text-blue-700" : "bg-slate-200/80 text-slate-600"
                    }`}>
                        {decks.length}
                    </span>
                </button>

                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "history"}
                    onClick={() => setActiveTab("history")}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        activeTab === "history"
                            ? "bg-white text-blue-700 shadow-xs"
                            : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                    }`}
                >
                    <span className="material-symbols-outlined text-[18px]">history</span>
                    <span>Lịch sử & Kết quả</span>
                </button>
            </div>

            {/* ==================== TAB 1: BÀI KIỂM TRA RIÊNG ==================== */}
            {activeTab === "custom" && (
                <div className="space-y-4">
                    {/* Bộ lọc Tab 1 */}
                    <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-2.5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/70">
                                {(
                                    [
                                        { key: "all", label: `Tất cả (${customQuizzes.length})` },
                                        { key: "mine", label: `Của tôi (${mineCustomCount})` },
                                        { key: "shared", label: `Được chia sẻ (${sharedCustomCount})` },
                                    ] as const
                                ).map((item) => (
                                    <button
                                        key={item.key}
                                        type="button"
                                        onClick={() => setCustomScope(item.key)}
                                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                            customScope === item.key
                                                ? "bg-white text-blue-700 shadow-2xs"
                                                : "text-slate-600 hover:text-slate-900"
                                        }`}
                                    >
                                        {item.label}
                                    </button>
                                ))}
                            </div>

                            <div className="flex items-center gap-1 overflow-x-auto">
                                {JLPT_LEVELS.map((lvl) => {
                                    const active = customLevel === lvl;
                                    return (
                                        <button
                                            key={lvl}
                                            type="button"
                                            onClick={() => setCustomLevel(active ? "" : lvl)}
                                            className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                                active
                                                    ? "bg-blue-600 text-white"
                                                    : LEVEL_BADGES[lvl] ?? "bg-slate-100 text-slate-700"
                                            }`}
                                        >
                                            {lvl}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="relative min-w-[220px] lg:w-72">
                            <span className="material-symbols-outlined text-[18px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                                search
                            </span>
                            <input
                                type="search"
                                value={customSearch}
                                onChange={(e) => setCustomSearch(e.target.value)}
                                placeholder="Tìm theo tên đề hoặc bộ thẻ nguồn..."
                                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-none focus:border-blue-500 focus:bg-white focus:ring-1 focus:ring-blue-500 text-slate-900"
                            />
                        </div>
                    </div>

                    {customQuizzes.length === 0 ? (
                        <div className="p-10 rounded-3xl bg-white border border-dashed border-slate-300 text-center flex flex-col items-center gap-3 shadow-2xs">
                            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                                <span className="material-symbols-outlined text-[30px]">library_add_check</span>
                            </div>
                            <div className="max-w-md space-y-1">
                                <h2 className="text-base font-extrabold text-slate-900">
                                    Bạn chưa có bài kiểm tra riêng nào
                                </h2>
                                <p className="text-xs text-slate-500 leading-relaxed">
                                    Gom 1 hoặc nhiều bộ thẻ lại để tạo đề kiểm tra đánh giá độ thuộc bài tổng hợp. Đề tạo xong có thể làm lại nhiều lần và gửi link chia sẻ cho người khác.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                                <button
                                    type="button"
                                    onClick={() => openCreateModal()}
                                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
                                >
                                    <span className="material-symbols-outlined text-[18px]">add_circle</span>
                                    <span>Tạo bài kiểm tra đầu tiên</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab("decks")}
                                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                                >
                                    <span>Xem {decks.length} đề có sẵn theo bộ thẻ</span>
                                </button>
                            </div>
                        </div>
                    ) : filteredCustomQuizzes.length === 0 ? (
                        <div className="p-8 text-center rounded-2xl bg-white border border-dashed border-slate-200/90">
                            <p className="text-slate-500 text-sm">Không có bài kiểm tra riêng nào khớp với bộ lọc.</p>
                        </div>
                    ) : (
                        <ul className="grid gap-5 sm:grid-cols-2">
                            {filteredCustomQuizzes.map((quiz) => {
                                const previewKey = `custom:${quiz.id}`;
                                const menuOpen = openMenuQuizId === quiz.id;
                                return (
                                    <li
                                        key={quiz.id}
                                        className="p-5 rounded-2xl bg-white border border-slate-200/90 flex flex-col justify-between gap-4 hover:border-blue-300 hover:shadow-md transition-all"
                                    >
                                        <div className="flex flex-col gap-2.5">
                                            {/* Dòng badge + menu ... */}
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${LEVEL_BADGES[quiz.level] ?? "bg-slate-100 text-slate-800"}`}>
                                                        {quiz.level}
                                                    </span>
                                                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                                        quiz.generationMode === "FIXED"
                                                            ? "bg-amber-50 text-amber-800 border-amber-200"
                                                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                    }`}>
                                                        {quiz.generationMode === "FIXED" ? "Đề cố định" : "Đề động"}
                                                    </span>
                                                    {!quiz.isOwner ? (
                                                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                                                            Từ {quiz.ownerName}
                                                        </span>
                                                    ) : (quiz.hasShareLink || quiz.shareCount > 0) && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                                            <span className="material-symbols-outlined text-[13px]">link</span>
                                                            Đang chia sẻ{quiz.shareCount > 0 ? ` (${quiz.shareCount})` : ""}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="relative shrink-0" data-quiz-menu-root>
                                                    <button
                                                        type="button"
                                                        aria-label="Tùy chọn bài kiểm tra"
                                                        onClick={() => setOpenMenuQuizId(menuOpen ? null : quiz.id)}
                                                        className="w-8 h-8 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
                                                    >
                                                        <span className="material-symbols-outlined text-[18px]">more_horiz</span>
                                                    </button>
                                                    {menuOpen && (
                                                        <div className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-white border border-slate-200 shadow-lg py-1.5 z-20 text-xs">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setOpenMenuQuizId(null);
                                                                    void loadPreview(previewKey, () => fetchCustomQuizSamplePreview(quiz.id, 2));
                                                                }}
                                                                className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                                            >
                                                                <span className="material-symbols-outlined text-[16px] text-slate-400">visibility</span>
                                                                <span>{previewTargetId === previewKey ? "Đóng câu mẫu" : "Xem câu mẫu"}</span>
                                                            </button>
                                                            {quiz.isOwner && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openEditModal(quiz)}
                                                                    className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                                                >
                                                                    <span className="material-symbols-outlined text-[16px] text-slate-400">edit</span>
                                                                    <span>Chỉnh sửa bài kiểm tra</span>
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => void handleDeleteOrLeaveQuiz(quiz)}
                                                                className="w-full px-3.5 py-2 text-left text-rose-600 hover:bg-rose-50 flex items-center gap-2 font-semibold cursor-pointer"
                                                            >
                                                                <span className="material-symbols-outlined text-[16px]">delete</span>
                                                                <span>{quiz.isOwner ? "Xoá bài kiểm tra" : "Bỏ lưu đề này"}</span>
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Tiêu đề & Mô tả */}
                                            <div>
                                                <h3 className="text-base font-bold text-slate-900 line-clamp-1" title={quiz.title}>
                                                    {quiz.title}
                                                </h3>
                                                {quiz.description && (
                                                    <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{quiz.description}</p>
                                                )}
                                            </div>

                                            {/* Chip các bộ thẻ nguồn */}
                                            {quiz.sourceDecks.length > 0 && (
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                                                        <span className="material-symbols-outlined text-[14px]">style</span>
                                                        {quiz.sourceDecks.length} bộ nguồn:
                                                    </span>
                                                    {quiz.sourceDecks.slice(0, 3).map((sd) => (
                                                        <span
                                                            key={sd.id}
                                                            className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium truncate max-w-[140px]"
                                                        >
                                                            {sd.title}
                                                        </span>
                                                    ))}
                                                    {quiz.sourceDecks.length > 3 && (
                                                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-bold">
                                                            +{quiz.sourceDecks.length - 3}
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {/* Thông số đề + Thành tích cá nhân */}
                                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70 text-xs">
                                                <div className="flex items-center gap-3 text-slate-600 font-medium">
                                                    <span className="inline-flex items-center gap-1">
                                                        <span className="material-symbols-outlined text-[15px] text-slate-400">help</span>
                                                        {quiz.questionCount} câu
                                                    </span>
                                                    <span className="inline-flex items-center gap-1">
                                                        <span className="material-symbols-outlined text-[15px] text-slate-400">timer</span>
                                                        {formatQuizTimeSetting(quiz.timeLimitSeconds, quiz.questionCount)}
                                                    </span>
                                                </div>

                                                {quiz.myAttemptCount > 0 ? (
                                                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                                                        <span className="material-symbols-outlined text-[15px]">emoji_events</span>
                                                        Cao nhất: {quiz.myBestScore}/{quiz.myBestTotal} ({quiz.myBestPct}%) · {quiz.myAttemptCount} lần
                                                    </span>
                                                ) : (
                                                    <span className="text-[11px] text-slate-400">Chưa thi lần nào</span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Hàng nút thao tác */}
                                        <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
                                            <div className="flex items-center gap-2">
                                                <Link
                                                    to={`/quiz/custom/${encodeURIComponent(quiz.id)}`}
                                                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-all active:scale-95"
                                                >
                                                    <span className="material-symbols-outlined text-[18px]">play_arrow</span>
                                                    <span>Vào thi ngay</span>
                                                </Link>

                                                <button
                                                    type="button"
                                                    onClick={() => setHistoryQuiz(quiz)}
                                                    title="Xem lịch sử & bảng điểm đề này"
                                                    className="inline-flex items-center justify-center gap-1 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
                                                >
                                                    <span className="material-symbols-outlined text-[17px]">history</span>
                                                    <span>Lịch sử</span>
                                                </button>

                                                {quiz.isOwner && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setSharingQuiz(quiz)}
                                                        title="Chia sẻ bài kiểm tra"
                                                        className="inline-flex items-center justify-center gap-1 py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 font-semibold text-xs transition-colors cursor-pointer"
                                                    >
                                                        <span className="material-symbols-outlined text-[17px]">share</span>
                                                        <span>Chia sẻ</span>
                                                    </button>
                                                )}
                                            </div>

                                            {renderSamplePreviewBox(previewKey)}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}

            {/* ==================== TAB 2: ĐỀ CÓ SẴN THEO BỘ THẺ ==================== */}
            {activeTab === "decks" && (
                <div className="space-y-4">
                    <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-2.5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setDeckLevel("")}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                                    deckLevel === ""
                                        ? "bg-blue-600 text-white shadow-xs"
                                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                }`}
                            >
                                Tất cả ({decks.length})
                            </button>
                            {JLPT_LEVELS.map((lvl) => {
                                const count = decks.filter((d: Deck) => d.level === lvl).length;
                                const isSelected = deckLevel === lvl;
                                return (
                                    <button
                                        key={lvl}
                                        type="button"
                                        onClick={() => setDeckLevel(isSelected ? "" : lvl)}
                                        className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                                            isSelected
                                                ? "bg-blue-600 text-white shadow-xs"
                                                : LEVEL_BADGES[lvl] ?? "bg-slate-100 text-slate-700"
                                        }`}
                                    >
                                        <span>{lvl}</span>
                                        <span className="opacity-75 text-[11px]">({count})</span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {(flatFolders.length > 0 || folderFilterStats.sharedCount > 0) && (
                                <div className="w-56">
                                    <FolderFilterDropdown
                                        ariaLabel="Lọc đề theo thư mục"
                                        icon="folder"
                                        value={activeDeckFolder}
                                        folders={ownedFolders}
                                        folderLabel={(f) => `${f.title} (${folderFilterStats.byFolderId.get(f.id) ?? 0})`}
                                        beforeFolders={[
                                            { value: FOLDER_ALL, label: `Tất cả thư mục (${decks.length})`, icon: "folder_open" },
                                        ]}
                                        afterFolders={[
                                            {
                                                value: FOLDER_NONE,
                                                label: `Ngoài cùng (${folderFilterStats.noFolderCount})`,
                                                count: folderFilterStats.noFolderCount,
                                            },
                                            {
                                                value: FOLDER_SHARED,
                                                label: `Được chia sẻ / Cộng đồng (${folderFilterStats.sharedCount})`,
                                                count: folderFilterStats.sharedCount,
                                            },
                                        ].filter((opt) => opt.count > 0)}
                                        onChange={setDeckFolderFilter}
                                        fieldClassName="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700 font-medium"
                                    />
                                </div>
                            )}

                            <div className="relative min-w-[200px] sm:w-60 flex-1">
                                <span className="material-symbols-outlined text-[18px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                                    search
                                </span>
                                <input
                                    type="search"
                                    value={deckSearch}
                                    onChange={(e) => setDeckSearch(e.target.value)}
                                    placeholder="Tìm đề bộ thẻ..."
                                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-none focus:border-blue-500 focus:bg-white focus:ring-1 focus:ring-blue-500 text-slate-900"
                                />
                            </div>

                            {filteredDecks.length >= 2 && filteredDecks.length <= 25 && (
                                <button
                                    type="button"
                                    onClick={() => openCreateModal(filteredDecks.map((d) => d.id))}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition-colors cursor-pointer shrink-0"
                                >
                                    <span className="material-symbols-outlined text-[16px]">merge</span>
                                    <span>Gom {filteredDecks.length} bộ thành 1 đề</span>
                                </button>
                            )}
                        </div>
                    </div>

                    {filteredDecks.length === 0 ? (
                        <div className="p-8 text-center rounded-2xl bg-white border border-dashed border-slate-200/90 shadow-xs">
                            <p className="text-slate-500 text-sm">Không có bộ thẻ nào phù hợp với bộ lọc đã chọn.</p>
                        </div>
                    ) : (
                        <ul className="grid gap-5 sm:grid-cols-2">
                            {filteredDecks.map((deck: Deck) => {
                                const qCount = Math.min(10, deck.cards.length);
                                const durSec = secondsLeft(qCount * SECONDS_PER_Q * 1000, 0);
                                const durMin = Math.ceil(durSec / 60);
                                const previewKey = `deck:${deck.id}`;
                                const folderName = deck.folderId ? folderMap.get(deck.folderId)?.title : null;

                                return (
                                    <li
                                        key={deck.id}
                                        className="p-5 rounded-2xl bg-white border border-slate-200/90 flex flex-col justify-between gap-4 hover:border-blue-300 hover:shadow-md transition-all"
                                    >
                                        <div className="flex flex-col gap-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border shrink-0 ${LEVEL_BADGES[deck.level] ?? "bg-slate-100 text-slate-800"}`}>
                                                        {deck.level}
                                                    </span>
                                                    {folderName && (
                                                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium truncate max-w-[150px]">
                                                            📁 {folderName}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-3 text-xs text-slate-500 font-medium shrink-0">
                                                    <span className="flex items-center gap-1">
                                                        <span aria-hidden="true" className="material-symbols-outlined text-[15px]">style</span>
                                                        {deck.cards.length} thẻ
                                                    </span>
                                                    <span className="flex items-center gap-1">
                                                        <span aria-hidden="true" className="material-symbols-outlined text-[15px]">timer</span>
                                                        ~{durMin} phút ({durSec}s)
                                                    </span>
                                                </div>
                                            </div>
                                            <h3 className="text-base font-bold text-slate-900 line-clamp-1">{deck.title}</h3>
                                            {deck.description?.trim() && (
                                                <p className="text-xs text-slate-600 line-clamp-2">{deck.description}</p>
                                            )}
                                        </div>

                                        <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
                                            <div className="flex items-center gap-2">
                                                <Link
                                                    to={`/decks/${encodeURIComponent(deck.id)}/quiz`}
                                                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-secondary hover:bg-[#047857] text-white font-semibold text-xs shadow-xs transition-all active:scale-95"
                                                >
                                                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">quiz</span>
                                                    Vào thi ngay
                                                </Link>
                                                <button
                                                    type="button"
                                                    onClick={() => void loadPreview(previewKey, () => fetchQuizPreview(deck.id, 2))}
                                                    className="inline-flex items-center justify-center gap-1 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs transition-colors cursor-pointer"
                                                >
                                                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                                                        {previewTargetId === previewKey ? "expand_less" : "visibility"}
                                                    </span>
                                                    {previewTargetId === previewKey ? "Đóng mẫu" : "Xem câu mẫu"}
                                                </button>
                                            </div>

                                            {renderSamplePreviewBox(previewKey)}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}

            {/* ==================== TAB 3: LỊCH SỬ & KẾT QUẢ ==================== */}
            {activeTab === "history" && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/70">
                                {(
                                    [
                                        { key: "all", label: "Tất cả đề" },
                                        { key: "custom", label: "Bài kiểm tra riêng" },
                                        { key: "deck", label: "Theo bộ thẻ" },
                                    ] as const
                                ).map((opt) => (
                                    <button
                                        key={opt.key}
                                        type="button"
                                        onClick={() => {
                                            setHistoryTypeFilter(opt.key);
                                            setHistoryPage(0);
                                        }}
                                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                            historyTypeFilter === opt.key
                                                ? "bg-white text-blue-700 shadow-2xs"
                                                : "text-slate-600 hover:text-slate-900"
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>

                            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/70">
                                {(
                                    [
                                        { key: "all", label: "Mọi chế độ" },
                                        { key: "exam", label: "Thi tính giờ" },
                                        { key: "practice", label: "Luyện tập" },
                                    ] as const
                                ).map((opt) => (
                                    <button
                                        key={opt.key}
                                        type="button"
                                        onClick={() => {
                                            setHistoryModeFilter(opt.key);
                                            setHistoryPage(0);
                                        }}
                                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                            historyModeFilter === opt.key
                                                ? "bg-white text-blue-700 shadow-2xs"
                                                : "text-slate-600 hover:text-slate-900"
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {historyData && (
                            <span className="text-xs text-slate-500 font-medium">
                                Tổng cộng <strong className="text-slate-800">{historyData.totalElements}</strong> lượt làm bài
                            </span>
                        )}
                    </div>

                    {historyLoading ? (
                        <div className="p-10 rounded-2xl bg-white border border-slate-200 text-center text-xs text-slate-500">
                            Đang tải lịch sử làm bài...
                        </div>
                    ) : historyError ? (
                        <p role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                            {historyError}
                        </p>
                    ) : !historyData || historyData.items.length === 0 ? (
                        <div className="p-10 rounded-2xl bg-white border border-dashed border-slate-200 text-center text-xs text-slate-500">
                            Chưa có kết quả bài kiểm tra nào phù hợp với bộ lọc hiện tại.
                        </div>
                    ) : (
                        <>
                            <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-xs">
                                <table className="w-full text-xs text-left">
                                    <thead className="text-xs text-slate-600 font-semibold bg-slate-50 border-b border-slate-200/80">
                                        <tr>
                                            <th scope="col" className="p-3.5">Bài kiểm tra</th>
                                            <th scope="col" className="p-3.5">Chế độ</th>
                                            <th scope="col" className="p-3.5">Điểm số</th>
                                            <th scope="col" className="p-3.5">Tỷ lệ</th>
                                            <th scope="col" className="p-3.5">Thời gian làm</th>
                                            <th scope="col" className="p-3.5">Thời điểm nộp</th>
                                            <th scope="col" className="p-3.5 text-right">Thao tác</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {historyData.items.map((r: QuizResult, idx) => {
                                            const pct = r.total ? Math.round((r.score / r.total) * 100) : 0;
                                            const isCustomResult = r.targetType === "custom" || Boolean(r.customQuizId);
                                            const baseQuizPath = isCustomResult && r.customQuizId
                                                ? `/quiz/custom/${encodeURIComponent(r.customQuizId)}`
                                                : r.deckId
                                                  ? `/decks/${encodeURIComponent(r.deckId)}/quiz`
                                                  : null;

                                            return (
                                                <tr key={`${r.attemptId ?? idx}-${r.createdAt}`} className="hover:bg-slate-50/70 transition-colors">
                                                    <td className="p-3.5">
                                                        <div className="flex items-center gap-2">
                                                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                                                isCustomResult
                                                                    ? "bg-blue-50 text-blue-700 border border-blue-200"
                                                                    : "bg-slate-100 text-slate-600"
                                                            }`}>
                                                                {isCustomResult ? "Đề riêng" : "Bộ thẻ"}
                                                            </span>
                                                            <span className="font-semibold text-slate-900">
                                                                {r.deckTitle ?? "Bài kiểm tra"}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="p-3.5 text-slate-600 font-medium">
                                                        {modeLabel(r.mode ?? "exam")}
                                                    </td>
                                                    <td className="p-3.5 font-bold text-slate-900 tabular-nums">
                                                        {r.score}/{r.total}
                                                    </td>
                                                    <td className="p-3.5">
                                                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                                            pct >= 80
                                                                ? "bg-emerald-100 text-emerald-900"
                                                                : pct >= 50
                                                                  ? "bg-amber-100 text-amber-900"
                                                                  : "bg-rose-100 text-rose-900"
                                                        }`}>
                                                            {pct}%
                                                        </span>
                                                    </td>
                                                    <td className="p-3.5 font-medium text-slate-700 tabular-nums">
                                                        {formatDurationShort(r.durationSeconds)}
                                                    </td>
                                                    <td className="p-3.5 text-slate-500">
                                                        {new Date(r.createdAt).toLocaleString("vi-VN")}
                                                    </td>
                                                    <td className="p-3.5 text-right">
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            {r.attemptId && baseQuizPath && (
                                                                <Link
                                                                    to={`${baseQuizPath}?attempt=${encodeURIComponent(r.attemptId)}`}
                                                                    className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-xs transition-colors"
                                                                >
                                                                    Xem bài làm
                                                                </Link>
                                                            )}
                                                            {baseQuizPath && (
                                                                <Link
                                                                    to={baseQuizPath}
                                                                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors"
                                                                >
                                                                    Thi lại
                                                                </Link>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {historyData.totalPages > 1 && (
                                <div className="flex items-center justify-between pt-1">
                                    <span className="text-xs text-slate-500">
                                        Trang {historyData.page + 1} / {historyData.totalPages}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={historyData.page <= 0}
                                            onClick={() => setHistoryPage((p) => Math.max(0, p - 1))}
                                            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                                        >
                                            ← Trang trước
                                        </button>
                                        <button
                                            type="button"
                                            disabled={historyData.page + 1 >= historyData.totalPages}
                                            onClick={() => setHistoryPage((p) => p + 1)}
                                            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                                        >
                                            Trang sau →
                                        </button>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            )}

            {/* Các Modal chức năng */}
            <CreateCustomQuizModal
                isOpen={createModalOpen}
                onClose={() => setCreateModalOpen(false)}
                decks={decks}
                folders={folders}
                initialSourceDeckIds={preselectedDeckIds}
                editingQuiz={editingQuiz}
                onSaved={(saved, startImmediately) => {
                    setCreateModalOpen(false);
                    if (startImmediately) {
                        navigate(`/quiz/custom/${encodeURIComponent(saved.id)}`);
                    } else {
                        setActiveTab("custom");
                        setReloadTick((t) => t + 1);
                    }
                }}
            />

            <ShareCustomQuizModal
                quiz={sharingQuiz}
                onClose={() => setSharingQuiz(null)}
                onChanged={() => setReloadTick((t) => t + 1)}
            />

            <CustomQuizHistoryModal
                quiz={historyQuiz}
                onClose={() => setHistoryQuiz(null)}
            />
        </section>
    );
};

export default QuizRoomPage;
