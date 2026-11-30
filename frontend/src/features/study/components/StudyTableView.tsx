import React, { useMemo, useRef, useState } from "react";
import { formatSummaryMeaning } from "@/lib/cardContent";
import { splitTermPos } from "@/lib/jaUtils";
import { StudyDictButton } from "@/features/dictionary/components/StudyDictButton";
import type { Card } from "@/types/api.types";

export type TableFace = "term" | "reading" | "meaning";

interface TableColumn {
    id: string;
    faces: TableFace[];
    widthPx: number;
}

const FACE_LABELS: Record<TableFace, string> = {
    term: "Thuật ngữ",
    reading: "Cách đọc",
    meaning: "Định nghĩa",
};

const DEFAULT_COLUMNS: TableColumn[] = [
    { id: "term", faces: ["term"], widthPx: 250 },
    { id: "reading", faces: ["reading"], widthPx: 210 },
    { id: "meaning", faces: ["meaning"], widthPx: 380 },
];

const KNOWN_COL_WIDTH = 112;

const jaCollator = new Intl.Collator("ja", { sensitivity: "base", numeric: true });
const viCollator = new Intl.Collator("vi", { sensitivity: "base", numeric: true });

function getFaceRawText(card: Card, face: TableFace): string {
    if (face === "term") return splitTermPos(card.term).cleanTerm.trim();
    if (face === "reading") return (card.reading ?? "").trim();
    return card.meaning.trim();
}

function getColumnCombinedText(card: Card, faces: TableFace[]): string {
    const parts = faces.map((f) => getFaceRawText(card, f)).filter((s) => s.length > 0);
    return parts.join(" - ");
}

function getColumnSortKey(card: Card, faces: TableFace[]): string {
    if (faces.length === 1 && faces[0] === "meaning") {
        return formatSummaryMeaning(card.meaning).trim();
    }
    return getColumnCombinedText(card, faces);
}

interface StudyTableViewProps {
    cards: Card[];
    isShuffled: boolean;
    shuffledIds: readonly string[] | null;
    shuffleVersion: number;
    textAlign: "center" | "left";
    canSpeak: boolean;
    onSpeakCard: (card: Card) => void;
    onToggleShuffle: (nextState?: boolean) => void;
    onReshuffle: () => void;
    onClearShuffleForSort: () => void;
    onStartSwipeUnknown?: (unknownIds: string[]) => void;
}

/**
 * Chế độ học Dạng bảng:
 * - 4 cột mặc định: Thuật ngữ, Cách đọc, Định nghĩa và tick Thuộc rồi.
 * - Kéo ranh giới cột ở hàng tiêu đề để thay đổi độ rộng.
 * - Tick ô cạnh dấu "..." trên đầu mỗi cột để ẩn/hiện toàn bộ cột; click từng ô đang ẩn để lật 3D.
 * - Menu "..." trên đầu cột hỗ trợ Ghép 2 mặt bất kỳ (nối bằng " - ") và Sắp xếp A-Z / Z-A (Nhật / Việt).
 */
export const StudyTableView: React.FC<StudyTableViewProps> = ({
    cards,
    isShuffled,
    shuffledIds,
    shuffleVersion,
    textAlign,
    canSpeak,
    onSpeakCard,
    onToggleShuffle,
    onReshuffle,
    onClearShuffleForSort,
    onStartSwipeUnknown,
}) => {
    const [columns, setColumns] = useState<TableColumn[]>(DEFAULT_COLUMNS);
    const [hiddenCols, setHiddenCols] = useState<Record<string, boolean>>({});
    const [revealedCells, setRevealedCells] = useState<Set<string>>(() => new Set());
    const [knownIds, setKnownIds] = useState<Set<string>>(() => new Set());
    const [filterMode, setFilterMode] = useState<"all" | "unknown" | "known">("all");
    const [openColMenuId, setOpenColMenuId] = useState<string | null>(null);
    const [colSortState, setColSortState] = useState<{
        colId: string;
        dir: "asc" | "desc";
        atShuffleVersion: number;
    } | null>(null);

    const activeColSort =
        colSortState && colSortState.atShuffleVersion === shuffleVersion ? colSortState : null;

    // Theo dõi kéo thay đổi độ rộng cột bằng pointer events
    const resizeRef = useRef<{ colId: string; startX: number; startWidth: number } | null>(null);

    const startColumnResize = (colId: string, startWidth: number, e: React.PointerEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        resizeRef.current = { colId, startX: e.clientX, startWidth };

        const onMove = (ev: PointerEvent) => {
            const r = resizeRef.current;
            if (!r) return;
            const nextWidth = Math.max(120, Math.min(720, Math.round(r.startWidth + (ev.clientX - r.startX))));
            setColumns((prev) => prev.map((c) => (c.id === r.colId ? { ...c, widthPx: nextWidth } : c)));
        };

        const onUp = () => {
            resizeRef.current = null;
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
        };

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    };

    const toggleHideColumn = (colId: string) => {
        setHiddenCols((prev) => {
            const nextHidden = !prev[colId];
            return { ...prev, [colId]: nextHidden };
        });
        // Khi bật/tắt ẩn toàn cột thì đặt lại các ô lật riêng lẻ của cột đó để đồng bộ với checkbox header
        setRevealedCells((prev) => {
            const next = new Set(prev);
            const suffix = `:${colId}`;
            for (const key of next) {
                if (key.endsWith(suffix)) next.delete(key);
            }
            return next;
        });
    };

    const toggleRevealCell = (cardId: string, colId: string) => {
        const key = `${cardId}:${colId}`;
        setRevealedCells((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const toggleKnown = (cardId: string) => {
        setKnownIds((prev) => {
            const next = new Set(prev);
            if (next.has(cardId)) next.delete(cardId);
            else next.add(cardId);
            return next;
        });
    };

    const toggleAllKnown = () => {
        if (cards.length === 0) return;
        const allSelected = cards.every((c) => knownIds.has(c.id));
        setKnownIds(allSelected ? new Set() : new Set(cards.map((c) => c.id)));
    };

    // Ghép 2 cột mặt thẻ bất kỳ thành 1 cột chung, xóa viền ngăn cách giữa chúng
    const handleMergeColumns = (targetColId: string, faceToMerge: TableFace) => {
        setOpenColMenuId(null);
        setColumns((prev) => {
            const targetCol = prev.find((c) => c.id === targetColId);
            const sourceCol = prev.find((c) => c.id !== targetColId && c.faces.includes(faceToMerge));
            if (!targetCol || !sourceCol) return prev;

            const mergedFaces = [...targetCol.faces, ...sourceCol.faces];
            const mergedId = mergedFaces.join("+");
            const mergedWidth = Math.min(680, targetCol.widthPx + Math.round(sourceCol.widthPx * 0.65));

            return prev
                .filter((c) => c.id !== sourceCol.id)
                .map((c) => (c.id === targetCol.id ? { id: mergedId, faces: mergedFaces, widthPx: mergedWidth } : c));
        });
    };

    // Tách cột đã ghép về lại từng mặt riêng lẻ
    const handleSplitColumn = (colId: string) => {
        setOpenColMenuId(null);
        setColumns((prev) => {
            const idx = prev.findIndex((c) => c.id === colId);
            if (idx === -1 || prev[idx].faces.length <= 1) return prev;
            const splitCols: TableColumn[] = prev[idx].faces.map((f) => ({
                id: f,
                faces: [f],
                widthPx: DEFAULT_COLUMNS.find((d) => d.id === f)?.widthPx ?? 220,
            }));
            return [...prev.slice(0, idx), ...splitCols, ...prev.slice(idx + 1)];
        });
    };

    const handleSortByColumn = (colId: string, dir: "asc" | "desc") => {
        setOpenColMenuId(null);
        setColSortState({ colId, dir, atShuffleVersion: shuffleVersion });
        if (isShuffled) onClearShuffleForSort();
    };

    const handleOrderMode = (mode: "default" | "shuffle") => {
        setColSortState(null);
        if (mode === "default") {
            onToggleShuffle(false);
        } else if (!isShuffled) {
            onToggleShuffle(true);
        } else {
            onReshuffle();
        }
    };

    // Tính danh sách dòng theo cấu hình sắp xếp & lọc
    const orderedCards = useMemo(() => {
        let list = [...cards];

        if (activeColSort) {
            const sortCol = columns.find((c) => c.id === activeColSort.colId);
            if (sortCol) {
                const useVi = sortCol.faces[0] === "meaning";
                const collator = useVi ? viCollator : jaCollator;
                const factor = activeColSort.dir === "asc" ? 1 : -1;
                list.sort((a, b) => {
                    const va = getColumnSortKey(a, sortCol.faces);
                    const vb = getColumnSortKey(b, sortCol.faces);
                    if (!va && !vb) return 0;
                    if (!va) return 1;
                    if (!vb) return -1;
                    return collator.compare(va, vb) * factor;
                });
            }
        } else if (isShuffled && shuffledIds && shuffledIds.length > 0) {
            const rank = new Map<string, number>();
            shuffledIds.forEach((id, idx) => rank.set(id, idx));
            list.sort((a, b) => (rank.get(a.id) ?? 999999) - (rank.get(b.id) ?? 999999));
        }

        if (filterMode === "unknown") {
            list = list.filter((c) => !knownIds.has(c.id));
        } else if (filterMode === "known") {
            list = list.filter((c) => knownIds.has(c.id));
        }
        return list;
    }, [cards, activeColSort, columns, isShuffled, shuffledIds, filterMode, knownIds]);

    const knownCount = cards.filter((c) => knownIds.has(c.id)).length;
    const unknownIds = cards.filter((c) => !knownIds.has(c.id)).map((c) => c.id);
    const knownPct = cards.length > 0 ? Math.round((knownCount / cards.length) * 100) : 0;
    const allCardsKnown = cards.length > 0 && knownCount === cards.length;
    const totalTableWidth = columns.reduce((s, c) => s + c.widthPx, 0) + KNOWN_COL_WIDTH;

    const activeSortCol = activeColSort ? columns.find((c) => c.id === activeColSort.colId) : null;

    return (
        <div
            className="flex flex-col gap-3.5"
            onClick={() => {
                if (openColMenuId) setOpenColMenuId(null);
            }}
        >
            {/* Thanh công cụ bảng: Sắp xếp + Lọc + Tiến độ thuộc */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-white border border-slate-200/90 shadow-xs">
                <div className="flex flex-wrap items-center gap-2">
                    {/* Nhóm Sắp xếp */}
                    <div role="group" className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/60 text-xs">
                        <button
                            type="button"
                            onClick={() => handleOrderMode("default")}
                            className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                                !isShuffled && !activeColSort
                                    ? "bg-white text-blue-700 shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            Theo thứ tự
                        </button>
                        <button
                            type="button"
                            onClick={() => handleOrderMode("shuffle")}
                            className={`px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 transition-all cursor-pointer ${
                                isShuffled && !activeColSort
                                    ? "bg-white text-blue-700 shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                shuffle
                            </span>
                            <span>Xáo thẻ</span>
                        </button>
                    </div>

                    {isShuffled && !activeColSort && cards.length > 1 && (
                        <button
                            type="button"
                            onClick={onReshuffle}
                            className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            title="Xáo sang thứ tự ngẫu nhiên mới"
                        >
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                autorenew
                            </span>
                            <span>Xáo lại</span>
                        </button>
                    )}

                    {activeSortCol && activeColSort && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-50 border border-indigo-200/80 text-indigo-800 text-xs font-semibold">
                            <span>
                                Đang xếp {activeColSort.dir === "asc" ? "A → Z" : "Z → A"}:{" "}
                                {activeSortCol.faces.map((f) => FACE_LABELS[f]).join(" - ")}
                            </span>
                            <button
                                type="button"
                                onClick={() => setColSortState(null)}
                                className="ml-0.5 text-indigo-500 hover:text-indigo-900 cursor-pointer"
                                title="Bỏ sắp xếp cột"
                            >
                                <span className="material-symbols-outlined text-[14px]">close</span>
                            </button>
                        </span>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {/* Lọc nhanh theo trạng thái thuộc */}
                    <div role="group" className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/60 text-xs">
                        {(
                            [
                                { id: "all", label: `Tất cả (${cards.length})` },
                                { id: "unknown", label: `Chưa thuộc (${unknownIds.length})` },
                                { id: "known", label: `Thuộc (${knownCount})` },
                            ] as const
                        ).map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setFilterMode(tab.id)}
                                className={`px-2 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                                    filterMode === tab.id
                                        ? "bg-white text-slate-900 shadow-xs"
                                        : "text-slate-600 hover:text-slate-900"
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* Tiến độ thuộc trong bảng */}
                    <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 rounded-xl tabular-nums">
                            Đã thuộc {knownCount}/{cards.length} ({knownPct}%)
                        </span>
                        {onStartSwipeUnknown && unknownIds.length > 0 && unknownIds.length < cards.length && (
                            <button
                                type="button"
                                onClick={() => onStartSwipeUnknown(unknownIds)}
                                className="px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold transition-colors cursor-pointer"
                                title="Chuyển các từ chưa thuộc sang chế độ Lướt thẻ"
                            >
                                Lướt {unknownIds.length} từ chưa thuộc →
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Khung Bảng 4 Cột */}
            <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
                <div className="overflow-x-auto max-h-[72vh] overflow-y-auto [scrollbar-width:thin]">
                    <table
                        className="w-full border-collapse table-fixed text-left"
                        style={{ minWidth: `${totalTableWidth}px` }}
                    >
                        <colgroup>
                            {columns.map((col) => (
                                <col key={col.id} style={{ width: `${col.widthPx}px` }} />
                            ))}
                            <col style={{ width: `${KNOWN_COL_WIDTH}px` }} />
                        </colgroup>

                        <thead className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur-xs border-b border-slate-200 shadow-2xs">
                            <tr>
                                {columns.map((col) => {
                                    const label = col.faces.map((f) => FACE_LABELS[f]).join(" - ");
                                    const isHidden = Boolean(hiddenCols[col.id]);
                                    const isMenuOpen = openColMenuId === col.id;
                                    const isSortedByThis = activeColSort?.colId === col.id;
                                    // Các mặt còn lại nằm ở cột khác để cho phép ghép 2 mặt bất kỳ
                                    const mergeableFaces = columns
                                        .filter((other) => other.id !== col.id && other.faces.length === 1)
                                        .flatMap((other) => other.faces);

                                    return (
                                        <th
                                            key={col.id}
                                            scope="col"
                                            className="relative px-3.5 py-3 text-xs font-bold text-slate-800 select-none border-r border-slate-200/80 align-middle"
                                        >
                                            <div className="flex items-start justify-between gap-2 pr-1">
                                                {/* Tên cột + dấu hiệu sắp xếp */}
                                                <div className="flex items-center gap-1 min-w-0">
                                                    <span className="truncate" title={label}>
                                                        {label}
                                                    </span>
                                                    {isSortedByThis && activeColSort && (
                                                        <span className="text-indigo-600 font-black shrink-0">
                                                            {activeColSort.dir === "asc" ? "↑" : "↓"}
                                                        </span>
                                                    )}
                                                </div>

                                                {/* Góc trên bên phải: Checkbox ẩn cột nằm bên trái nút (...) */}
                                                <div
                                                    className="flex items-center gap-1.5 shrink-0"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    <label
                                                        className="inline-flex items-center gap-1 cursor-pointer text-[11px] font-medium text-slate-500 hover:text-slate-800"
                                                        title={isHidden ? "Bỏ tick để hiện lại tất cả cột này" : "Tick vào để ẩn toàn bộ cột này"}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={isHidden}
                                                            onChange={() => toggleHideColumn(col.id)}
                                                            aria-label={`Ẩn cột ${label}`}
                                                            className="w-3.5 h-3.5 accent-blue-600 rounded cursor-pointer"
                                                        />
                                                        <span className="hidden sm:inline text-[10px]">Ẩn</span>
                                                    </label>

                                                    {/* Dấu (...) mở menu Ghép thẻ & Sắp xếp A-Z / Z-A */}
                                                    <div className="relative">
                                                        <button
                                                            type="button"
                                                            onClick={() => setOpenColMenuId(isMenuOpen ? null : col.id)}
                                                            aria-expanded={isMenuOpen}
                                                            aria-label={`Tùy chọn cột ${label}`}
                                                            title={`Tùy chọn cột ${label}`}
                                                            className={`p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 transition-colors cursor-pointer ${
                                                                isMenuOpen ? "bg-slate-200 text-slate-900" : ""
                                                            }`}
                                                        >
                                                            <span className="material-symbols-outlined text-[17px] block" aria-hidden="true">
                                                                more_horiz
                                                            </span>
                                                        </button>

                                                        {isMenuOpen && (
                                                            <div className="absolute right-0 top-full mt-1 w-52 p-1.5 rounded-xl bg-white border border-slate-200 shadow-xl z-40 text-xs font-medium text-slate-700 animate-reveal">
                                                                {/* Option Ghép thẻ (chỉ khi cột chưa ghép và còn mặt đơn để ghép) */}
                                                                {col.faces.length === 1 && mergeableFaces.length > 0 && (
                                                                    <div className="pb-1.5 mb-1.5 border-b border-slate-100">
                                                                        <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                                                            Ghép thẻ với:
                                                                        </div>
                                                                        {mergeableFaces.map((targetFace) => (
                                                                            <button
                                                                                key={targetFace}
                                                                                type="button"
                                                                                onClick={() => handleMergeColumns(col.id, targetFace)}
                                                                                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2 transition-colors cursor-pointer"
                                                                            >
                                                                                <span className="material-symbols-outlined text-[15px] text-blue-600" aria-hidden="true">
                                                                                    merge_type
                                                                                </span>
                                                                                <span>{FACE_LABELS[targetFace]}</span>
                                                                            </button>
                                                                        ))}
                                                                    </div>
                                                                )}

                                                                {/* Option Tách cột nếu cột này đang ghép */}
                                                                {col.faces.length > 1 && (
                                                                    <div className="pb-1.5 mb-1.5 border-b border-slate-100">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleSplitColumn(col.id)}
                                                                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-amber-50 hover:text-amber-800 flex items-center gap-2 transition-colors cursor-pointer"
                                                                        >
                                                                            <span className="material-symbols-outlined text-[15px] text-amber-600" aria-hidden="true">
                                                                                call_split
                                                                            </span>
                                                                            <span>Tách cột đã ghép</span>
                                                                        </button>
                                                                    </div>
                                                                )}

                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleSortByColumn(col.id, "asc")}
                                                                    className={`w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 flex items-center gap-2 transition-colors cursor-pointer ${
                                                                        isSortedByThis && activeColSort?.dir === "asc"
                                                                            ? "bg-indigo-50 text-indigo-700 font-bold"
                                                                            : ""
                                                                    }`}
                                                                >
                                                                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                                                        arrow_upward
                                                                    </span>
                                                                    <span>Sắp xếp A → Z</span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleSortByColumn(col.id, "desc")}
                                                                    className={`w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 flex items-center gap-2 transition-colors cursor-pointer ${
                                                                        isSortedByThis && activeColSort?.dir === "desc"
                                                                            ? "bg-indigo-50 text-indigo-700 font-bold"
                                                                            : ""
                                                                    }`}
                                                                >
                                                                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                                                        arrow_downward
                                                                    </span>
                                                                    <span>Sắp xếp Z → A</span>
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Icon nhỏ ở ranh giới giữa các cột để nhấn kéo thay đổi độ rộng */}
                                            <div
                                                role="separator"
                                                aria-orientation="vertical"
                                                aria-label={`Kéo để thay đổi độ rộng cột ${label}`}
                                                title="Nhấn và kéo để thay đổi độ rộng cột"
                                                onPointerDown={(e) => startColumnResize(col.id, col.widthPx, e)}
                                                className="group/resize absolute -right-2 top-0 bottom-0 w-4 flex items-center justify-center cursor-col-resize z-30 touch-none"
                                            >
                                                <span
                                                    className="material-symbols-outlined text-[14px] text-slate-300 group-hover/resize:text-blue-600 transition-colors bg-slate-50/90 rounded-xs"
                                                    aria-hidden="true"
                                                >
                                                    drag_indicator
                                                </span>
                                            </div>
                                        </th>
                                    );
                                })}

                                {/* Cột 4: Tick Thuộc / Chưa thuộc */}
                                <th
                                    scope="col"
                                    className="px-3 py-3 text-xs font-bold text-slate-800 text-center align-middle select-none"
                                >
                                    <label className="inline-flex items-center justify-center gap-1.5 cursor-pointer" title="Chọn / bỏ chọn thuộc tất cả">
                                        <input
                                            type="checkbox"
                                            checked={allCardsKnown}
                                            onChange={toggleAllKnown}
                                            className="w-3.5 h-3.5 accent-emerald-600 rounded cursor-pointer"
                                        />
                                        <span>Thuộc?</span>
                                    </label>
                                </th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100 text-sm">
                            {orderedCards.length === 0 ? (
                                <tr>
                                    <td colSpan={columns.length + 1} className="px-4 py-10 text-center text-slate-400 text-xs">
                                        Không có từ vựng nào khớp bộ lọc hiện tại.
                                    </td>
                                </tr>
                            ) : (
                                orderedCards.map((card) => {
                                    const isKnown = knownIds.has(card.id);
                                    return (
                                        <tr
                                            key={card.id}
                                            className={`transition-colors ${
                                                isKnown ? "bg-emerald-50/35 hover:bg-emerald-50/60" : "hover:bg-slate-50/80"
                                            }`}
                                        >
                                            {columns.map((col) => {
                                                const isColHidden = Boolean(hiddenCols[col.id]);
                                                const cellKey = `${card.id}:${col.id}`;
                                                const isCellRevealed = !isColHidden || revealedCells.has(cellKey);
                                                const hasTermFace = col.faces.includes("term");
                                                const hasMeaningOnly = col.faces.length === 1 && col.faces[0] === "meaning";
                                                const combinedText = getColumnCombinedText(card, col.faces);

                                                return (
                                                    <td
                                                        key={col.id}
                                                        className={`px-3.5 py-3 border-r border-slate-100 align-top break-words [perspective:1000px] ${
                                                            hasMeaningOnly && textAlign === "center" ? "text-center" : "text-left"
                                                        }`}
                                                    >
                                                        {isColHidden ? (
                                                            /* Khi cột đang bật chế độ Ẩn: cho phép click chuột vào từng ô để lật 3D */
                                                            <div
                                                                role="button"
                                                                tabIndex={0}
                                                                aria-label={isCellRevealed ? "Ẩn ô này" : "Hiện ô này"}
                                                                onClick={() => toggleRevealCell(card.id, col.id)}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === "Enter" || e.key === " ") {
                                                                        e.preventDefault();
                                                                        toggleRevealCell(card.id, col.id);
                                                                    }
                                                                }}
                                                                className="w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
                                                            >
                                                                {isCellRevealed ? (
                                                                    <div
                                                                        key="flipped-open"
                                                                        className="animate-cardFlip p-2 rounded-xl bg-blue-50/40 border border-blue-200/70"
                                                                    >
                                                                        {renderColumnContent(card, col.faces, combinedText, hasTermFace, canSpeak, onSpeakCard)}
                                                                    </div>
                                                                ) : (
                                                                    <div
                                                                        key="flipped-closed"
                                                                        className="animate-cardFlip py-2.5 px-3 rounded-xl bg-slate-100/90 hover:bg-blue-50/80 border border-dashed border-slate-300 hover:border-blue-300 flex items-center justify-center text-slate-400 hover:text-blue-600 transition-colors"
                                                                    >
                                                                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                                                                            visibility
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            renderColumnContent(card, col.faces, combinedText, hasTermFace, canSpeak, onSpeakCard)
                                                        )}
                                                    </td>
                                                );
                                            })}

                                            {/* Ô Cột 4: Tick Thuộc / Chưa thuộc */}
                                            <td className="px-3 py-3 text-center align-middle">
                                                <button
                                                    type="button"
                                                    onClick={() => toggleKnown(card.id)}
                                                    aria-pressed={isKnown}
                                                    aria-label={isKnown ? "Đã thuộc" : "Đánh dấu đã thuộc"}
                                                    className={`inline-flex items-center justify-center w-8 h-8 rounded-xl border transition-all cursor-pointer ${
                                                        isKnown
                                                            ? "bg-emerald-500 border-emerald-600 text-white shadow-xs hover:bg-emerald-600"
                                                            : "bg-white border-slate-300 text-slate-300 hover:border-emerald-400 hover:text-emerald-500"
                                                    }`}
                                                >
                                                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                                                        check
                                                    </span>
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

function renderColumnContent(
    card: Card,
    faces: TableFace[],
    combinedText: string,
    hasTermFace: boolean,
    canSpeak: boolean,
    onSpeakCard: (card: Card) => void
): React.ReactNode {
    // Trường hợp cột đơn lẻ là Thuật ngữ: hiện chữ Kanji rõ + loại từ + nút loa/từ điển nhỏ
    if (faces.length === 1 && faces[0] === "term") {
        const { cleanTerm, tag } = splitTermPos(card.term);
        return (
            <div className="flex items-start justify-between gap-1.5">
                <div className="flex flex-wrap items-baseline gap-1.5 min-w-0">
                    <span lang="ja" className="font-japanese font-bold text-base text-slate-900 leading-snug">
                        {cleanTerm}
                    </span>
                    {tag && (
                        <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200/80 px-1.5 py-0.2 rounded-full">
                            {tag}
                        </span>
                    )}
                </div>
                <div className="inline-flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {canSpeak && (
                        <button
                            type="button"
                            onClick={() => onSpeakCard(card)}
                            title={`Phát âm ${card.term}`}
                            aria-label={`Phát âm ${card.term}`}
                            className="p-1 rounded-full text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                volume_up
                            </span>
                        </button>
                    )}
                    <StudyDictButton
                        term={card.term}
                        className="p-1 rounded-full text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                    />
                </div>
            </div>
        );
    }

    // Trường hợp cột đơn lẻ là Cách đọc
    if (faces.length === 1 && faces[0] === "reading") {
        return card.reading ? (
            <span lang="ja" className="font-japanese font-medium text-slate-800 text-sm">
                {card.reading}
            </span>
        ) : (
            <span className="text-slate-300 select-none">—</span>
        );
    }

    // Trường hợp cột đơn lẻ là Định nghĩa
    if (faces.length === 1 && faces[0] === "meaning") {
        return (
            <div className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {card.meaning}
            </div>
        );
    }

    // Trường hợp cột ĐÃ GHÉP (2 mặt nối nhau bởi " - ")
    return (
        <div className="flex items-start justify-between gap-2">
            <div className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line font-medium">
                {combinedText || <span className="text-slate-300">—</span>}
            </div>
            {hasTermFace && canSpeak && (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onSpeakCard(card);
                    }}
                    title={`Phát âm ${card.term}`}
                    aria-label={`Phát âm ${card.term}`}
                    className="p-1 rounded-full text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer shrink-0"
                >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        volume_up
                    </span>
                </button>
            )}
        </div>
    );
}
