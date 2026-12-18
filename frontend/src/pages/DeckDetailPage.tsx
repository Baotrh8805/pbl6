import React, { useState, useEffect, useRef } from "react";
import { Link, useParams, useNavigate, useSearchParams } from "react-router-dom";
import { fetchDeck, fetchDecks, deleteDeck, addCard, updateCard, deleteCard, resetDeckProgress, unenrollDeck } from "@/services/deckService";
import { CARD_SORTS, sortCards, type CardSort } from "@/features/decks/deckListUtils";
import { withinDays } from "@/lib/timeLabel";
import { fetchReviews } from "@/services/studyService";
import type { Card, CardDto, Deck, FolderNode } from "@/types/api.types";
import { useAsync } from "@/lib/useAsync";
import { isDue } from "@/lib/srs";
import { Ruby } from "@/lib/ja";
import { canSpeak, speak } from "@/lib/speech";
import { CardModal } from "@/features/decks/components/DeckModals";
import { ShareDeckModal } from "@/features/decks/components/ShareDeckModal";
import { MergeDecksModal } from "@/features/decks/components/MergeDecksModal";
import { MoveDeckModal } from "@/features/decks/components/MoveDeckModal";
import { downloadDeckExport } from "@/services/deckShareService";
import { extractErrorMessage } from "@/services/apiClient";
import { SaveToFolderModal } from "@/features/decks/components/SaveToFolderModal";
import { canEditDeck, deckSourceLabel } from "@/lib/deckUtils";
import { useDialog } from "@/components/ui/dialogContext";
import { CardContent } from "@/features/decks/components/CardContent";
import { DeckRatings } from "@/features/decks/components/DeckRatings";
import { DeckRecallChip } from "@/features/decks/components/DeckRecallChip";
import { ReportDeckModal } from "@/features/library/components/ReportDeckModal";
import { useReportedByMe } from "@/features/library/useReportedByMe";
import { Modal } from "@/components/ui/Modal";
import { PronunciationPanel } from "@/features/practice/components/PronunciationPanel";
import { KanjiWritePanel } from "@/features/practice/components/KanjiWritePanel";
import { extractKanji, hasCjkIdeograph } from "@/lib/textUtils";
import { HanVietBadge } from "@/features/hanviet/components/HanVietBadge";
import { useDeckLearningPath } from "@/features/roadmap/useDeckLearningPath";
import { DeckPathNotice } from "@/features/roadmap/components/DeckPathNotice";
import { fetchFolders } from "@/services/folderService";
import { deleteCardMessage } from "@/features/roadmap/roadmapUtils";
import { FilterDropdown, type FilterOption } from "@/components/ui/FilterDropdown";

const cardSortOptions = CARD_SORTS.map((option) => ({ ...option, icon: "sort" }));
const cardPeriodOptions = [
    { value: "0", label: "Mọi thời gian", icon: "calendar_today" },
    { value: "1", label: "Thêm hôm nay", icon: "event" },
    { value: "7", label: "Thêm 7 ngày qua", icon: "event" },
    { value: "30", label: "Thêm 30 ngày qua", icon: "event" },
] as const satisfies readonly FilterOption[];
type CardPeriod = (typeof cardPeriodOptions)[number]["value"];

/** Hiển thị text tối đa 2 dòng; nếu bị tràn thì hiện nút "Xem hết" / "Rút gọn". */
const ExpandableText: React.FC<{
    text: string;
    as?: "h1" | "p";
    className?: string;
}> = ({ text, as: Tag = "p", className = "" }) => {
    const [expanded, setExpanded] = useState(false);
    const [isOverflowing, setIsOverflowing] = useState(false);
    const textRef = useRef<HTMLHeadingElement & HTMLParagraphElement>(null);

    useEffect(() => {
        const el = textRef.current;
        if (!el || expanded) return;
        const checkOverflow = () => {
            setIsOverflowing(el.scrollHeight > el.clientHeight + 2);
        };
        checkOverflow();
        window.addEventListener("resize", checkOverflow);
        return () => window.removeEventListener("resize", checkOverflow);
    }, [text, expanded]);

    return (
        <div>
            <Tag ref={textRef} className={`${className} ${expanded ? "" : "line-clamp-2"}`}>
                {text}
            </Tag>
            {(isOverflowing || expanded) && (
                <button
                    type="button"
                    onClick={() => setExpanded((prev) => !prev)}
                    className="mt-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                >
                    {expanded ? "Rút gọn" : "... xem hết"}
                </button>
            )}
        </div>
    );
};

const LEVEL_BADGES: Record<string, string> = {
  N5: "bg-blue-100 text-blue-900 border-blue-300",
  N4: "bg-emerald-100 text-emerald-900 border-emerald-300",
  N3: "bg-amber-100 text-amber-900 border-amber-300",
  N2: "bg-rose-100 text-rose-900 border-rose-300",
  N1: "bg-purple-100 text-purple-900 border-purple-300",
};

export const DeckDetailPage: React.FC = () => {
    const { deckId = "" } = useParams();
    const navigate = useNavigate();
    const dialog = useDialog();

    const [refreshIndex, setRefreshIndex] = useState(0);
    const { data, error, loading } = useAsync(
        async () => {
            const [deck, reviews, folders] = await Promise.all([
                fetchDeck(deckId),
                fetchReviews(),
                fetchFolders().catch(() => [] as FolderNode[]),
            ]);
            return { deck, reviews, folders };
        },
        [deckId],
        refreshIndex // sửa / xoá thẻ xong tải lại ngầm, không nháy "Đang tải"
    );

    // Modal states
    const [isCardModalOpen, setIsCardModalOpen] = useState(false);
    const [editingCard, setEditingCard] = useState<Card | null>(null);
    // ?share=1 (từ menu thẻ / sau khi tạo bộ với ô "mở hộp Chia sẻ"): mở hộp Chia sẻ ngay khi vào trang
    const [searchParams, setSearchParams] = useSearchParams();
    const [isShareOpen, setIsShareOpen] = useState(searchParams.get("share") === "1");
    const [cardSort, setCardSort] = useState<CardSort>("position");
    const [cardPeriod, setCardPeriod] = useState<CardPeriod>("0");
    const [isSaveCopyOpen, setIsSaveCopyOpen] = useState(false);
    const [moveDeckId, setMoveDeckId] = useState<string | null>(null);
    const [moveResult, setMoveResult] = useState<{ deckId: string; folderId: string | null; path: string } | null>(null);
    const [isMergeOpen, setIsMergeOpen] = useState(false);
    const [allDecksForMerge, setAllDecksForMerge] = useState<Deck[] | null>(null);
    const [isReportOpen, setIsReportOpen] = useState(false);
    const [reported, markReported] = useReportedByMe(
        deckId,
        !!data && data.deck.access !== "owner" && data.deck.visibility === "public"
    );
    // Thẻ đang mở hộp luyện phát âm (E3/E4); null = đóng.
    const [practiceCard, setPracticeCard] = useState<Card | null>(null);
    // Thẻ đang mở hộp luyện viết kanji (E2) + chữ đang chọn trong thẻ; null = đóng.
    const [writeCard, setWriteCard] = useState<Card | null>(null);
    const [writeKanji, setWriteKanji] = useState("");
    const writeKanjiList = writeCard ? extractKanji(writeCard.term) : [];
    // LP-15: thêm / sửa / xoá thẻ ngay tại trang này -> cùng lời nhắc lịch lộ trình như trang sửa bộ thẻ.
    const pathLink = useDeckLearningPath(data?.deck);

    // Menu thao tác phụ (...)
    const [moreOpen, setMoreOpen] = useState(false);
    const moreMenuRef = useRef<HTMLDivElement>(null);
    const moreButtonRef = useRef<HTMLButtonElement>(null);
    const [exportBusy, setExportBusy] = useState<string | null>(null);

    useEffect(() => {
        if (!moreOpen) return;
        const onDown = (e: MouseEvent) => {
            if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
                setMoreOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setMoreOpen(false);
        };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [moreOpen]);

    if (loading) {
        return (
            <div className="flex flex-col gap-6 pb-12" aria-busy="true" aria-label="Đang tải thông tin bộ thẻ">
                {/* Breadcrumb Skeleton */}
                <div className="h-4 w-48 rounded bg-slate-200 animate-pulse" />

                {/* Hero Header Skeleton */}
                <div className="rounded-2xl border border-slate-200/90 p-6 md:p-8 bg-white shadow-xs space-y-6 animate-pulse">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                        <div className="space-y-3 flex-1">
                            <div className="flex items-center gap-2">
                                <div className="h-6 w-14 rounded-lg bg-slate-200" />
                                <div className="h-4 w-28 rounded bg-slate-100" />
                            </div>
                            <div className="h-8 w-2/3 rounded-lg bg-slate-200" />
                            <div className="h-4 w-3/4 rounded bg-slate-100" />
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                                <div className="h-7 w-24 rounded-lg bg-slate-100" />
                                <div className="h-7 w-28 rounded-lg bg-slate-100" />
                                <div className="h-7 w-28 rounded-lg bg-slate-100" />
                            </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <div className="h-10 w-32 rounded-xl bg-slate-200" />
                            <div className="h-10 w-24 rounded-xl bg-slate-100" />
                        </div>
                    </div>
                </div>

                {/* Toolbar Skeleton */}
                <div className="h-12 w-full rounded-2xl bg-white border border-slate-200 animate-pulse" />

                {/* Flashcard Rows Skeleton */}
                <div className="space-y-3">
                    {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="p-4 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-4 animate-pulse">
                            <div className="space-y-2 flex-1">
                                <div className="h-5 w-28 rounded bg-slate-200" />
                                <div className="h-4 w-48 rounded bg-slate-100" />
                            </div>
                            <div className="h-8 w-16 rounded-lg bg-slate-100" />
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    if (error || !data) {
        return (
            <div className="py-8 flex flex-col items-start gap-3">
                <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm w-full">
                    {error || "Không tìm thấy bộ thẻ."}
                </div>
                <Link to="/decks" className="text-blue-600 hover:underline font-semibold text-sm inline-flex items-center gap-1">
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_back</span>
                    Quay về Bộ thẻ của tôi
                </Link>
            </div>
        );
    }

    const { deck, reviews } = data;
    const isOwner = deck.access === "owner";
    const isViewer = deck.access === "viewer";
    const isReference = deck.deckType === "reference";
    const canEdit = canEditDeck(deck);
    const now = new Date();
    const dueCount = deck.cards.filter((c) => !!reviews[c.id] && isDue(reviews[c.id], now)).length;
    const newCount = deck.cards.filter((c) => !reviews[c.id]).length;
    const learnedCount = deck.cards.filter((c) => !!reviews[c.id]).length;
    const mastered = deck.cards.filter((c) => (reviews[c.id]?.intervalDays ?? 0) >= 21).length;
    const masteryPct = deck.cards.length ? Math.round((mastered / deck.cards.length) * 100) : 0;
    const visibleCards = sortCards(
        cardPeriod !== "0" ? deck.cards.filter((c) => withinDays(c.createdAt, Number(cardPeriod), now)) : deck.cards,
        cardSort
    );
    const levelClass = LEVEL_BADGES[deck.level] ?? "bg-slate-100 text-slate-800 border-slate-200";

    const handleResetProgress = async () => {
        const ok = await dialog.confirm({
            title: "Học lại từ đầu?",
            message: isReference
                ? `Lịch ôn của bạn với ${learnedCount} thẻ trong bộ tham chiếu "${deck.title}" sẽ được đặt lại. Lưu ý: Bộ thẻ này dùng chung tiến độ SRS với bộ gốc nên tiến độ các thẻ tương ứng ở bộ gốc cũng sẽ được đặt lại.`
                : `Lịch ôn của bạn với ${learnedCount} thẻ trong bộ "${deck.title}" sẽ được đặt lại: mọi thẻ thành thẻ mới, nhật ký ôn vẫn giữ cho thống kê.`,
            confirmLabel: "Đặt lại và học",
            tone: "warning",
            action: () => resetDeckProgress(deck.id),
        });
        if (ok) navigate(`/decks/${encodeURIComponent(deck.id)}/study`);
    };

    const handleDeleteDeck = async () => {
        const message = isReference ? (
          <div className="flex flex-col gap-2 text-sm text-slate-600">
            <p>
              Bộ thẻ tham chiếu <strong>"{deck.title}"</strong> sẽ bị xoá khỏi danh sách của bạn.
            </p>
            <p className="text-xs text-slate-500">
              Toàn bộ thẻ từ vựng và tiến độ ôn tập SRS trong các bộ thẻ gốc vẫn được giữ nguyên vẹn.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 text-sm text-slate-600">
            <p>Bộ thẻ <strong>"{deck.title}"</strong> và toàn bộ thẻ từ vựng bên trong sẽ bị xoá vĩnh viễn.</p>
            {pathLink ? (
              <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex flex-col gap-1">
                <div className="font-bold flex items-center gap-1.5 text-amber-800">
                  <span className="material-symbols-outlined text-[16px]">info</span>
                  Lưu ý về lộ trình học:
                </div>
                <p>
                  Bộ thẻ này thuộc lộ trình <strong>«{pathLink.pathTitle}»</strong>. Khi xoá bộ thẻ, hệ thống chỉ xoá các từ vựng thuộc bộ thẻ này khỏi lộ trình; toàn bộ từ vựng thuộc các bộ thẻ khác và lộ trình học vẫn được giữ nguyên vẹn.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic">
                * Lưu ý: Nếu bộ thẻ này thuộc bất kỳ lộ trình học nào, chỉ các từ vựng của bộ thẻ này bị xoá khỏi lộ trình, các từ vựng thuộc các bộ thẻ khác và lộ trình vẫn được bảo lưu nguyên vẹn.
              </p>
            )}
          </div>
        );
        const ok = await dialog.confirm({
            title: "Xoá bộ thẻ?",
            message,
            confirmLabel: "Xoá bộ thẻ",
            tone: "danger",
            action: () => deleteDeck(deck.id),
        });
        if (ok) navigate("/decks");
    };

    const handleUnenrollDeck = async () => {
        const ok = await dialog.confirm({
            title: "Bỏ theo dõi bộ thẻ?",
            message: `Bộ thẻ "${deck.title}" sẽ được gỡ khỏi danh sách "Bộ thẻ của tôi". Tiến độ ôn tập của bạn vẫn được lưu trữ nếu bạn quay lại học sau.`,
            confirmLabel: "Bỏ theo dõi",
            tone: "warning",
            action: () => unenrollDeck(deck.id),
        });
        if (ok) navigate("/decks");
    };

    const handleExport = async (format: "csv" | "anki") => {
        setExportBusy(format);
        try {
            await downloadDeckExport(deck.id, format);
            setMoreOpen(false);
        } catch (e) {
            await dialog.alert({
                title: "Lỗi xuất tệp",
                message: extractErrorMessage(e),
                tone: "danger",
            });
        } finally {
            setExportBusy(null);
        }
    };

    const handleSaveCard = async (dto: CardDto) => {
        if (editingCard) {
            await updateCard(deck.id, editingCard.id, dto);
        } else {
            await addCard(deck.id, dto);
        }
        setRefreshIndex((n) => n + 1);
    };

    const handleDeleteCard = async (card: Card) => {
        const ok = await dialog.confirm(
            isReference
                ? {
                      title: "Gỡ thẻ khỏi bộ tham chiếu?",
                      message: `Thẻ "${card.term}" chỉ bị gỡ khỏi bộ tham chiếu "${deck.title}". Thẻ gốc và tiến độ ôn tập SRS của bạn vẫn được giữ nguyên vẹn.`,
                      confirmLabel: "Gỡ khỏi bộ ghép",
                      tone: "warning",
                      action: () => deleteCard(deck.id, card.id),
                  }
                : {
                      title: "Xoá thẻ?",
                      message: deleteCardMessage(card.term, pathLink),
                      confirmLabel: "Xoá thẻ",
                      tone: "danger",
                      action: () => deleteCard(deck.id, card.id),
                  }
        );
        if (ok) setRefreshIndex((n) => n + 1);
    };

    const handleSavedCopy = async (folderId: string | null) => {
        await dialog.alert({
            title: "Đã lưu bản sao",
            message: `Bản sao của "${deck.title}" đã có trong tài khoản của bạn. Bạn có thể sửa thoải mái mà không ảnh hưởng bản gốc.`,
            okLabel: folderId ? "Mở thư mục" : "Xem bộ thẻ của tôi",
            tone: "success",
        });
        navigate(folderId ? `/decks?folderId=${encodeURIComponent(folderId)}` : "/decks");
    };

    return (
        <section className="flex flex-col gap-6 pb-12">
            {/* Breadcrumb Navigation */}
            <nav aria-label="Đường dẫn">
                <Link to="/decks" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600 transition-colors">
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_back</span>
                    <span>Bộ thẻ của tôi</span>
                </Link>
            </nav>

            {moveResult?.deckId === deck.id && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                    <p role="status" className="min-w-0 break-words">
                        {moveResult.folderId
                            ? <>Đã chuyển bộ thẻ vào <strong>{moveResult.path}</strong>.</>
                            : "Đã đưa bộ thẻ ra khỏi thư mục."}
                    </p>
                    <Link
                        to={moveResult.folderId ? `/folders?folderId=${encodeURIComponent(moveResult.folderId)}` : "/decks"}
                        className="font-semibold underline"
                    >
                        {moveResult.folderId ? "Mở thư mục" : "Xem bộ thẻ của tôi"}
                    </Link>
                </div>
            )}

            {/* Deck Hero Card */}
            <header className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 p-6 rounded-2xl bg-white border border-slate-200/90 shadow-xs">
                <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${levelClass}`}>
                            {deck.level}
                        </span>
                        {isReference && (
                            <span
                                title="Bộ thẻ tham chiếu: dùng chung thẻ và đồng bộ tiến độ SRS với bộ gốc"
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-xs font-semibold shadow-2xs"
                            >
                                <span className="material-symbols-outlined text-[13px]">link</span>
                                <span>Tham chiếu · Đồng bộ SRS gốc</span>
                            </span>
                        )}
                        {isOwner ? (
                            deck.visibility === "public" ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 text-xs font-semibold shadow-2xs">
                                    <span className="material-symbols-outlined text-[13px]">public</span>
                                    <span>Công khai</span>
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200/80 text-xs font-semibold shadow-2xs">
                                    <span className="material-symbols-outlined text-[13px]">lock</span>
                                    <span>Riêng tư</span>
                                </span>
                            )
                        ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200/80 text-xs font-semibold shadow-2xs">
                                <span className="material-symbols-outlined text-[13px]">group</span>
                                <span>{deckSourceLabel(deck) === "Cá nhân" ? "Cộng đồng" : deckSourceLabel(deck)}</span>
                            </span>
                        )}
                    </div>

                    <ExpandableText
                        as="h1"
                        text={deck.title}
                        className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight break-words"
                    />

                    {deck.description && (
                        <ExpandableText
                            as="p"
                            text={deck.description}
                            className="text-sm text-slate-600 max-w-2xl leading-relaxed break-words"
                        />
                    )}

                    <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs font-semibold text-slate-700">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                            📚 {deck.cards.length} thẻ
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                            dueCount > 0
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : newCount > 0
                                ? "bg-blue-50 text-blue-700 border-blue-200"
                                : "bg-slate-100 text-slate-700 border-transparent"
                        }`}>
                            {dueCount > 0 ? `⏰ ${dueCount} thẻ đến hạn` : newCount > 0 ? `✨ ${newCount} thẻ mới` : "✅ Đã ôn xong"}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                            🎯 Thành thạo {masteryPct}%
                        </span>
                        {learnedCount > 0 && <DeckRecallChip deckId={deck.id} />}
                    </div>
                </div>

                {/* Hero Actions Toolbar: Giữ gọn các nút học chính, còn lại đưa vào menu ... */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
                    {deck.cards.length > 0 && (
                        <>
                            {dueCount > 0 ? (
                                <>
                                    <Link
                                        to={`/decks/${deck.id}/study`}
                                        title="Ôn các thẻ đến hạn hôm nay"
                                        className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-sm shadow-xs transition-all flex items-center gap-1.5"
                                    >
                                        <span>Ôn ngay ({dueCount})</span>
                                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">play_arrow</span>
                                    </Link>
                                    <Link
                                        to={`/decks/${deck.id}/study?cram=1`}
                                        title="Ôn lại toàn bộ thẻ ngay, không đổi lịch ôn dài hạn"
                                        className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
                                    >
                                        Học nhanh
                                    </Link>
                                </>
                            ) : newCount > 0 ? (
                                <>
                                    <Link
                                        to={`/decks/${deck.id}/study`}
                                        title="Bắt đầu học các thẻ mới trong bộ"
                                        className="px-5 py-2.5 rounded-xl bg-secondary hover:bg-[#047857] text-white font-bold text-sm shadow-xs transition-all flex items-center gap-1.5"
                                    >
                                        <span>Học mới ({newCount})</span>
                                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">play_arrow</span>
                                    </Link>
                                    <Link
                                        to={`/decks/${deck.id}/study?cram=1`}
                                        title="Ôn lại toàn bộ thẻ ngay, không đổi lịch ôn dài hạn"
                                        className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
                                    >
                                        Học nhanh
                                    </Link>
                                </>
                            ) : (
                                <>
                                    <Link
                                        to={`/decks/${deck.id}/study`}
                                        title="Ôn bằng Lướt thẻ hoặc Dạng bảng"
                                        className="px-5 py-2.5 rounded-xl bg-secondary hover:bg-[#047857] text-white font-bold text-sm shadow-xs transition-all flex items-center gap-1.5"
                                    >
                                        <span>Ôn lại cả bộ</span>
                                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">play_arrow</span>
                                    </Link>
                                    {learnedCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => void handleResetProgress()}
                                            title="Xoá lịch ôn để học lại từ đầu như thẻ mới"
                                            className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
                                        >
                                            Học lại từ đầu
                                        </button>
                                    )}
                                </>
                            )}

                            <Link
                                to={`/decks/${deck.id}/quiz`}
                                className="px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs transition-colors"
                            >
                                Kiểm tra Quiz
                            </Link>
                        </>
                    )}

                    {/* Menu dấu ba chấm (...) gom tất cả các thao tác còn lại */}
                    <div ref={moreMenuRef} className="relative">
                        <button
                            ref={moreButtonRef}
                            type="button"
                            onClick={() => setMoreOpen((v) => !v)}
                            className="p-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold shadow-2xs transition-colors flex items-center justify-center cursor-pointer"
                            title="Thao tác khác"
                            aria-label="Thao tác khác"
                            aria-expanded={moreOpen}
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">more_horiz</span>
                        </button>

                        {moreOpen && (
                            <div
                                role="menu"
                                className="absolute right-0 top-full mt-2 w-60 rounded-xl border border-slate-200 bg-white shadow-xl p-1.5 z-40 animate-in fade-in zoom-in-95 duration-100"
                            >
                                {canEdit && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            setMoreOpen(false);
                                            navigate(`/decks/${encodeURIComponent(deck.id)}/edit`);
                                        }}
                                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                                    >
                                        <span aria-hidden="true" className="material-symbols-outlined text-[17px] text-slate-500">edit</span>
                                        <span>Chỉnh sửa bộ thẻ</span>
                                    </button>
                                )}

                                {isOwner && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            moreButtonRef.current?.focus();
                                            setMoreOpen(false);
                                            setMoveDeckId(deck.id);
                                        }}
                                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                                    >
                                        <span aria-hidden="true" className="material-symbols-outlined text-[17px] text-slate-500">drive_file_move</span>
                                        <span>Chuyển sang thư mục…</span>
                                    </button>
                                )}

                                {isOwner && !isReference && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            setMoreOpen(false);
                                            setIsShareOpen(true);
                                        }}
                                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                                    >
                                        <span aria-hidden="true" className="material-symbols-outlined text-[17px] text-emerald-600">share</span>
                                        <span>{deck.visibility === "public" ? "Chia sẻ · Công khai" : "Chia sẻ bộ thẻ"}</span>
                                    </button>
                                )}

                                {isViewer && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            setMoreOpen(false);
                                            setIsSaveCopyOpen(true);
                                        }}
                                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                                    >
                                        <span aria-hidden="true" className="material-symbols-outlined text-[17px] text-blue-600">bookmark_add</span>
                                        <span>Lưu bản sao riêng</span>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        setMoreOpen(false);
                                        setIsMergeOpen(true);
                                        if (!allDecksForMerge) {
                                            fetchDecks().then(setAllDecksForMerge).catch(() => setAllDecksForMerge([deck]));
                                        }
                                    }}
                                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                                >
                                    <span aria-hidden="true" className="material-symbols-outlined text-[17px] text-indigo-600">merge</span>
                                    <span>Ghép với bộ thẻ khác...</span>
                                </button>

                                <div className="my-1 border-t border-slate-100" />
                                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Xuất dữ liệu
                                </div>

                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={exportBusy !== null}
                                    onClick={() => void handleExport("csv")}
                                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2.5 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                                >
                                    <span aria-hidden="true" className="material-symbols-outlined text-[17px] text-emerald-600">table</span>
                                    <span>{exportBusy === "csv" ? "Đang xuất CSV..." : "Xuất CSV (Excel)"}</span>
                                </button>

                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={exportBusy !== null}
                                    onClick={() => void handleExport("anki")}
                                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2.5 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                                >
                                    <span aria-hidden="true" className="material-symbols-outlined text-[17px] text-purple-600">style</span>
                                    <span>{exportBusy === "anki" ? "Đang xuất Anki..." : "Xuất tệp Anki (.txt)"}</span>
                                </button>

                                <Link
                                    to={`/decks/${encodeURIComponent(deck.id)}/print`}
                                    onClick={() => setMoreOpen(false)}
                                    role="menuitem"
                                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2.5 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                                >
                                    <span aria-hidden="true" className="material-symbols-outlined text-[17px] text-slate-600">print</span>
                                    <span>In danh sách / Lưu PDF</span>
                                </Link>

                                {!isOwner && deck.visibility === "public" && (
                                    <>
                                        <div className="my-1 border-t border-slate-100" />
                                        <button
                                            type="button"
                                            role="menuitem"
                                            disabled={reported}
                                            onClick={() => {
                                                setMoreOpen(false);
                                                setIsReportOpen(true);
                                            }}
                                            className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2.5 text-xs font-medium text-slate-700 disabled:opacity-50 transition-colors cursor-pointer"
                                        >
                                            <span aria-hidden="true" className="material-symbols-outlined text-[17px] text-amber-500">flag</span>
                                            <span>{reported ? "Đã báo cáo" : "Báo cáo nội dung"}</span>
                                        </button>
                                    </>
                                )}

                                <div className="my-1 border-t border-slate-100" />

                                {isViewer && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            setMoreOpen(false);
                                            void handleUnenrollDeck();
                                        }}
                                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-rose-50 flex items-center gap-2.5 text-xs font-semibold text-rose-600 transition-colors cursor-pointer"
                                    >
                                        <span aria-hidden="true" className="material-symbols-outlined text-[17px]">bookmark_remove</span>
                                        <span>Bỏ theo dõi bộ thẻ</span>
                                    </button>
                                )}

                                {isOwner && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            setMoreOpen(false);
                                            void handleDeleteDeck();
                                        }}
                                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-rose-50 flex items-center gap-2.5 text-xs font-semibold text-rose-600 transition-colors cursor-pointer"
                                    >
                                        <span aria-hidden="true" className="material-symbols-outlined text-[17px]">delete</span>
                                        <span>Xoá bộ thẻ</span>
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {pathLink && canEdit && <DeckPathNotice link={pathLink} />}

            {/* Flashcards List Section */}
            <div className="flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-bold text-lg text-slate-900">
                            Danh sách thẻ ({visibleCards.length === deck.cards.length ? deck.cards.length : `${visibleCards.length}/${deck.cards.length}`})
                        </h2>
                        {deck.cards.length > 1 && (
                            <>
                                <FilterDropdown
                                    value={cardSort}
                                    options={cardSortOptions}
                                    onChange={setCardSort}
                                    ariaLabel="Sắp xếp thẻ"
                                />
                                <FilterDropdown
                                    value={cardPeriod}
                                    options={cardPeriodOptions}
                                    onChange={setCardPeriod}
                                    ariaLabel="Lọc thẻ theo thời gian thêm"
                                />
                            </>
                        )}
                    </div>

                    {canEdit && !isReference && (
                        <button
                            type="button"
                            onClick={() => navigate(`/decks/${encodeURIComponent(deck.id)}/add-cards`)}
                            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-white font-bold text-xs shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">add</span>
                            <span>Thêm thẻ mới</span>
                        </button>
                    )}
                </div>

                {deck.cards.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl bg-white border border-dashed border-slate-300 flex flex-col items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                            <span aria-hidden="true" className="material-symbols-outlined text-[28px]">style</span>
                        </div>
                        <p className="text-sm text-slate-600">
                            {isReference
                                ? "Bộ thẻ tham chiếu hiện không còn thẻ nào khả dụng (thẻ gốc có thể đã bị xoá hoặc thu hồi quyền xem)."
                                : "Bộ thẻ này hiện chưa có thẻ từ vựng nào."}
                        </p>
                        {canEdit && !isReference && (
                            <button
                                type="button"
                                onClick={() => navigate(`/decks/${encodeURIComponent(deck.id)}/add-cards`)}
                                className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-white font-bold text-xs shadow-xs cursor-pointer"
                            >
                                <span aria-hidden="true" className="material-symbols-outlined text-[16px] mr-1 align-text-bottom">add</span>
                                Thêm thẻ đầu tiên
                            </button>
                        )}
                    </div>
                ) : visibleCards.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
                        Không có thẻ nào được thêm trong khoảng thời gian này.
                    </p>
                ) : (
                    <ul className="flex flex-col gap-2.5">
                        {visibleCards.map((card) => (
                            <li
                                key={card.id}
                                className="flex items-center justify-between gap-4 p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-blue-300 transition-all"
                            >
                                <div className="flex-1 min-w-0">
                                    <div className="text-base font-bold flex items-baseline gap-2 flex-wrap text-slate-900">
                                        <Ruby term={card.term} reading={card.reading ?? undefined} segments={card.readingSegments} />
                                        {card.hanViet && <HanVietBadge hanViet={card.hanViet} />}
                                        {hasCjkIdeograph(card.term) && (
                                            <Link
                                                to={`/kanji?k=${encodeURIComponent(extractKanji(card.term).join(""))}`}
                                                className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap"
                                                title={`Tra chữ Hán trong «${card.term}»`}
                                                aria-label={`Tra chữ Hán trong ${card.term}`}
                                            >
                                                <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                                                    translate
                                                </span>
                                                Chữ Hán
                                            </Link>
                                        )}
                                    </div>
                                    <div className="text-sm text-slate-600 mt-1">
                                        <CardContent
                                            text={card.meaning}
                                            headClassName="text-slate-700 font-medium"
                                            restClassName="text-xs text-slate-400 mt-0.5"
                                        />
                                    </div>
                                    {isReference && card.sourceDeckId && card.sourceDeckTitle && (
                                        <div className="mt-1.5">
                                            <Link
                                                to={`/decks/${encodeURIComponent(card.sourceDeckId)}`}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-indigo-50 text-[11px] font-medium text-slate-600 hover:text-indigo-700 transition-colors"
                                                title={`Mở bộ thẻ gốc "${card.sourceDeckTitle}"`}
                                            >
                                                <span aria-hidden="true" className="material-symbols-outlined text-[12px]">folder_open</span>
                                                <span>Nguồn: {card.sourceDeckTitle}</span>
                                            </Link>
                                        </div>
                                    )}
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                    {canSpeak && (
                                        <button
                                            type="button"
                                            onClick={() => speak(card.term)}
                                            aria-label={`Phát âm ${card.term}`}
                                            className="p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                                            title="Nghe phát âm"
                                        >
                                            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                                                volume_up
                                            </span>
                                        </button>
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => setPracticeCard(card)}
                                        aria-label={`Luyện phát âm ${card.term}`}
                                        className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                        title="Luyện phát âm"
                                    >
                                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                                            mic
                                        </span>
                                    </button>

                                    {hasCjkIdeograph(card.term) && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setWriteCard(card);
                                                setWriteKanji(extractKanji(card.term)[0] ?? "");
                                            }}
                                            aria-label={`Luyện viết kanji trong ${card.term}`}
                                            className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                            title="Luyện viết kanji"
                                        >
                                            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                                                draw
                                            </span>
                                        </button>
                                    )}

                                    {canEdit && (
                                        <>
                                            {!isReference && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setEditingCard(card);
                                                        setIsCardModalOpen(true);
                                                    }}
                                                    className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                                    title="Sửa thẻ này"
                                                    aria-label={`Sửa thẻ ${card.term}`}
                                                >
                                                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">edit</span>
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteCard(card)}
                                                className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                                title={isReference ? "Gỡ thẻ khỏi bộ tham chiếu" : "Xoá thẻ này"}
                                                aria-label={isReference ? `Gỡ thẻ ${card.term} khỏi bộ tham chiếu` : `Xoá thẻ ${card.term}`}
                                            >
                                                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                                                    {isReference ? "link_off" : "delete"}
                                                </span>
                                            </button>
                                        </>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {/* Đánh giá: chỉ bộ thẻ public */}
            {deck.visibility === "public" && <DeckRatings deckId={deck.id} isOwner={isOwner} />}

            {/* Card Add/Edit Modal */}
            <CardModal
                isOpen={isCardModalOpen}
                onClose={() => setIsCardModalOpen(false)}
                initialCard={editingCard}
                onSave={handleSaveCard}
            />

            <ReportDeckModal deckId={deck.id} isOpen={isReportOpen} onClose={() => setIsReportOpen(false)} onReported={markReported} />

            {/* Modal Luyện phát âm */}
            <Modal
                isOpen={practiceCard !== null}
                onClose={() => setPracticeCard(null)}
                title="Luyện phát âm"
                icon="mic"
                subtitle={practiceCard ? `${practiceCard.term}${practiceCard.reading ? ` · ${practiceCard.reading}` : ""}` : undefined}
                size="xl"
            >
                {practiceCard && (
                    <PronunciationPanel
                        key={practiceCard.id}
                        term={practiceCard.term}
                        reading={practiceCard.reading}
                        cardId={practiceCard.id}
                    />
                )}
            </Modal>

            {/* Modal Luyện viết kanji */}
            <Modal
                isOpen={writeCard !== null}
                onClose={() => setWriteCard(null)}
                title="Luyện viết kanji"
                icon="draw"
                subtitle={writeCard ? `${writeCard.term}${writeCard.reading ? ` · ${writeCard.reading}` : ""}` : undefined}
                size="xl"
            >
                {writeCard && writeKanji && (
                    <div className="flex flex-col gap-4">
                        {writeKanjiList.length > 1 && (
                            <div role="group" aria-label="Chọn chữ để luyện viết" className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-semibold text-slate-500 mr-1">Chữ:</span>
                                {writeKanjiList.map((k) => (
                                    <button
                                        key={k}
                                        type="button"
                                        lang="ja"
                                        aria-pressed={k === writeKanji}
                                        onClick={() => setWriteKanji(k)}
                                        className={`w-10 h-10 rounded-xl border font-japanese text-xl transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                            k === writeKanji
                                                ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                                : "bg-white text-slate-800 border-slate-200 hover:border-blue-400"
                                        }`}
                                    >
                                        {k}
                                    </button>
                                ))}
                            </div>
                        )}
                        <KanjiWritePanel key={writeKanji} kanji={writeKanji} cardId={writeCard.id} />
                    </div>
                )}
            </Modal>

            {/* Lưu bản sao */}
            {isViewer && (
                <SaveToFolderModal
                    isOpen={isSaveCopyOpen}
                    onClose={() => setIsSaveCopyOpen(false)}
                    deck={{
                        id: deck.id,
                        title: deck.title,
                        level: deck.level,
                        description: deck.description,
                        cardsCount: deck.cards.length,
                    }}
                    onSaved={(folderId) => void handleSavedCopy(folderId)}
                />
            )}

            {isShareOpen && isOwner && !isReference && (
                <ShareDeckModal
                    deck={deck}
                    onClose={() => {
                        setIsShareOpen(false);
                        if (searchParams.get("share")) {
                            const next = new URLSearchParams(searchParams);
                            next.delete("share");
                            setSearchParams(next, { replace: true });
                        }
                        setRefreshIndex((n) => n + 1);
                    }}
                />
            )}

            {isOwner && moveDeckId === deck.id && (
                <MoveDeckModal
                    key={deck.id}
                    deck={deck}
                    onClose={() => setMoveDeckId(null)}
                    onMoved={(folderId, path) => {
                        setMoveDeckId(null);
                        setMoveResult({ deckId: deck.id, folderId, path });
                        setAllDecksForMerge(null);
                        setRefreshIndex((n) => n + 1);
                    }}
                />
            )}

            <MergeDecksModal
                isOpen={isMergeOpen}
                onClose={() => setIsMergeOpen(false)}
                decks={
                    allDecksForMerge && allDecksForMerge.some((d) => d.id === deck.id)
                        ? allDecksForMerge
                        : [deck, ...(allDecksForMerge ?? [])]
                }
                folders={data.folders}
                initialSourceDeckIds={[deck.id]}
                defaultFolderId={deck.folderId ?? null}
                onMerged={(merged) => {
                    setRefreshIndex((n) => n + 1);
                    if (merged.id !== deck.id) {
                        navigate(`/decks/${encodeURIComponent(merged.id)}`);
                    }
                }}
            />
        </section>
    );
};

export default DeckDetailPage;
