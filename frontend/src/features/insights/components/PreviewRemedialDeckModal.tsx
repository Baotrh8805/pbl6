import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useState, useEffect, useMemo, useRef } from "react";
import { Modal } from "@/components/ui/Modal";
import type { RemedialPreview } from "@/types/api.types";

interface Props {
    isOpen: boolean;
    onClose: () => void;
    chapter: RemedialPreview["chapters"][0] | null;
    allChapters: RemedialPreview["chapters"];
    dates: string[];
    totalDays: number;
    onSave: (chapterKey: string, updatedTitle: string, updatedCards: RemedialPreview["chapters"][0]["cards"]) => void;
    onTransferCardToChapter: (cardId: string, targetChapterKey: string) => void;
}

interface ExpandableInputProps {
    value: string;
    onChange: (val: string) => void;
    onCommit?: (val: string) => void;
    label: string;
    placeholder?: string;
    isJapanese?: boolean;
    multiline?: boolean;
    expandWidthClass?: string;
    disabled?: boolean;
}

export const ExpandableInput: React.FC<ExpandableInputProps> = ({
    value,
    onChange,
    onCommit,
    label,
    placeholder,
    isJapanese = false,
    multiline = false,
    expandWidthClass = "w-[360px]",
    disabled = false,
}) => {
    const [isFocused, setIsFocused] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const valueRef = useRef(value);
    useEffect(() => {
        valueRef.current = value;
    }, [value]);

    // Đóng ô phóng to khi bấm ra ngoài
    useEffect(() => {
        if (!isFocused) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsFocused(false);
                onCommit?.(valueRef.current);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, [isFocused, onCommit]);

    const handleClose = () => {
        setIsFocused(false);
        onCommit?.(valueRef.current);
    };

    return (
        <div ref={containerRef} className="relative w-full">
            {isFocused && (
                <div
                    className={`absolute ${expandWidthClass} max-w-[calc(100vw-40px)] -top-3 z-30 bg-white rounded-xl shadow-2xl border-2 border-purple-500 p-2.5 space-y-1.5 transition-all`}
                >
                    <div className="flex items-center justify-between text-[10px] text-purple-700 font-bold select-none pb-0.5 border-b border-purple-100">
                        <span className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-[13px]">edit_note</span>
                            <span>{label}</span>
                        </span>
                        <span className="text-slate-400 font-normal text-[9px] bg-slate-100 px-1.5 py-0.5 rounded">
                            Bấm ra ngoài để thu nhỏ
                        </span>
                    </div>

                    {multiline ? (
                        <textarea
                            autoFocus
                            rows={3}
                            value={value}
                            onChange={(e) => onChange(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Escape") handleClose();
                            }}
                            placeholder={placeholder}
                            className="w-full p-2 rounded-lg border border-slate-200 text-xs sm:text-sm text-slate-800 outline-none focus:ring-2 focus:ring-purple-400 font-medium leading-relaxed resize-y max-h-48"
                        />
                    ) : (
                        <input
                            type="text"
                            autoFocus
                            value={value}
                            onChange={(e) => onChange(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === "Escape") handleClose();
                            }}
                            placeholder={placeholder}
                            className={`w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm text-slate-800 outline-none focus:ring-2 focus:ring-purple-400 font-semibold ${
                                isJapanese ? "font-japanese text-sm" : ""
                            }`}
                        />
                    )}
                </div>
            )}

            {/* Ô hiển thị thông thường - khi click vào sẽ phóng to */}
            <input
                type="text"
                value={value}
                onFocus={() => {
                    if (!disabled) setIsFocused(true);
                }}
                onClick={() => {
                    if (!disabled) setIsFocused(true);
                }}
                readOnly
                disabled={disabled}
                placeholder={placeholder}
                title={value ? `${label}: ${value} (Bấm để phóng to và sửa)` : placeholder}
                className={`w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs outline-none truncate cursor-pointer hover:border-purple-400 hover:bg-purple-50/30 transition-all ${
                    isJapanese ? "font-japanese font-semibold" : ""
                } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
            />
        </div>
    );
};

export const PreviewRemedialDeckModal: React.FC<Props> = ({
    isOpen,
    onClose,
    chapter,
    allChapters,
    dates,
    totalDays,
    onSave,
    onTransferCardToChapter,
}) => {
    const [draft, setDraft] = useState<{
        src: RemedialPreview["chapters"][0] | null;
        cards: RemedialPreview["chapters"][0]["cards"];
        title: string;
    }>({
        src: chapter,
        cards: chapter ? [...chapter.cards] : [],
        title: chapter?.title ?? "",
    });
    const cards = useMemo(
        () => (draft.src === chapter ? draft.cards : (chapter ? [...chapter.cards] : [])),
        [draft, chapter]
    );
    const title = draft.src === chapter ? draft.title : (chapter?.title ?? "");
    const setCards = (updater: React.SetStateAction<RemedialPreview["chapters"][0]["cards"]>) => {
        setDraft((prev) => {
            const curCards = prev.src === chapter ? prev.cards : (chapter ? [...chapter.cards] : []);
            const curTitle = prev.src === chapter ? prev.title : (chapter?.title ?? "");
            const nextCards = typeof updater === "function" ? updater(curCards) : updater;
            return { src: chapter, cards: nextCards, title: curTitle };
        });
    };

    // Các ngày mà bài học này được học
    const daysStudied = useMemo(() => {
        const set = new Set(cards.map((c) => c.day));
        return Array.from(set).sort((a, b) => a - b);
    }, [cards]);

    if (!chapter) return null;

    const handleCardFieldChange = (
        idx: number,
        field: "term" | "reading" | "meaning",
        val: string
    ) => {
        setCards((prev) => {
            const next = [...prev];
            const current = next[idx];
            if (!current) return prev;
            next[idx] = {
                ...current,
                source: {
                    ...current.source,
                    [field]: val,
                },
            };
            return next;
        });
    };

    // Đổi ngày học của từ vựng (chuyển giữa các ngày học)
    const handleCardDayChange = (idx: number, newDay: number) => {
        setCards((prev) => {
            const next = [...prev];
            if (!next[idx]) return prev;
            next[idx] = {
                ...next[idx],
                day: newDay,
            };
            return next;
        });
    };

    // Chuyển thẻ sang bài học khác (chuyển giữa các bài)
    const handleCardChapterChange = (cardId: string, targetChapterKey: string) => {
        if (!targetChapterKey || targetChapterKey === chapter.key) return;
        onTransferCardToChapter(cardId, targetChapterKey);
        setCards((prev) => prev.filter((c) => c.source.cardId !== cardId));
    };

    const handleDeleteCard = (idx: number) => {
        setCards((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleSave = () => {
        onSave(chapter.key, title.trim() || chapter.title, cards);
        onClose();
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="Xem & Chỉnh sửa danh sách từ vựng"
            icon="auto_stories"
            size="4xl"
        >
            <div className="space-y-4 text-xs">
                {/* Header thông tin bài học */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-950">
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-purple-950">{title}</span>
                            <span className="px-2 py-0.5 rounded bg-purple-200 text-purple-900 font-extrabold text-[11px]">
                                {cards.length} từ vựng
                            </span>
                            {daysStudied.length > 0 && (
                                <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold text-[11px]">
                                    Học qua các Buổi: {daysStudied.map((d) => `Buổi ${d}`).join(", ")}
                                </span>
                            )}
                        </div>
                        <span className="text-[11px] text-purple-700 mt-1 block leading-relaxed">
                            Bấm vào ô bất kỳ để <strong>phóng to dễ đọc & chỉnh sửa</strong>. Bạn có thể đổi <strong>Ngày học</strong> của từng từ hoặc <strong>chuyển sang bài học khác</strong>.
                        </span>
                    </div>
                </div>

                {/* Bảng danh sách từ vựng */}
                <div className="max-h-[440px] overflow-y-auto overflow-x-auto pr-1 space-y-2 border border-slate-200 rounded-xl p-2.5 bg-slate-50/50">
                    <div className="grid grid-cols-12 gap-2 px-2 py-1 font-bold text-slate-500 text-[11px] min-w-[720px]">
                        <span className="col-span-1 text-center">STT</span>
                        <span className="col-span-2">Từ vựng (Kanji)</span>
                        <span className="col-span-2">Cách đọc</span>
                        <span className="col-span-2">Nghĩa tiếng Việt</span>
                        <span className="col-span-2 text-center">Ngày học</span>
                        <span className="col-span-2 text-center">Chuyển bài</span>
                        <span className="col-span-1 text-center">Xóa</span>
                    </div>

                    {cards.map((c, idx) => (
                        <div
                            key={c.source.cardId}
                            className="grid grid-cols-12 gap-2 items-center bg-white p-2.5 rounded-lg border border-slate-200/80 shadow-2xs hover:border-slate-300 transition-colors min-w-[720px]"
                        >
                            <span className="col-span-1 text-center font-bold text-slate-400 text-xs">
                                {idx + 1}
                            </span>

                            {/* Ô Từ vựng - Phóng to khi bấm */}
                            <div className="col-span-2">
                                <ExpandableInput
                                    value={c.source.term}
                                    onChange={(val) => handleCardFieldChange(idx, "term", val)}
                                    label="Từ vựng (Kanji)"
                                    placeholder="Từ vựng"
                                    isJapanese
                                    expandWidthClass="w-[280px] -left-2"
                                />
                            </div>

                            {/* Ô Cách đọc - Phóng to khi bấm */}
                            <div className="col-span-2">
                                <ExpandableInput
                                    value={c.source.reading || ""}
                                    onChange={(val) => handleCardFieldChange(idx, "reading", val)}
                                    label="Cách đọc (Furigana)"
                                    placeholder="Hiragana"
                                    isJapanese
                                    expandWidthClass="w-[260px] -left-4"
                                />
                            </div>

                            {/* Ô Nghĩa tiếng Việt - Phóng to đa dòng khi bấm */}
                            <div className="col-span-2">
                                <ExpandableInput
                                    value={c.source.meaning}
                                    onChange={(val) => handleCardFieldChange(idx, "meaning", val)}
                                    label="Nghĩa tiếng Việt"
                                    placeholder="Nghĩa tiếng Việt"
                                    multiline
                                    expandWidthClass="w-[380px] -left-16 sm:-left-24"
                                />
                            </div>

                            {/* Dropdown Đổi ngày học (Buổi 1, Buổi 2...) */}
                            <div className="col-span-2">
                                <SelectDropdown
                                    aria-label={`Chọn ngày học cho ${c.source.term}`}
                                    value={c.day}
                                    onValueChange={(nextValue) => handleCardDayChange(idx, Number(nextValue))}
                                    className="w-full h-8 px-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[11px] font-semibold text-blue-900 transition-colors cursor-pointer outline-none focus:ring-1 focus:ring-blue-400"
                                >
                                    {Array.from({ length: totalDays }, (_, d) => {
                                        const dayNum = d + 1;
                                        const dayDate = dates[d]
                                            ? dates[d].split("-").slice(1).reverse().join("/")
                                            : `Ngày ${dayNum}`;
                                        return (
                                            <option key={dayNum} value={dayNum}>
                                                Buổi {dayNum} ({dayDate})
                                            </option>
                                        );
                                    })}
                                </SelectDropdown>
                            </div>

                            {/* Dropdown Chuyển sang bài học khác */}
                            <div className="col-span-2">
                                <SelectDropdown
                                    aria-label={`Chuyển ${c.source.term} sang bài khác`}
                                    value={chapter.key}
                                    onValueChange={(nextValue) => handleCardChapterChange(c.source.cardId, nextValue)}
                                    className="w-full h-8 px-2 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-[11px] font-semibold text-purple-900 transition-colors cursor-pointer outline-none focus:ring-1 focus:ring-purple-400 truncate"
                                >
                                    {allChapters.map((ch) => (
                                        <option key={ch.key} value={ch.key}>
                                            {ch.title}
                                        </option>
                                    ))}
                                </SelectDropdown>
                            </div>

                            <div className="col-span-1 text-center">
                                <button
                                    type="button"
                                    onClick={() => handleDeleteCard(idx)}
                                    className="w-7 h-7 rounded-lg hover:bg-rose-100 text-slate-400 hover:text-rose-600 transition-colors inline-flex items-center justify-center cursor-pointer font-bold"
                                    title="Xóa từ này khỏi bài học"
                                >
                                    ✕
                                </button>
                            </div>
                        </div>
                    ))}

                    {cards.length === 0 && (
                        <div className="py-12 text-center text-slate-400 italic">
                            Bài học này hiện không có từ vựng nào. Bạn có thể chuyển từ từ bài khác sang đây.
                        </div>
                    )}
                </div>

                {/* Footer Modal */}
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium text-xs cursor-pointer transition-colors"
                    >
                        Hủy bỏ
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                    >
                        <span className="material-symbols-outlined text-[16px]">check</span>
                        <span>Lưu thay đổi ({cards.length} từ)</span>
                    </button>
                </div>
            </div>
        </Modal>
    );
};
