import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { canEditDeck } from "@/lib/deckUtils";
import { flattenFolders } from "@/features/folders/components/folderTree";
import { mergeDecks } from "@/services/deckService";
import { extractErrorMessage } from "@/services/apiClient";
import type { Deck, FolderNode } from "@/types/api.types";

const LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;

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
    const [targetMode, setTargetMode] = useState<"new" | "existing">("new");
    const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
    const [targetDeckId, setTargetDeckId] = useState<string>("");
    const [newTitle, setNewTitle] = useState("");
    const [newDescription, setNewDescription] = useState("");
    const [newLevel, setNewLevel] = useState<string>("N5");
    const [folderId, setFolderId] = useState<string>(defaultFolderId || "");
    const [searchQuery, setSearchQuery] = useState("");

    const [skipDuplicates, setSkipDuplicates] = useState(true);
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
        setTargetMode("new");
        setSelectedSourceIds(initialSourceDeckIds);
        setTargetDeckId("");
        setNewTitle("");
        setNewDescription("");
        setNewLevel("N5");
        setLevelTouched(false);
        setFolderId(defaultFolderId || "");
        setSearchQuery("");
        setSkipDuplicates(true);
        setKeepProgress(true);
        setDeleteSourceDecks(false);
        setError("");
    }, [isOpen, initialSourceDeckIds, defaultFolderId]);

    // Khi chuyển sang chế độ gộp vào bộ có sẵn: luôn tắt và khóa tùy chọn xóa bộ thẻ nguồn
    const handleSwitchMode = (mode: "new" | "existing") => {
        setTargetMode(mode);
        setError("");
        if (mode === "existing") {
            setDeleteSourceDecks(false);
            // Nếu chưa chọn bộ đích, tự chọn bộ chỉnh sửa được đầu tiên không nằm trong source
            if (!targetDeckId) {
                const candidate = decks.find((d) => canEditDeck(d) && !selectedSourceIds.includes(d.id));
                if (candidate) setTargetDeckId(candidate.id);
            }
        }
    };

    const flatFolders = useMemo(() => flattenFolders(folders), [folders]);

    // Danh sách bộ thẻ có thể làm bộ đích (phải có quyền chỉnh sửa)
    const editableDecks = useMemo(
        () => decks.filter((d) => canEditDeck(d)),
        [decks]
    );

    // Lọc bộ thẻ nguồn theo ô tìm kiếm
    const filteredSourceDecks = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return decks.filter((d) => {
            if (targetMode === "existing" && d.id === targetDeckId) return false;
            if (!q) return true;
            return (
                d.title.toLowerCase().includes(q) ||
                (d.level ?? "").toLowerCase().includes(q)
            );
        });
    }, [decks, searchQuery, targetMode, targetDeckId]);

    // Các bộ nguồn thực tế sẽ được ghép (loại bỏ bộ đích nếu ở chế độ existing)
    const effectiveSourceDecks = useMemo(() => {
        const deckMap = new Map(decks.map((d) => [d.id, d]));
        return selectedSourceIds
            .filter((id) => targetMode !== "existing" || id !== targetDeckId)
            .map((id) => deckMap.get(id))
            .filter((d): d is Deck => Boolean(d));
    }, [decks, selectedSourceIds, targetMode, targetDeckId]);

    const targetDeck = useMemo(
        () => (targetMode === "existing" ? decks.find((d) => d.id === targetDeckId) ?? null : null),
        [decks, targetMode, targetDeckId]
    );

    // Gợi ý tên bộ thẻ mới và cấp độ khi chọn các bộ nguồn
    const suggestedTitle = useMemo(() => {
        if (effectiveSourceDecks.length === 0) return "";
        if (effectiveSourceDecks.length <= 2) {
            return effectiveSourceDecks.map((d) => d.title).join(" + ");
        }
        return `${effectiveSourceDecks[0].title} + ${effectiveSourceDecks.length - 1} bộ khác`;
    }, [effectiveSourceDecks]);

    useEffect(() => {
        if (!levelTouched && effectiveSourceDecks.length > 0 && effectiveSourceDecks[0].level) {
            setNewLevel(effectiveSourceDecks[0].level);
        }
    }, [effectiveSourceDecks, levelTouched]);

    // Tính toán thống kê xem trước (Preview)
    const previewStats = useMemo(() => {
        let totalRawCards = 0;
        let duplicateCount = 0;
        const seen = new Set<string>();

        if (targetDeck) {
            for (const c of targetDeck.cards ?? []) {
                const key = c.term.trim().toLowerCase();
                if (key) seen.add(key);
            }
        }

        for (const d of effectiveSourceDecks) {
            for (const c of d.cards ?? []) {
                totalRawCards++;
                const key = c.term.trim().toLowerCase();
                if (key && seen.has(key)) {
                    duplicateCount++;
                } else if (key) {
                    seen.add(key);
                }
            }
        }

        const addedCards = skipDuplicates ? totalRawCards - duplicateCount : totalRawCards;
        const finalDeckTotal = (targetDeck?.cards?.length ?? 0) + addedCards;

        return {
            sourceCount: effectiveSourceDecks.length,
            totalRawCards,
            duplicateCount,
            addedCards,
            finalDeckTotal,
            ownedSourceCount: effectiveSourceDecks.filter((d) => d.access === "owner").length,
        };
    }, [effectiveSourceDecks, targetDeck, skipDuplicates]);

    const toggleSource = (deckId: string) => {
        setSelectedSourceIds((prev) =>
            prev.includes(deckId) ? prev.filter((id) => id !== deckId) : [...prev, deckId]
        );
    };

    const canSubmit = useMemo(() => {
        if (submitting) return false;
        if (targetMode === "new") {
            const finalTitle = (newTitle.trim() || suggestedTitle).trim();
            return effectiveSourceDecks.length >= 2 && finalTitle.length > 0;
        }
        return Boolean(targetDeck) && effectiveSourceDecks.length >= 1;
    }, [submitting, targetMode, newTitle, suggestedTitle, effectiveSourceDecks.length, targetDeck]);

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!canSubmit) return;

        setSubmitting(true);
        setError("");
        try {
            const isExisting = targetMode === "existing" && Boolean(targetDeck);
            const finalTitle = (newTitle.trim() || suggestedTitle).trim();
            const result = await mergeDecks({
                sourceDeckIds: effectiveSourceDecks.map((d) => d.id),
                targetDeckId: isExisting ? targetDeck!.id : null,
                newDeckTitle: isExisting ? undefined : finalTitle,
                newDeckDescription: isExisting ? undefined : (newDescription.trim() || undefined),
                newDeckLevel: isExisting ? undefined : newLevel,
                folderId: isExisting ? undefined : (folderId || null),
                skipDuplicates,
                keepProgress,
                // Bảo vệ tuyệt đối: không bao giờ gửi deleteSourceDecks = true khi gộp vào bộ có sẵn
                deleteSourceDecks: isExisting ? false : deleteSourceDecks,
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
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            size="3xl"
            icon="merge"
            title="Ghép bộ thẻ"
            subtitle="Gộp nhiều bộ thẻ thành một bộ hoàn chỉnh hoặc thêm vào bộ thẻ có sẵn"
            closeOnBackdrop={!submitting}
            footer={
                <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                    <div className="text-xs text-slate-500">
                        {effectiveSourceDecks.length > 0 ? (
                            <span>
                                Dự kiến:{" "}
                                <strong className="text-slate-800">{previewStats.finalDeckTotal} thẻ</strong>{" "}
                                {skipDuplicates && previewStats.duplicateCount > 0 && (
                                    <span className="text-emerald-700 font-medium">
                                        (đã lọc {previewStats.duplicateCount} thẻ trùng)
                                    </span>
                                )}
                            </span>
                        ) : (
                            <span>Chọn ít nhất {targetMode === "new" ? "2 bộ thẻ nguồn" : "1 bộ thẻ nguồn"}</span>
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
                            <span className="material-symbols-outlined text-[18px]">merge</span>
                            <span>
                                {targetMode === "new" ? "Tạo bộ thẻ ghép" : "Gộp vào bộ thẻ"}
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
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                    <button
                        type="button"
                        onClick={() => handleSwitchMode("new")}
                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${targetMode === "new"
                                ? "bg-white text-blue-700 shadow-xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                    >
                        <span className="material-symbols-outlined text-[17px]">create_new_folder</span>
                        <span>Tạo bộ thẻ mới</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => handleSwitchMode("existing")}
                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${targetMode === "existing"
                                ? "bg-white text-blue-700 shadow-xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                    >
                        <span className="material-symbols-outlined text-[17px]">library_add</span>
                        <span>Gộp vào bộ thẻ có sẵn</span>
                    </button>
                </div>

                {/* BƯỚC 2: CHIA 2 CỘT (CHỌN NGUỒN & ĐÍCH) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Cột trái: Danh sách bộ thẻ nguồn */}
                    <div className="flex flex-col gap-2.5 p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/90">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                1. Chọn bộ thẻ nguồn
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold">
                                Đã chọn {effectiveSourceDecks.length}
                            </span>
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

                        <div className="max-h-60 overflow-y-auto flex flex-col gap-1.5 pr-1 [scrollbar-width:thin]">
                            {filteredSourceDecks.length === 0 ? (
                                <p className="text-xs text-slate-400 text-center py-6">
                                    Không có bộ thẻ phù hợp.
                                </p>
                            ) : (
                                filteredSourceDecks.map((d) => {
                                    const checked = selectedSourceIds.includes(d.id);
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
                                                <div className="font-semibold truncate" title={d.title}>
                                                    {d.title}
                                                </div>
                                                <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mt-0.5">
                                                    <span className="font-bold text-slate-700">{d.level || "N5"}</span>
                                                    <span>•</span>
                                                    <span>{d.cards?.length ?? 0} thẻ</span>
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

                    {/* Cột phải: Thông tin bộ thẻ đích */}
                    <div className="flex flex-col gap-3 p-3.5 rounded-2xl bg-white border border-slate-200/90">
                        <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                            {targetMode === "new" ? "2. Thông tin bộ thẻ mới" : "2. Chọn bộ thẻ đích"}
                        </span>

                        {targetMode === "new" ? (
                            <div className="flex flex-col gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        Tên bộ thẻ mới <span className="text-rose-500">*</span>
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
                                        <select
                                            value={newLevel}
                                            onChange={(e) => {
                                                setNewLevel(e.target.value);
                                                setLevelTouched(true);
                                            }}
                                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            {LEVELS.map((lvl) => (
                                                <option key={lvl} value={lvl}>
                                                    {lvl}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                                            Thư mục
                                        </label>
                                        <select
                                            value={folderId}
                                            onChange={(e) => setFolderId(e.target.value)}
                                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            <option value="">Ngoài cùng (Không thư mục)</option>
                                            {flatFolders.map((f) => (
                                                <option key={f.id} value={f.id}>
                                                    {"— ".repeat(f.depth)}{f.title}
                                                </option>
                                            ))}
                                        </select>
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
                        ) : (
                            <div className="flex flex-col gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        Bộ thẻ nhận thẻ <span className="text-rose-500">*</span>
                                    </label>
                                    {editableDecks.length === 0 ? (
                                        <p className="text-xs text-amber-700 bg-amber-50 p-3 rounded-xl border border-amber-200">
                                            Bạn chưa có bộ thẻ nào có quyền chỉnh sửa để làm bộ đích.
                                        </p>
                                    ) : (
                                        <select
                                            value={targetDeckId}
                                            onChange={(e) => setTargetDeckId(e.target.value)}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                                        >
                                            <option value="">-- Chọn bộ thẻ đích --</option>
                                            {editableDecks.map((d) => (
                                                <option key={d.id} value={d.id}>
                                                    {d.title} ({d.level || "N5"} • {d.cards?.length ?? 0} thẻ)
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                </div>

                                {targetDeck && (
                                    <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 text-xs text-slate-700 space-y-1">
                                        <div className="font-bold text-blue-900 flex items-center gap-1.5">
                                            <span className="material-symbols-outlined text-[16px]">info</span>
                                            Thông tin bộ đích
                                        </div>
                                        <p>
                                            Hiện có <strong>{targetDeck.cards?.length ?? 0} thẻ</strong>.
                                            Sau khi gộp sẽ thêm <strong>+{previewStats.addedCards} thẻ</strong> mới
                                            (tổng <strong>{previewStats.finalDeckTotal} thẻ</strong>).
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* BƯỚC 3: CÀI ĐẶT XỬ LÝ */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                        3. Tùy chọn xử lý
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200/80 cursor-pointer hover:border-blue-300 transition-colors">
                            <input
                                type="checkbox"
                                checked={skipDuplicates}
                                onChange={(e) => setSkipDuplicates(e.target.checked)}
                                className="mt-0.5 w-4 h-4 accent-blue-600 rounded cursor-pointer"
                            />
                            <div className="text-xs">
                                <span className="font-bold text-slate-800 block">
                                    Loại bỏ từ trùng lặp
                                    {previewStats.duplicateCount > 0 && (
                                        <span className="ml-1.5 px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px]">
                                            {previewStats.duplicateCount} từ trùng
                                        </span>
                                    )}
                                </span>
                                <span className="text-[11px] text-slate-500">
                                    Tự động bỏ qua các từ vựng giống nhau đã xuất hiện.
                                </span>
                            </div>
                        </label>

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
                                    Bảo lưu lịch sử ôn tập của từng từ, không cần học lại từ đầu.
                                </span>
                            </div>
                        </label>
                    </div>

                    {/* QUY TẮC BẢO VỆ: Chỉ hiển thị tùy chọn xoá bộ thẻ gốc khi tạo bộ thẻ mới hoàn toàn */}
                    {targetMode === "new" && (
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
                    )}
                </div>
            </form>
        </Modal>
    );
};
