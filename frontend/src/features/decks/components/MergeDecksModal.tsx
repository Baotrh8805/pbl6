import { SelectDropdown } from "@/components/ui/SelectDropdown";
import { FolderFilterDropdown } from "@/features/folders/components/FolderFilterDropdown";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import {
    buildFolderMap,
    collectSubtreeFolderIds,
    flattenFolders,
} from "@/features/folders/components/folderTree";
import { mergeDecks } from "@/services/deckService";
import { extractErrorMessage } from "@/services/apiClient";
import { MergeDuplicateDetails } from "./MergeDuplicateDetails";
import type { Deck, FolderNode, MergeSourceCard } from "@/types/api.types";

const LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;
const FOLDER_ALL = "__all__";
const FOLDER_NONE = "__none__";
const FOLDER_SHARED = "__shared__";

/** Chuẩn hóa thuật ngữ giống backend (DeckService.normalizeTerm): NFKC + giữ dấu ngã "～" (U+FF5E) + trim. */
function normalizeTermKey(term: string): string {
    return term
        .replace(/～/g, "\uE000")
        .normalize("NFKC")
        .replace(/\uE000/g, "～")
        .trim();
}

interface MergeDecksModalProps {
    isOpen: boolean;
    onClose: () => void;
    decks: Deck[];
    folders?: FolderNode[];
    initialSourceDeckIds?: string[];
    defaultFolderId?: string | null;
    onMerged: (mergedDeck: Deck) => void;
}

export const MergeDecksModal: React.FC<MergeDecksModalProps> = ({
    isOpen,
    onClose,
    decks,
    folders = [],
    initialSourceDeckIds = [],
    defaultFolderId = null,
    onMerged,
}) => {
    // copy = Tạo bộ thẻ mới (bản sao độc lập); reference = Bộ thẻ tham chiếu (dùng thẻ & SRS gốc)
    const [mergeMode, setMergeMode] = useState<"copy" | "reference">("copy");
    const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
    const [newTitle, setNewTitle] = useState("");
    const [newDescription, setNewDescription] = useState("");
    const [newLevel, setNewLevel] = useState<string>("N5");
    const [folderId, setFolderId] = useState<string>(defaultFolderId || "");
    const destinationFolderId = useId();
    const [sourceFolderFilter, setSourceFolderFilter] = useState<string>(defaultFolderId || FOLDER_ALL);
    const [onlySelected, setOnlySelected] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");

    const [skipDuplicates, setSkipDuplicates] = useState(true);
    const [duplicateDetailsOpen, setDuplicateDetailsOpen] = useState(false);
    const [reviewedChoices, setReviewedChoices] = useState<{
        scope: string;
        choices: Map<string, MergeSourceCard[]>;
    } | null>(null);
    const [keepProgress, setKeepProgress] = useState(true);
    const [deleteSourceDecks, setDeleteSourceDecks] = useState(false);

    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [levelTouched, setLevelTouched] = useState(false);
    const wasOpenRef = useRef(false);

    // Chỉ reset state khi modal chuyển từ đóng sang mở (tránh reset khi prop mảng tạo mới mỗi lần render)
    useEffect(() => {
        if (!isOpen) {
            wasOpenRef.current = false;
            return;
        }
        if (wasOpenRef.current) return;
        wasOpenRef.current = true;
        setMergeMode("copy");
        setSelectedSourceIds(initialSourceDeckIds);
        setNewTitle("");
        setNewDescription("");
        setNewLevel("N5");
        setLevelTouched(false);
        setFolderId(defaultFolderId || "");
        setSourceFolderFilter(defaultFolderId || FOLDER_ALL);
        setOnlySelected(false);
        setSearchQuery("");
        setSkipDuplicates(true);
        setDuplicateDetailsOpen(false);
        setReviewedChoices(null);
        setKeepProgress(true);
        setDeleteSourceDecks(false);
        setError("");
    }, [isOpen, initialSourceDeckIds, defaultFolderId]);

    const handleSwitchMode = (mode: "copy" | "reference") => {
        setMergeMode(mode);
        setError("");
        if (mode === "reference") {
            setDeleteSourceDecks(false);
        }
    };

    const ownedFolders = useMemo(
        () => folders.filter((f) => f.access !== "viewer"),
        [folders]
    );
    const flatFolders = useMemo(() => flattenFolders(ownedFolders), [ownedFolders]);
    const folderMap = useMemo(() => buildFolderMap(ownedFolders), [ownedFolders]);

    // Đếm số bộ thẻ trong từng mục lọc (hỗ trợ đếm cả thư mục con)
    const folderFilterStats = useMemo(() => {
        let noFolderCount = 0;
        let sharedCount = 0;
        for (const d of decks) {
            if (d.access !== "owner") {
                sharedCount++;
            } else if (!d.folderId) {
                noFolderCount++;
            }
        }
        const byFolderId = new Map<string, number>();
        for (const f of flatFolders) {
            const subtreeIds = collectSubtreeFolderIds(ownedFolders, f.id);
            const count = decks.filter((d) => d.folderId && subtreeIds.has(d.folderId)).length;
            byFolderId.set(f.id, count);
        }
        return { noFolderCount, sharedCount, byFolderId };
    }, [decks, flatFolders, ownedFolders]);

    // Đảm bảo giá trị lọc thư mục luôn hợp lệ nếu defaultFolderId không nằm trong cây thư mục cá nhân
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

    // Lọc bộ thẻ nguồn theo: thư mục -> trạng thái đã chọn -> từ khóa tìm kiếm
    const filteredSourceDecks = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return decks.filter((d) => {
            if (onlySelected && !selectedIdSet.has(d.id)) {
                return false;
            }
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

    // Các bộ nguồn đã chọn theo đúng thứ tự tích chọn
    const effectiveSourceDecks = useMemo(() => {
        const deckMap = new Map(decks.map((d) => [d.id, d]));
        return selectedSourceIds
            .map((id) => deckMap.get(id))
            .filter((d): d is Deck => Boolean(d));
    }, [decks, selectedSourceIds]);

    // Gợi ý tên bộ thẻ mới và cấp độ khi chọn các bộ nguồn (tính trực tiếp, tránh setState trong useEffect)
    const suggestedTitle = useMemo(() => {
        if (effectiveSourceDecks.length === 0) return "";
        if (effectiveSourceDecks.length <= 2) {
            return effectiveSourceDecks.map((d) => d.title).join(" + ");
        }
        return `${effectiveSourceDecks[0].title} + ${effectiveSourceDecks.length - 1} bộ khác`;
    }, [effectiveSourceDecks]);

    const displayLevel = levelTouched
        ? newLevel
        : effectiveSourceDecks[0]?.level || newLevel;
    const requestMode = mergeMode === "reference" ? "REFERENCE" : "COPY";
    const sourceDeckIds = effectiveSourceDecks.map((deck) => deck.id);
    const duplicateScope = JSON.stringify([requestMode, ...sourceDeckIds]);
    const duplicateChoices = reviewedChoices?.scope === duplicateScope ? reviewedChoices.choices : undefined;

    // Tính toán thống kê xem trước (Preview) khớp quy tắc chuẩn hóa của Backend
    const previewStats = useMemo(() => {
        let totalRawCards = 0;
        let duplicateCount = 0;
        const seenTerms = new Set<string>();
        const seenCardIds = new Set<string>();

        for (const d of effectiveSourceDecks) {
            for (const c of d.cards ?? []) {
                // Trong chế độ tham chiếu, cùng 1 card_id (nếu chọn cả bộ gốc lẫn bộ tham chiếu) chỉ tính tối đa 1 lần
                if (mergeMode === "reference" && seenCardIds.has(c.id)) {
                    continue;
                }
                seenCardIds.add(c.id);
                totalRawCards++;

                const key = normalizeTermKey(c.term);
                if (key && seenTerms.has(key)) {
                    duplicateCount++;
                } else if (key) {
                    seenTerms.add(key);
                }
            }
        }

        const extraKept = duplicateChoices
            ? [...duplicateChoices.values()].reduce((total, group) => total + group.length - 1, 0)
            : 0;
        const removedCount = skipDuplicates ? Math.max(0, duplicateCount - extraKept) : 0;

        return {
            sourceCount: effectiveSourceDecks.length,
            totalRawCards,
            duplicateCount,
            removedCount,
            finalDeckTotal: totalRawCards - removedCount,
            ownedSourceCount: effectiveSourceDecks.filter((d) => d.access === "owner").length,
        };
    }, [effectiveSourceDecks, skipDuplicates, mergeMode, duplicateChoices]);

    const toggleSource = (deckId: string) => {
        setSelectedSourceIds((prev) =>
            prev.includes(deckId) ? prev.filter((id) => id !== deckId) : [...prev, deckId]
        );
    };

    const allFilteredSelected =
        filteredSourceDecks.length > 0 &&
        filteredSourceDecks.every((d) => selectedIdSet.has(d.id));

    const handleToggleFilteredGroup = () => {
        if (filteredSourceDecks.length === 0) return;
        const filteredIds = new Set(filteredSourceDecks.map((d) => d.id));
        if (allFilteredSelected) {
            setSelectedSourceIds((prev) => prev.filter((id) => !filteredIds.has(id)));
        } else {
            setSelectedSourceIds((prev) => {
                const existing = new Set(prev);
                const additions = filteredSourceDecks
                    .map((d) => d.id)
                    .filter((id) => !existing.has(id));
                return [...prev, ...additions];
            });
        }
    };

    const canSubmit = useMemo(() => {
        if (submitting) return false;
        const finalTitle = (newTitle.trim() || suggestedTitle).trim();
        return effectiveSourceDecks.length >= 2 && finalTitle.length > 0;
    }, [submitting, newTitle, suggestedTitle, effectiveSourceDecks.length]);

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!canSubmit) return;

        setSubmitting(true);
        setError("");
        try {
            const isReference = mergeMode === "reference";
            const finalTitle = (newTitle.trim() || suggestedTitle).trim();
            const result = await mergeDecks({
                sourceDeckIds,
                targetDeckId: null,
                newDeckTitle: finalTitle,
                newDeckDescription: newDescription.trim() || undefined,
                newDeckLevel: displayLevel,
                folderId: folderId || null,
                skipDuplicates,
                keepProgress: isReference ? true : keepProgress,
                deleteSourceDecks: isReference ? false : deleteSourceDecks,
                mergeMode: requestMode,
                duplicateChoices: skipDuplicates && duplicateChoices?.size ? Object.fromEntries(duplicateChoices) : undefined,
            });
            onMerged(result);
            onClose();
        } catch (err) {
            setError(extractErrorMessage(err));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            size="3xl"
            icon="merge"
            title="Ghép bộ thẻ"
            subtitle="Gộp nhiều bộ thẻ thành bản sao độc lập hoặc bộ tham chiếu dùng chung thẻ và tiến độ gốc"
            closeOnBackdrop={!submitting}
            footer={
                <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                    <div className="text-xs text-slate-500">
                        {effectiveSourceDecks.length > 0 ? (
                            <span>
                                Dự kiến:{" "}
                                <strong className="text-slate-800">{previewStats.finalDeckTotal} thẻ</strong>{" "}
                                {previewStats.removedCount > 0 && (
                                    <span className="text-emerald-700 font-medium">
                                        (bỏ qua {previewStats.removedCount} thẻ trùng)
                                    </span>
                                )}
                            </span>
                        ) : (
                            <span>Chọn ít nhất 2 bộ thẻ nguồn</span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
                            Hủy
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            onClick={() => void handleSubmit()}
                            disabled={!canSubmit}
                            isLoading={submitting}
                        >
                            <span className="material-symbols-outlined text-[18px]">
                                {mergeMode === "reference" ? "link" : "merge"}
                            </span>
                            <span>
                                {mergeMode === "reference" ? "Tạo bộ thẻ tham chiếu" : "Tạo bộ thẻ mới"}
                            </span>
                        </Button>
                    </div>
                </div>
            }
        >
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                {error && (
                    <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                        {error}
                    </div>
                )}

                {/* BƯỚC 1: CHỌN HÌNH THỨC GHÉP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1.5 rounded-xl bg-slate-100 border border-slate-200/80">
                    <button
                        type="button"
                        onClick={() => handleSwitchMode("copy")}
                        className={`py-2 px-3 rounded-lg text-left transition-all cursor-pointer ${mergeMode === "copy"
                                ? "bg-white text-blue-700 shadow-xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                    >
                        <div className="text-xs font-bold flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[17px]">create_new_folder</span>
                            <span>Tạo bộ thẻ mới</span>
                        </div>
                        <p className="text-[11px] font-normal text-slate-500 mt-0.5">
                            Nhân bản thành dữ liệu mới hoàn toàn độc lập
                        </p>
                    </button>
                    <button
                        type="button"
                        onClick={() => handleSwitchMode("reference")}
                        className={`py-2 px-3 rounded-lg text-left transition-all cursor-pointer ${mergeMode === "reference"
                                ? "bg-white text-indigo-700 shadow-xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                    >
                        <div className="text-xs font-bold flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[17px]">link</span>
                            <span>Bộ thẻ tham chiếu</span>
                        </div>
                        <p className="text-[11px] font-normal text-slate-500 mt-0.5">
                            Dùng trực tiếp thẻ & tiến độ SRS từ các bộ cũ
                        </p>
                    </button>
                </div>

                {/* BƯỚC 2: CHIA 2 CỘT (CHỌN NGUỒN & THÔNG TIN BỘ THẺ) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Cột trái: Danh sách bộ thẻ nguồn */}
                    <div className="flex flex-col gap-2.5 p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/90">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                1. Chọn bộ thẻ nguồn
                            </span>
                            <div className="flex items-center gap-1.5">
                                {effectiveSourceDecks.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setSelectedSourceIds([])}
                                        className="text-[10px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                                        title="Bỏ chọn toàn bộ bộ thẻ đã tích"
                                    >
                                        Xoá chọn
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setOnlySelected((v) => !v)}
                                    disabled={effectiveSourceDecks.length === 0 && !onlySelected}
                                    aria-pressed={onlySelected}
                                    title={onlySelected ? "Bấm để hiện lại toàn bộ danh sách" : "Chỉ xem các bộ thẻ đã chọn"}
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold transition-colors ${
                                        onlySelected
                                            ? "bg-blue-600 text-white cursor-pointer"
                                            : effectiveSourceDecks.length > 0
                                            ? "bg-blue-100 text-blue-800 hover:bg-blue-200 cursor-pointer"
                                            : "bg-blue-100/70 text-blue-700/80 cursor-default"
                                    }`}
                                >
                                    Đã chọn {effectiveSourceDecks.length}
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
                                placeholder="Tìm bộ thẻ..."
                                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        </div>

                        {/* Bộ lọc theo thư mục + nút chọn nhanh nhóm đang lọc */}
                        {(flatFolders.length > 0 || folderFilterStats.sharedCount > 0) && (
                            <div className="flex items-center gap-1.5">
                                <div className="relative flex-1 min-w-0">
                                    <FolderFilterDropdown
                                        ariaLabel="Lọc bộ thẻ nguồn theo thư mục"
                                        icon="folder"
                                        value={activeFolderFilter}
                                        folders={ownedFolders}
                                        folderLabel={(folder) => `${folder.title} (${folderFilterStats.byFolderId.get(folder.id) ?? 0})`}
                                        beforeFolders={[{ value: FOLDER_ALL, label: `Tất cả thư mục (${decks.length})`, icon: "folder_open" }]}
                                        afterFolders={[
                                            { value: FOLDER_NONE, label: `Ngoài cùng (Không thư mục) (${folderFilterStats.noFolderCount})`, count: folderFilterStats.noFolderCount },
                                            { value: FOLDER_SHARED, label: `Được chia sẻ / Cộng đồng (${folderFilterStats.sharedCount})`, count: folderFilterStats.sharedCount },
                                        ].filter((option) => option.count > 0)}
                                        onChange={setSourceFolderFilter}
                                        fieldClassName="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 font-medium"
                                    />
                                </div>

                                {filteredSourceDecks.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={handleToggleFilteredGroup}
                                        className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                            allFilteredSelected
                                                ? "bg-slate-200/80 border-slate-300 text-slate-800 hover:bg-slate-200"
                                                : "bg-white border-slate-200 text-blue-700 hover:bg-blue-50 hover:border-blue-300"
                                        }`}
                                        title={
                                            allFilteredSelected
                                                ? "Bỏ chọn các bộ thẻ đang hiển thị (giữ nguyên các bộ đã chọn ở thư mục khác)"
                                                : "Chọn thêm tất cả bộ thẻ đang hiển thị"
                                        }
                                    >
                                        {allFilteredSelected
                                            ? "Bỏ chọn nhóm"
                                            : `Chọn cả ${filteredSourceDecks.length}`}
                                    </button>
                                )}
                            </div>
                        )}

                        <div className="max-h-60 overflow-y-auto flex flex-col gap-1.5 pr-1 [scrollbar-width:thin]">
                            {filteredSourceDecks.length === 0 ? (
                                <div className="text-xs text-slate-400 text-center py-6 space-y-1.5">
                                    <p>Không có bộ thẻ phù hợp.</p>
                                    {(activeFolderFilter !== FOLDER_ALL || onlySelected || searchQuery.trim()) && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSourceFolderFilter(FOLDER_ALL);
                                                setOnlySelected(false);
                                                setSearchQuery("");
                                            }}
                                            className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                                        >
                                            Xem tất cả thư mục
                                        </button>
                                    )}
                                </div>
                            ) : (
                                filteredSourceDecks.map((d) => {
                                    const checked = selectedSourceIds.includes(d.id);
                                    const folderInfo = d.folderId ? folderMap.get(d.folderId) : undefined;
                                    const showFolderTag =
                                        folderInfo &&
                                        (activeFolderFilter === FOLDER_ALL || (allowedSubtreeIds && allowedSubtreeIds.size > 1));
                                    return (
                                        <label
                                            key={d.id}
                                            className={`flex items-center gap-2.5 p-2 rounded-xl border text-xs cursor-pointer transition-all select-none ${checked
                                                    ? "bg-blue-50/90 border-blue-300 text-slate-900 shadow-2xs"
                                                    : "bg-white border-slate-200/80 hover:border-slate-300 text-slate-700"
                                                }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => toggleSource(d.id)}
                                                className="w-4 h-4 accent-blue-600 rounded shrink-0 cursor-pointer"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <div className="font-semibold truncate flex items-center gap-1.5" title={d.title}>
                                                    <span className="truncate">{d.title}</span>
                                                    {d.deckType === "reference" && (
                                                        <span className="shrink-0 px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[9px] font-bold">
                                                            Tham chiếu
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-slate-500 mt-0.5">
                                                    <span className="font-bold text-slate-700">{d.level || "N5"}</span>
                                                    <span>•</span>
                                                    <span>{d.cards?.length ?? 0} thẻ</span>
                                                    {showFolderTag && (
                                                        <>
                                                            <span>•</span>
                                                            <span
                                                                className="inline-flex items-center gap-0.5 text-slate-600 font-medium truncate max-w-[140px]"
                                                                title={folderInfo.path}
                                                            >
                                                                <span className="material-symbols-outlined text-[11px] text-amber-500">folder</span>
                                                                <span className="truncate">{folderInfo.title}</span>
                                                            </span>
                                                        </>
                                                    )}
                                                    {d.access !== "owner" && (
                                                        <>
                                                            <span>•</span>
                                                            <span className="text-indigo-600 font-medium">Được chia sẻ</span>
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

                    {/* Cột phải: Thông tin bộ thẻ (dùng chung cho cả 2 chế độ) */}
                    <div className="flex flex-col gap-3 p-3.5 rounded-2xl bg-white border border-slate-200/90">
                        <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                            {mergeMode === "reference" ? "2. Thông tin bộ thẻ tham chiếu" : "2. Thông tin bộ thẻ mới"}
                        </span>

                        <div className="flex flex-col gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Tên bộ thẻ <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={newTitle}
                                    onChange={(e) => setNewTitle(e.target.value)}
                                    placeholder={suggestedTitle || "VD: Tổng hợp Từ vựng N3"}
                                    maxLength={120}
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                {!newTitle.trim() && suggestedTitle && (
                                    <p className="text-[11px] text-slate-400 mt-1 truncate">
                                        Mặc định sẽ lấy tên: <span className="text-slate-600 font-medium">{suggestedTitle}</span>
                                    </p>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        Trình độ JLPT
                                    </label>
                                    <SelectDropdown
                                        aria-label="Trình độ JLPT"
                                        icon="school"
                                        value={displayLevel}
                                        onValueChange={(nextValue) => {
                                            setNewLevel(nextValue);
                                            setLevelTouched(true);
                                        }}
                                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                        {LEVELS.map((lvl) => (
                                            <option key={lvl} value={lvl}>
                                                {lvl}
                                            </option>
                                        ))}
                                    </SelectDropdown>
                                </div>

                                <div>
                                    <label htmlFor={destinationFolderId} className="block text-xs font-semibold text-slate-700 mb-1">
                                        Thư mục
                                    </label>
                                    <FolderFilterDropdown
                                        id={destinationFolderId}
                                        ariaLabel="Thư mục"
                                        value={folderId}
                                        folders={ownedFolders}
                                        beforeFolders={[{ value: "", label: "Ngoài cùng (Không thư mục)", icon: "folder_open" }]}
                                        onChange={setFolderId}
                                        fieldClassName="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Mô tả (không bắt buộc)
                                </label>
                                <textarea
                                    value={newDescription}
                                    onChange={(e) => setNewDescription(e.target.value)}
                                    rows={2}
                                    maxLength={500}
                                    placeholder="Ghi chú ngắn về bộ thẻ tổng hợp này..."
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* BƯỚC 3: CÀI ĐẶT XỬ LÝ */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                        3. Tùy chọn xử lý
                    </span>

                    <div className={`grid grid-cols-1 ${mergeMode === "copy" ? "sm:grid-cols-2" : ""} gap-2.5`}>
                        <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                            <label className="flex items-start gap-2.5 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={skipDuplicates}
                                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                                    className="mt-0.5 w-4 h-4 accent-blue-600 rounded cursor-pointer"
                                />
                                <span className="text-xs">
                                    <span className="font-bold text-slate-800 block">
                                        Loại bỏ từ trùng lặp
                                        {previewStats.duplicateCount > 0 && (
                                            <span className="ml-1.5 px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px]">
                                                {previewStats.duplicateCount} thẻ trùng
                                            </span>
                                        )}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                        {mergeMode === "reference"
                                            ? "Nhóm các thẻ cùng mặt từ và mặc định giữ một thẻ theo tiến độ ôn."
                                            : "Nhóm các thẻ cùng mặt từ và mặc định giữ thẻ xuất hiện đầu tiên."}
                                    </span>
                                </span>
                            </label>
                            {previewStats.duplicateCount > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="ml-6 mt-2"
                                    disabled={submitting}
                                    onClick={() => setDuplicateDetailsOpen(true)}
                                >
                                    Xem chi tiết
                                </Button>
                            )}
                        </div>

                        {mergeMode === "copy" && (
                            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200/80 cursor-pointer hover:border-blue-300 transition-colors">
                                <input
                                    type="checkbox"
                                    checked={keepProgress}
                                    onChange={(e) => setKeepProgress(e.target.checked)}
                                    className="mt-0.5 w-4 h-4 accent-blue-600 rounded cursor-pointer"
                                />
                                <div className="text-xs">
                                    <span className="font-bold text-slate-800 block">Giữ nguyên tiến độ hiện tại</span>
                                    <span className="text-[11px] text-slate-500">
                                        Bảo lưu lịch sử ôn tập sang thẻ mới, không cần học lại từ đầu.
                                    </span>
                                </div>
                            </label>
                        )}
                    </div>

                    {mergeMode === "copy" ? (
                        <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-rose-50/50 border border-rose-200/80 cursor-pointer hover:border-rose-300 transition-colors">
                            <input
                                type="checkbox"
                                checked={deleteSourceDecks}
                                onChange={(e) => setDeleteSourceDecks(e.target.checked)}
                                className="mt-0.5 w-4 h-4 accent-rose-600 rounded cursor-pointer"
                            />
                            <div className="text-xs">
                                <span className="font-bold text-rose-800 block">
                                    Xoá các bộ thẻ nguồn sau khi tạo bộ thẻ mới
                                </span>
                                <span className="text-[11px] text-rose-600">
                                    Chỉ xoá các bộ thẻ thuộc quyền sở hữu của bạn ({previewStats.ownedSourceCount} bộ). Thao tác này không thể hoàn tác.
                                </span>
                            </div>
                        </label>
                    ) : (
                        <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-indigo-50/80 border border-indigo-200/80 text-xs text-indigo-900">
                            <span className="material-symbols-outlined text-[18px] text-indigo-600 shrink-0 mt-0.5">info</span>
                            <div>
                                <span className="font-bold block">Tham chiếu trực tiếp thẻ & tiến độ SRS cũ</span>
                                <span className="text-[11px] text-indigo-800">
                                    Không tạo dữ liệu thẻ hay lịch sử ôn mới. Khi bạn học hoặc làm bài trên bộ thẻ này, tiến độ SRS sẽ cập nhật đồng bộ với bộ thẻ gốc; khi xoá bộ tham chiếu, các bộ gốc vẫn còn nguyên vẹn.
                                </span>
                            </div>
                        </div>
                    )}
                </div>
            </form>
        </Modal>
        {isOpen && duplicateDetailsOpen && (
            <MergeDuplicateDetails
                key={duplicateScope}
                sourceDeckIds={sourceDeckIds}
                mergeMode={requestMode}
                initialChoices={skipDuplicates ? duplicateChoices : undefined}
                keepAll={!skipDuplicates}
                onClose={() => setDuplicateDetailsOpen(false)}
                onApply={(choices) => {
                    setReviewedChoices({ scope: duplicateScope, choices });
                    setSkipDuplicates(true);
                    setDuplicateDetailsOpen(false);
                }}
            />
        )}
        </>
    );
};
