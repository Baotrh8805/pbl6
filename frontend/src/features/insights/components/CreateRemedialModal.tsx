import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/context/useAuth";
import { ProBadge } from "@/components/ui/ProBadge";
import { extractErrorMessage } from "@/services/apiClient";
import { previewRemedialPath, createRemedialPath } from "@/services/learningPathService";
import { REMEDIAL_GROUP_OPTIONS, defaultRemedialDays, isValidRemedialDays } from "@/lib/insightUtils";
import {
    activeRemedialPremium,
    previewPlacements,
    movePreviewCard,
    updateChapterTitle,
    updateChapterCards,
    WEEKDAYS,
    calculateDates,
    formatDateVN,
    calculateDailySchedule,
    rebalanceRemedialSchedule,
    type DayScheduleSummary,
} from "../remedialPreview";
import { PreviewRemedialDeckModal } from "./PreviewRemedialDeckModal";
import { ReviewCardsModal } from "@/features/roadmap/components/ReviewCardsModal";
import type { CreateRemedialDto, RemedialPreview, WeaknessGroupBy, WeaknessResponse } from "@/types/api.types";

interface Props {
    isOpen: boolean;
    onClose: () => void;
    weakness: WeaknessResponse | null;
    cardIds?: string[];
    mergePathIds?: string[];
    initialRequest?: CreateRemedialDto;
    returnState?: Record<string, unknown>;
}

export const CreateRemedialModal: React.FC<Props> = (props) => {
    const [saving, setSaving] = useState(false);
    const [stepState, setStepState] = useState<{ open: boolean; step: 1 | 2 }>({ open: props.isOpen, step: 1 });
    const step = stepState.open === props.isOpen ? stepState.step : 1;
    const setStep = (next: 1 | 2) => setStepState({ open: props.isOpen, step: next });

    return (
        <Modal
            isOpen={props.isOpen}
            onClose={saving ? () => {} : props.onClose}
            closeOnBackdrop={false}
            size="4xl"
            icon={step === 1 ? "healing" : "auto_stories"}
            title={step === 1 ? "Tạo lộ trình bổ khuyết" : "Thiết kế lộ trình học (Bước 2/2)"}
            subtitle={
                step === 1
                    ? "Chọn từ, xem trước và sắp xếp lịch học trước khi chốt"
                    : "Xem trước ngày học, buổi học và tùy chỉnh phân bổ từ vựng"
            }
        >
            <RemedialWizard {...props} step={step} setStep={setStep} onSavingChange={setSaving} />
        </Modal>
    );
};

const RemedialWizard: React.FC<
    Props & {
        step: 1 | 2;
        setStep: (step: 1 | 2) => void;
        onSavingChange: (value: boolean) => void;
    }
> = ({
    weakness,
    cardIds,
    mergePathIds,
    onClose,
    onSavingChange,
    initialRequest,
    step,
    setStep,
}) => {
    const navigate = useNavigate();
    const { userProfile } = useAuth();
    const premium = activeRemedialPremium(userProfile);
    const available = cardIds ?? weakness?.cards.map((c) => c.cardId) ?? [];
    const max = Math.min(available.length, 150);

    // State Bước 1
    const [count, setCount] = useState(String(Math.min(initialRequest?.cardIds?.length ?? max, max)));
    const [days, setDays] = useState(String(initialRequest?.days ?? defaultRemedialDays(weakness?.suggestedDays)));
    const [groupBy, setGroupBy] = useState<WeaknessGroupBy>(initialRequest?.groupBy ?? "deck");
    const [title, setTitle] = useState(initialRequest?.title ?? "");

    // State Bước 2 (Số ngày & Số bài học hoàn toàn độc lập)
    const [numDays, setNumDays] = useState<number>(() => Number(days) || 9);
    const [numLessons, setNumLessons] = useState<number>(3);
    const [daysInput, setDaysInput] = useState<string>(() => String(Number(days) || 9));
    const [lessonsInput, setLessonsInput] = useState<string>("3");
    const [startDate, setStartDate] = useState<string>(() => new Date().toISOString().split("T")[0]);
    const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0]); // Mặc định cả tuần
    const [preview, setPreview] = useState<RemedialPreview | null>(null);
    const [currentDto, setCurrentDto] = useState<CreateRemedialDto | null>(null);
    const [editingChapter, setEditingChapter] = useState<RemedialPreview["chapters"][0] | null>(null);
    const [viewingReviewDay, setViewingReviewDay] = useState<DayScheduleSummary | null>(null);

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const inFlight = useRef(false);
    const alive = useRef(true);

    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);

    // Danh sách ngày học tương ứng theo lịch tuần
    const dates = useMemo(() => {
        return calculateDates(startDate, selectedDays, numDays);
    }, [startDate, selectedDays, numDays]);

    const endDate = dates.length > 0 ? dates[dates.length - 1] : null;

    // Tính toán bảng tổng kết từng ngày (Nội dung mới/tiếp + Thẻ ôn tập theo chu kỳ 1, 3, 7, 14 ngày)
    const dailySummaries = useMemo(() => {
        if (!preview) return [];
        return calculateDailySchedule(preview, numDays, dates);
    }, [preview, numDays, dates]);

    const totalCardsCount = useMemo(() => {
        if (!preview) return 0;
        return preview.chapters.reduce((sum, ch) => sum + ch.cards.length, 0);
    }, [preview]);

    const maxLessons = Math.max(1, Math.min(totalCardsCount || 30, 30));

    // Chuyển sang Bước 2: Gọi API previewRemedialPath và khởi tạo cân bằng tải
    const handlePreparePreview = async () => {
        if (inFlight.current) return;
        if (!Number.isInteger(Number(count)) || Number(count) < 1 || Number(count) > max) {
            setError(`Chọn từ 1 đến ${max} từ.`);
            return;
        }
        if (!isValidRemedialDays(Number(days))) {
            setError("Số ngày phải từ 3 đến 30.");
            return;
        }

        const dto: CreateRemedialDto = {
            days: Number(days),
            groupBy: premium ? groupBy : "deck",
            title: title.trim() || undefined,
            cardIds: available.slice(0, Number(count)),
            mergePathIds,
        };

        inFlight.current = true;
        setBusy(true);
        onSavingChange(true);
        setError(null);

        try {
            const result = await previewRemedialPath(dto);
            if (alive.current) {
                const initialDays = Number(days) || 9;
                const initialLessons = Math.min(Math.max(1, result.chapters.length || 3), 30);

                const rebalanced = rebalanceRemedialSchedule(result, initialLessons, initialDays);
                setPreview(rebalanced);
                setNumDays(initialDays);
                setDaysInput(String(initialDays));
                setNumLessons(rebalanced.chapters.length);
                setLessonsInput(String(rebalanced.chapters.length));
                setCurrentDto(dto);
                setStep(2);
            }
        } catch (err) {
            if (alive.current) setError(extractErrorMessage(err));
        } finally {
            inFlight.current = false;
            onSavingChange(false);
            if (alive.current) setBusy(false);
        }
    };

    // Bước 2: Thay đổi số ngày học
    const handleDaysChange = (valStr: string) => {
        setDaysInput(valStr);
        const n = Number(valStr);
        if (Number.isInteger(n) && n >= 3 && n <= 30) {
            setNumDays(n);
            setPreview((prev) => (prev ? rebalanceRemedialSchedule(prev, numLessons, n) : prev));
        }
    };

    const handleDaysBlur = () => {
        const n = Math.max(3, Math.min(30, Number(daysInput) || numDays));
        setDaysInput(String(n));
        setNumDays(n);
        setPreview((prev) => (prev ? rebalanceRemedialSchedule(prev, numLessons, n) : prev));
    };

    // Bước 2: Thay đổi số bài học muốn chia
    const handleLessonsChange = (valStr: string) => {
        setLessonsInput(valStr);
        const n = Number(valStr);
        if (Number.isInteger(n) && n >= 1 && n <= maxLessons) {
            setNumLessons(n);
            setPreview((prev) => (prev ? rebalanceRemedialSchedule(prev, n, numDays) : prev));
        }
    };

    const handleLessonsBlur = () => {
        const n = Math.max(1, Math.min(maxLessons, Number(lessonsInput) || numLessons));
        setLessonsInput(String(n));
        setNumLessons(n);
        setPreview((prev) => (prev ? rebalanceRemedialSchedule(prev, n, numDays) : prev));
    };

    // Bước 2: Hoàn tất & Tạo lộ trình
    const handleComplete = async () => {
        if (!preview || inFlight.current) return;
        const placements = previewPlacements(preview);
        if (!placements.length || placements.some((p) => !p.chapterTitle || p.chapterTitle.length > 100)) {
            setError("Bài học không hợp lệ. Vui lòng kiểm tra lại tiêu đề các bài học.");
            return;
        }

        inFlight.current = true;
        setBusy(true);
        onSavingChange(true);
        setError(null);

        try {
            const finalDto: CreateRemedialDto = {
                ...(currentDto || {
                    days: preview.days,
                    groupBy: "deck",
                }),
                days: preview.days,
                title: title.trim() || undefined,
                cardIds: placements.map((p) => p.cardId),
                placements,
            };

            const path = await createRemedialPath(finalDto, startDate);
            if (alive.current) {
                onSavingChange(false);
                onClose();
                navigate(`/roadmap/${encodeURIComponent(path.id)}`, { replace: true });
            }
        } catch (err) {
            if (alive.current) setError(extractErrorMessage(err));
        } finally {
            inFlight.current = false;
            onSavingChange(false);
            if (alive.current) setBusy(false);
        }
    };

    // Bước 2: Xử lý dịch chuyển thẻ sang bài học khác
    const handleTransferCardToChapter = (cardId: string, targetKey: string) => {
        if (!preview) return;
        const moved = movePreviewCard(preview, cardId, targetKey);
        setPreview(moved);

        if (editingChapter) {
            const updatedCh = moved.chapters.find((c: RemedialPreview["chapters"][0]) => c.key === editingChapter.key);
            setEditingChapter(updatedCh || null);
        }
    };

    // Bước 2: Thêm bài học mới cho một buổi
    const handleAddChapterForDay = (dayNum: number) => {
        if (!preview || preview.chapters.length >= 150) return;
        const newKey = crypto.randomUUID();
        const newChapter = {
            key: newKey,
            title: `Bài ${preview.chapters.length + 1}: Bài mới`,
            position: preview.chapters.length + 1,
            cards: [],
            scheduledDay: dayNum,
        };
        setPreview((prev) => (prev ? { ...prev, chapters: [...prev.chapters, newChapter] } : prev));
        setNumLessons((prev) => prev + 1);
        setLessonsInput(String(numLessons + 1));
    };

    // Bước 2: Lưu sau khi sửa từ vựng
    const handleSaveChapter = (
        chapterKey: string,
        updatedTitle: string,
        updatedCards: RemedialPreview["chapters"][0]["cards"]
    ) => {
        if (!preview) return;
        const next = updateChapterCards(preview, chapterKey, updatedCards, updatedTitle);
        setPreview(next);
    };

    // ==========================================
    // GIAO DIỆN BƯỚC 1: CHỌN SỐ TỪ & CÁCH NHÓM
    // ==========================================
    if (step === 1) {
        return (
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    void handlePreparePreview();
                }}
                className="space-y-4 text-xs"
            >
                {error && (
                    <p role="alert" className="rounded-lg border border-error/20 bg-error/10 p-3 text-error">
                        {error}
                    </p>
                )}
                <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex items-end gap-2">
                            <div className="flex-1">
                                <Input
                                    name="remedial-count"
                                    label="Số từ muốn học"
                                    type="number"
                                    min={1}
                                    max={max}
                                    step={1}
                                    disabled={busy}
                                    value={count}
                                    onChange={(e) => setCount(e.target.value)}
                                />
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                className="shrink-0 whitespace-nowrap"
                                disabled={busy}
                                onClick={() => setCount(String(max))}
                            >
                                Tối đa ({max})
                            </Button>
                        </div>
                        <Input
                            name="remedial-days"
                            label="Số ngày học"
                            type="number"
                            min={3}
                            max={30}
                            step={1}
                            disabled={busy}
                            value={days}
                            onChange={(e) => setDays(e.target.value)}
                        />
                    </div>
                    {available.length > 150 && (
                        <p className="text-xs text-outline">
                            Mỗi lộ trình tối đa 150 từ; những từ chưa chọn vẫn được giữ lại.
                        </p>
                    )}
                    <fieldset className="space-y-2">
                        <legend className="mb-2 font-semibold">Cách nhóm từ khi chia bài học</legend>
                        <p className="text-xs leading-relaxed text-slate-500">
                            Hệ thống phân bổ các từ đã chọn vào số ngày học, rồi tạo bài theo cách nhóm bên dưới. Một nhóm có thể học qua nhiều ngày; một ngày có thể có nhiều bài.
                        </p>
                        {[...REMEDIAL_GROUP_OPTIONS]
                            .sort((a, b) => Number(b.value === "deck") - Number(a.value === "deck"))
                            .map((opt) => {
                                const locked = opt.value !== "deck" && !premium;
                                return (
                                    <label
                                        key={opt.value}
                                        className={`flex gap-3 rounded-xl border p-3 ${
                                            locked ? "bg-slate-50 text-slate-500" : "cursor-pointer"
                                        } ${(premium ? groupBy : "deck") === opt.value ? "border-primary bg-blue-50" : "border-outline-variant"}`}
                                    >
                                        <input
                                            type="radio"
                                            name="remedial-group"
                                            checked={(premium ? groupBy : "deck") === opt.value}
                                            disabled={locked || busy}
                                            onChange={() => setGroupBy(opt.value)}
                                        />
                                        <span>
                                            <span className="font-semibold">{opt.label}</span>{" "}
                                            {opt.value === "deck" ? (
                                                <span className="ml-2 rounded px-2 py-0.5 text-xs bg-emerald-100 text-emerald-800">
                                                    Miễn phí
                                                </span>
                                            ) : (
                                                <ProBadge />
                                            )}
                                            <span className="mt-1 block text-xs">{opt.hint}</span>
                                        </span>
                                    </label>
                                );
                            })}
                        {!premium && (
                            <p className="text-xs text-outline">
                                Ba cách gom theo cấp, từ loại và chữ Hán dành cho tài khoản Pro còn hiệu lực.
                            </p>
                        )}
                        <p className="text-xs leading-relaxed text-slate-500">
                            Số bài học không giới hạn số ngày học. Lộ trình tự động xếp xen kẽ ôn tập ngắt quãng theo chu kỳ 1, 3, 7, 14 ngày.
                        </p>
                    </fieldset>
                    <Input
                        name="remedial-title"
                        label="Tên lộ trình (tùy chọn)"
                        maxLength={100}
                        disabled={busy}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Bổ khuyết + ngày hôm nay"
                    />
                </>
                <div className="sticky -bottom-6 z-10 -mx-6 flex justify-end flex-wrap gap-2 border-t border-outline-variant bg-white px-6 py-4">
                    <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
                        Hủy
                    </Button>
                    <Button type="submit" disabled={!max} isLoading={busy}>
                        Xem trước lộ trình
                    </Button>
                </div>
            </form>
        );
    }

    // ==========================================
    // GIAO DIỆN BƯỚC 2: THIẾT KẾ LỘ TRÌNH HỌC (CHUẨN LỚP HỌC)
    // ==========================================
    return (
        <div className="space-y-4 text-xs" onClick={(e) => e.stopPropagation()}>
            {error && (
                <p role="alert" className="rounded-lg border border-error/20 bg-error/10 p-3 text-error">
                    {error}
                </p>
            )}

            {/* Khung cấu hình lịch học: Tổng ngày, Số bài học, Ngày bắt đầu, Ngày kết thúc, Thứ trong tuần */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    {/* 1. Tổng số ngày học */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Tổng số ngày học
                        </label>
                        <input
                            type="number"
                            min={3}
                            max={30}
                            value={daysInput}
                            disabled={busy}
                            onChange={(e) => handleDaysChange(e.target.value)}
                            onBlur={handleDaysBlur}
                            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white transition-colors"
                        />
                    </div>

                    {/* 2. Số bài học muốn chia */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Số bài học muốn chia
                        </label>
                        <input
                            type="number"
                            min={1}
                            max={maxLessons}
                            value={lessonsInput}
                            disabled={busy}
                            onChange={(e) => handleLessonsChange(e.target.value)}
                            onBlur={handleLessonsBlur}
                            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800 focus:ring-1 focus:ring-purple-500 focus:border-purple-500 outline-none bg-white transition-colors"
                        />
                    </div>

                    {/* 3. Ngày bắt đầu học */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Ngày bắt đầu học</label>
                        <input
                            type="date"
                            value={startDate}
                            disabled={busy}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-medium text-slate-800 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white transition-colors"
                        />
                    </div>

                    {/* 4. Ngày kết thúc dự kiến */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Ngày kết thúc dự kiến</label>
                        <div className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-100/70 text-sm font-semibold text-slate-700 flex items-center">
                            <span>{endDate ? formatDateVN(endDate) : "---"}</span>
                        </div>
                    </div>
                </div>

                {/* Chọn thứ trong tuần */}
                <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                        Lịch học trong tuần (Tự động tính ngày cho các buổi)
                    </label>
                    <div className="flex items-center gap-1.5">
                        {WEEKDAYS.map((w) => {
                            const active = selectedDays.includes(w.id);
                            return (
                                <button
                                    key={w.id}
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                        setSelectedDays((prev) => {
                                            if (active && prev.length === 1) return prev;
                                            return active ? prev.filter((d) => d !== w.id) : [...prev, w.id];
                                        });
                                    }}
                                    className={`w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center transition-all cursor-pointer ${
                                        active
                                            ? "bg-blue-600 text-white shadow-xs"
                                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                                    }`}
                                >
                                    {w.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Banner tóm tắt phân bổ cân bằng tải */}
                <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 text-blue-950 flex items-center justify-between gap-2 flex-wrap text-[11px]">
                    <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-[17px] text-blue-700">balance</span>
                        <span>
                            <strong>Cân bằng tải học tập:</strong> Lộ trình {numDays} ngày chia thành {numLessons} bài học ({totalCardsCount} từ vựng).
                            Tự động xen kẽ ôn tập ngắt quãng theo chu kỳ 1 - 3 - 7 - 14 ngày.
                        </span>
                    </div>
                    <span className="font-bold text-blue-800">
                        TB ~{Math.round(totalCardsCount / Math.max(1, numDays))} từ mới/buổi
                    </span>
                </div>
            </div>

            {/* DANH SÁCH BUỔI HỌC VỚI SELECTOR TRỰC QUAN */}
            <div className="space-y-3 max-h-[440px] overflow-y-auto pr-1">
                <div className="font-bold text-slate-800 flex items-center justify-between">
                    <span>Danh sách buổi học ({numDays} buổi):</span>
                    <span className="text-[11px] text-slate-500 font-normal">
                        Bấm "Xem & Sửa từ" để dịch chuyển thẻ giữa các ngày hoặc chuyển bài học
                    </span>
                </div>

                {dailySummaries.map((summary) => (
                    <div
                        key={summary.dayNum}
                        className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 space-y-3 transition-shadow shadow-xs"
                    >
                        {/* Header Buổi học */}
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 flex-wrap">
                            <div className="flex items-center gap-2">
                                <span className="w-6 h-6 rounded-md bg-blue-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                                    {summary.dayNum}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold text-[11px] shrink-0">
                                    {summary.dateLabel}
                                </span>
                                <span className="text-xs font-bold text-slate-800">
                                    Buổi {summary.dayNum}
                                </span>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 font-bold text-xs">
                                    Tổng: {summary.totalLoad} thẻ
                                </span>
                                <span className="text-[11px] text-slate-500 font-normal">
                                    ({summary.newCardsCount} học mới/tiếp · {summary.reviewCount} ôn tập)
                                </span>
                            </div>
                        </div>

                        {/* KHU VỰC 1: BÀI HỌC (HỌC MỚI / HỌC TIẾP) */}
                        <div className="space-y-2">
                            <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[15px] text-purple-600">school</span>
                                <span>Bài học trong buổi ({summary.newCardsCount} từ):</span>
                            </div>

                            {summary.lessonItems.length > 0 ? (
                                summary.lessonItems.map((item, chIdx) => (
                                    <div
                                        key={item.chapter.key}
                                        className="p-2.5 rounded-xl border border-purple-200/80 bg-purple-50/40 hover:bg-purple-50/80 hover:border-purple-300 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
                                    >
                                        <div className="flex items-center gap-2 flex-1 min-w-0">
                                            <span className="px-1.5 py-0.5 rounded bg-purple-200 text-purple-900 font-extrabold text-[10px] shrink-0">
                                                {item.chapter.groupLabel || `Bài ${chIdx + 1}`}
                                            </span>
                                            <input
                                                type="text"
                                                value={item.chapter.title}
                                                disabled={busy}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setPreview((prev) =>
                                                        prev ? updateChapterTitle(prev, item.chapter.key, val) : prev
                                                    );
                                                }}
                                                placeholder={`Tiêu đề bài học ${chIdx + 1}`}
                                                className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:border-purple-500 outline-none"
                                            />
                                            {item.isContinuation ? (
                                                <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[11px] shrink-0 inline-flex items-center gap-1">
                                                    <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                                                    <span>Học tiếp · {item.cardsOnDay.length} thẻ</span>
                                                </span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-bold text-[11px] shrink-0 inline-flex items-center gap-1">
                                                    <span className="material-symbols-outlined text-[13px]">fiber_new</span>
                                                    <span>Học mới · {item.cardsOnDay.length} thẻ</span>
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0 justify-end">
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => setEditingChapter(item.chapter)}
                                                className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                                                title="Xem và chỉnh sửa danh sách từ vựng"
                                            >
                                                <span className="material-symbols-outlined text-[14px]">edit_note</span>
                                                <span>Xem & Sửa từ</span>
                                            </button>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="p-2.5 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 text-emerald-800 text-xs flex items-center justify-between">
                                    <span className="font-medium flex items-center gap-1.5">
                                        <span className="material-symbols-outlined text-[15px] text-emerald-600">check_circle</span>
                                        <span>Không có từ mới trong buổi này (Tập trung toàn bộ cho việc ôn luyện củng cố)</span>
                                    </span>
                                    <span className="text-[11px] font-bold text-emerald-700">0 thẻ mới</span>
                                </div>
                            )}
                        </div>

                        {/* KHU VỰC 2: ÔN TẬP XEN KẼ THEO CHU KỲ (MỖI NGÀY 1 BÀI ÔN) */}
                        {summary.reviewCount > 0 ? (
                            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2.5">
                                {/* Hàng 1: Tiêu đề Ôn tập & Nút Xem chi tiết */}
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-1.5">
                                        <span className="material-symbols-outlined text-[18px] text-amber-700">history_edu</span>
                                        <span className="font-bold text-xs text-amber-950">
                                            Ôn tập củng cố: {summary.reviewCount} từ
                                        </span>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setViewingReviewDay(summary)}
                                        className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs ml-auto"
                                        title="Mở popup xem danh sách từ vựng ôn tập"
                                    >
                                        <span className="material-symbols-outlined text-[15px]">visibility</span>
                                        <span>Xem chi tiết {summary.reviewCount} từ ôn tập</span>
                                    </button>
                                </div>

                                {/* Hàng 2: Hàng bài để ôn (Tối đa 2 khung / hàng, 3 khung tách thành 2 hàng) */}
                                <div className="space-y-1.5 pt-0.5">
                                    <span className="text-[11px] font-semibold text-amber-900 block">
                                        Bài cần ôn:
                                    </span>
                                    <div className="grid grid-cols-1 min-[500px]:grid-cols-2 gap-2">
                                        {Array.from(new Set(summary.reviewCards.map((r) => r.chapterTitle))).map((chapTitle) => {
                                            const chapCardsCount = summary.reviewCards.filter((r) => r.chapterTitle === chapTitle).length;
                                            return (
                                                <div
                                                    key={chapTitle}
                                                    className="inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-200/90 text-amber-950 font-bold text-xs shadow-2xs min-w-0 w-full"
                                                >
                                                    <span className="truncate">Ôn {chapTitle}</span>
                                                    <span className="shrink-0 bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded text-[11px] font-extrabold border border-amber-300/60">
                                                        {chapCardsCount} từ
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Hàng cuối: Hàng mốc chu kỳ ôn tập riêng biệt (Không để lẫn lên hàng bài để ôn) */}
                                <div className="pt-2 border-t border-amber-200/60 flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[11px] font-semibold text-amber-900 shrink-0">
                                        Chu kỳ ôn tập:
                                    </span>
                                    {Array.from(new Set(summary.reviewCards.map((r) => r.cycleDays)))
                                        .sort((a, b) => a - b)
                                        .map((cycle) => {
                                            const cycleCount = summary.reviewCards.filter((r) => r.cycleDays === cycle).length;
                                            return (
                                                <span
                                                    key={cycle}
                                                    className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-semibold text-[11px] border border-amber-200"
                                                >
                                                    Mốc {cycle} ngày: {cycleCount} từ
                                                </span>
                                            );
                                        })}
                                </div>
                            </div>
                        ) : summary.dayNum === 1 ? (
                            <div className="px-2.5 py-1 text-[11px] text-slate-400 italic">
                                Buổi khởi đầu lộ trình: Chưa có từ cần ôn tập lại.
                            </div>
                        ) : null}

                        {/* Nút thêm bài học riêng cho buổi này nếu muốn */}
                        <div className="flex items-center justify-between pt-0.5 text-[11px]">
                            <button
                                type="button"
                                disabled={busy || !preview || preview.chapters.length >= 150}
                                onClick={() => handleAddChapterForDay(summary.dayNum)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-blue-300 hover:border-blue-500 bg-white hover:bg-blue-50/60 text-blue-700 font-semibold transition-colors cursor-pointer"
                            >
                                <span className="material-symbols-outlined text-[14px]">add</span>
                                <span>+ Thêm bài cho Buổi {summary.dayNum}</span>
                            </button>
                        </div>
                    </div>
                ))}
            </div>

            {/* Footer Bước 2: Nút Quay lại, Hủy và Hoàn tất tạo lộ trình */}
            <div className="sticky -bottom-6 z-10 -mx-6 flex items-center justify-between flex-wrap gap-2 border-t border-outline-variant bg-white px-6 py-4">
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => setStep(1)}
                    className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                >
                    <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                    <span>Quay lại</span>
                </button>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium text-xs cursor-pointer transition-colors"
                    >
                        Hủy bỏ
                    </button>
                    <button
                        type="button"
                        disabled={busy || !preview || !previewPlacements(preview).length}
                        onClick={() => void handleComplete()}
                        className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors disabled:opacity-50"
                    >
                        {busy ? (
                            <>
                                <span className="material-symbols-outlined text-[16px] animate-spin">
                                    progress_activity
                                </span>
                                <span>Đang tạo lộ trình...</span>
                            </>
                        ) : (
                            <>
                                <span className="material-symbols-outlined text-[16px]">check_circle</span>
                                <span>Hoàn tất & Tạo lộ trình ({numLessons} bộ thẻ)</span>
                            </>
                        )}
                    </button>
                </div>
            </div>

            {/* MODAL CON: XEM & CHỈNH SỬA TỪ VỰNG KÈM NÚT DỊCH CHUYỂN */}
            {editingChapter && preview && (
                <PreviewRemedialDeckModal
                    isOpen={Boolean(editingChapter)}
                    onClose={() => setEditingChapter(null)}
                    chapter={editingChapter}
                    allChapters={preview.chapters}
                    dates={dates}
                    totalDays={numDays}
                    onSave={handleSaveChapter}
                    onTransferCardToChapter={handleTransferCardToChapter}
                />
            )}

            {/* MODAL CON: XEM CHI TIẾT TỪ VỰNG ÔN TẬP THEO CHU KỲ */}
            {viewingReviewDay && (
                <ReviewCardsModal
                    isOpen={viewingReviewDay !== null}
                    onClose={() => setViewingReviewDay(null)}
                    dayNum={viewingReviewDay.dayNum}
                    dateLabel={viewingReviewDay.dateLabel}
                    cards={viewingReviewDay.reviewCards.map((rc) => ({
                        cardId: rc.cardId,
                        term: rc.term,
                        reading: rc.reading,
                        meaning: rc.meaning,
                        sourceChapterTitle: rc.chapterTitle,
                        learnedDay: rc.learnedDay,
                        cycleDays: rc.cycleDays,
                    }))}
                />
            )}
        </div>
    );
};
