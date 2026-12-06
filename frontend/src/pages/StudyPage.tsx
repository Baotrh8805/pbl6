import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { fetchDeck, updateCard } from "@/services/deckService";
import { CardModal } from "@/features/decks/components/DeckModals";
import { NextDeckSuggestion } from "@/features/study/components/NextDeckSuggestion";
import { canEditDeck } from "@/lib/deckUtils";
import { completeClassroomLesson } from "@/services/classroomService";
import { useReviewQueue } from "@/features/study/reviewQueue";
import { Ruby } from "@/lib/ja";
import { type FuriganaStyle, displayCardReading, splitTermPos } from "@/lib/jaUtils";
import { canSpeak, speakSequence, stopSpeaking, type SpeechItem } from "@/lib/speech";
import { AUDIO_MODE_LABELS, cardSpeechItems, meaningSpeechItems, parseAudioMode, shouldHideTerm } from "@/lib/audioOnly";
import { useAuth } from "@/context/useAuth";
import { loadLearningSettings } from "@/features/dashboard/lib/dashboardUtils";
import { useAsync } from "@/lib/useAsync";
import { isDue, estimateNextInterval, clampEase, DEFAULT_EASE, type Grade, type Review } from "@/lib/srs";
import { extractKanji, hasCjkIdeograph } from "@/lib/textUtils";
import type { Card, CardDto, SessionCardMode } from "@/types/api.types";
import { PronunciationPanel } from "@/features/practice/components/PronunciationPanel";
import { KanjiWritePanel } from "@/features/practice/components/KanjiWritePanel";
import {
    SESSION_KIND_LABELS,
    SESSION_MODE_LABELS,
    clampReactionMs,
    deckCardMode,
    parseRange,
    parseSessionKind,
    rangeCram,
    sessionCountsLabel,
    sessionDoneHeading,
    sessionEmptyMessage,
    sliceRange,
} from "@/features/roadmap/roadmapUtils";
import { GRADES } from "@/features/study/grades";
import {
    DECK_SESSION_MAX_AGE_MS,
    deckSessionKey,
    emptyStats,
    parseSavedSession,
    pushUndo,
    queueCounts,
    recordGrade,
    requeueAgain,
    savedSessionKey,
    serializeSession,
    studyKeyAction,
    summarize,
    swipeThreshold,
    type StudyStats,
} from "@/features/study/studyUtils";
import { parseSavedSwipeSession, saveSwipeSession, swipeSessionKey, type SwipeProgress } from "@/features/study/swipeSession";
import { useStudySource, type StudyData } from "@/features/study/useStudySource";
import { useStudyPreferences, type StudyFrontSide, type StudyFlipMode } from "@/features/study/useStudyPreferences";
import { useSwipe } from "@/features/study/useSwipe";
import { StudyProgress } from "@/features/study/components/StudyProgress";
import { StudyTimer } from "@/features/study/components/StudyTimer";
import { StudySummary } from "@/features/study/components/StudySummary";
import { SwipeSummary } from "@/features/study/components/SwipeSummary";
import { HiyokoCelebration } from "@/components/ui/HiyokoCelebration";
import { selectStudyCelebration } from "@/lib/celebrations";
import { StudyTableView } from "@/features/study/components/StudyTableView";
import { ShortcutHelpModal } from "@/features/study/components/ShortcutHelpModal";
import { StudyDictButton } from "@/features/dictionary/components/StudyDictButton";

// Nhãn chế độ từng thẻ: Mới (chưa chấm lần nào) / Ôn (đến hạn) / Luyện (chỉ ghi log, không đổi lịch SRS).
const MODE_CLASS: Record<SessionCardMode, string> = {
    new: "bg-blue-50 text-blue-700 border border-blue-200/70",
    due: "bg-emerald-50 text-emerald-700 border border-emerald-200/70",
    cram: "bg-purple-50 text-purple-700 border border-purple-200/70",
};

const FRONT_SIDE_LABELS: Record<StudyFrontSide, string> = {
    term: "Kanji",
    reading: "Cách đọc (Hira)",
    meaning: "Định nghĩa",
};

const FLIP_MODE_LABELS: Record<StudyFlipMode, string> = {
    expand: "Hiện cả hai mặt",
    flip: "Lật thẻ (Quizlet)",
};

function shuffleIds(array: readonly string[]): string[] {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

const iconButton =
    "p-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40 disabled:hover:bg-transparent transition-colors";

/** Một bước hoàn tác: hàng đợi + kết quả ngay TRƯỚC lượt chấm (spec 25/10 §3.8). */
interface UndoEntry {
    cardId: string;
    term: string;
    ids: string[];
    stats: StudyStats;
}

interface QueueState {
    key: string;
    ids: string[];
    size: number;
    startedAt: number;
    stats: StudyStats;
    undo: UndoEntry[];
    /** Khôi phục từ sessionStorage sau F5 (§3.7). */
    resumed: boolean;
    /** Phiên "Luyện lại" không lưu để học tiếp: chỉ là vòng phụ sau màn tổng kết. */
}

type Practice = "speak" | "write" | null;
type StudyMode = "deep" | "swipe" | "table";

interface SwipeUndoEntry {
    cardId: string;
    term: string;
    result: "known" | "unknown";
}

interface SwipeSession extends SwipeProgress {
    ownerKey: string;
    retry?: { initialIds: string[] };
    size: number;
    undo: SwipeUndoEntry[];
    startedAt: number;
    lastAt: number;
}

const buildSwipeSession = (ownerKey: string, ids: string[], round = 1, retry?: SwipeSession["retry"]): SwipeSession => ({
    ownerKey,
    retry,
    round,
    ids,
    size: ids.length,
    knownIds: [],
    unknownIds: [],
    undo: [],
    startedAt: Date.now(),
    lastAt: Date.now(),
});

const readSaved = (key: string, persistent = false): string | null => {
    try {
        return (persistent ? localStorage : sessionStorage).getItem(key);
    } catch {
        return null; // chế độ ẩn danh / chặn lưu trữ: học như không có bản lưu
    }
};

const storeStudySession = (key: string, snapshot: string | null, persistentKey: string | null) => {
    const write = (storage: Storage, storageKey: string, value: string | null) => {
        if (value === null) storage.removeItem(storageKey);
        else storage.setItem(storageKey, value);
    };
    let tabSnapshot = snapshot;
    if (persistentKey) {
        try {
            write(localStorage, persistentKey, snapshot);
            tabSnapshot = null; // Bỏ bản cũ trong tab sau khi đã lưu bản theo tài khoản.
        } catch {
            // Khi localStorage bị chặn, vẫn thử lưu trong tab.
        }
    }
    try {
        write(sessionStorage, key, tabSnapshot);
    } catch {
        // Lịch SRS đã lưu ở server, kể cả khi trình duyệt chặn lưu hàng đợi.
    }
};

export const StudyPage: React.FC = () => {
    const { deckId = "" } = useParams(); // deckId từ URL: server kiểm quyền, sai thì 404
    const [params] = useSearchParams();
    const cram = params.get("cram") === "1"; // Học nhanh: ôn cả bộ, không đổi lịch dài hạn
    // Từ Lộ trình 1.0: ?range=a-b chỉ học đúng các thẻ ở vị trí a..b (bất kể đến hạn; thẻ chưa đến hạn chấm kiểu cram),
    // ?path=<id> để quay về.
    const range = parseRange(params.get("range"));
    const pathId = params.get("path");
    const classroomId = params.get("classroomId");
    const lessonId = params.get("lessonId");
    const returnTo = params.get("returnTo");
    // Lộ trình 2.0: /session?session=today|catchup|due|chapter&path=<id>[&chapter=<cid>] -> hàng đợi lấy từ
    // GET /{path}/session (thẻ của nhiều bộ, server đã xếp đến hạn -> nợ -> mới và gán mode từng thẻ).
    const sessionKind = parseSessionKind(params.get("session"));
    const chapterId = params.get("chapter");
    const dayParam = params.get("day");
    const dayNum = dayParam ? parseInt(dayParam, 10) : undefined;
    const sessionReq = sessionKind !== null && pathId ? { pathId, kind: sessionKind, chapterId: chapterId ?? undefined, day: dayNum } : null;
    const queueKey = sessionReq
        ? `session|${sessionReq.pathId}|${sessionReq.kind}|${sessionReq.chapterId ?? ""}|${sessionReq.day ?? ""}`
        : `${deckId}|${cram ? "cram" : ""}|${range ? `${range.from}-${range.to}` : ""}`;
    // Bộ thẻ chỉ tải lại khi đổi bộ (đổi dải dùng lại dữ liệu); phiên lộ trình tải lại theo đúng khoá phiên.
    const fetchKey = sessionReq ? queueKey : deckId;
    const { data: sourceData, error, loading } = useStudySource(deckId, sessionReq, fetchKey);
    // Cập nhật nội dung tại chỗ, không tải lại phiên (server có thể trả hàng đợi khác sau khi chấm).
    const [updatedCards, setUpdatedCards] = useState<Record<string, Card>>({});
    const data = useMemo(() => sourceData && ({
        ...sourceData,
        cards: sourceData.cards.map((card) => updatedCards[card.id] ?? card),
    }), [sourceData, updatedCards]);
    const [editingCard, setEditingCard] = useState<{ card: Card; deckId: string } | null>(null);

    // Hàng đợi gắn với deckId + dải thẻ (hoặc khoá phiên): sang bộ/dải/phiên khác thì chốt lại hàng đợi mới.
    const [openedAt] = useState(() => Date.now());
    const [queueState, setQueueState] = useState<QueueState | null>(null);
    const live = queueState?.key === queueKey ? queueState : null;
    const [revealed, setRevealed] = useState(false);
    const [hasFlipped, setHasFlipped] = useState(false);
    const [notice, setNotice] = useState("");
    const { enqueue, flush, pendingCount, lastError, clearError } = useReviewQueue();
    const saveError = lastError;
    const [practice, setPractice] = useState<Practice>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    // Đo thời gian phản xạ: mốc lúc thẻ hiện ra (đặt trong effect bên dưới, lại mỗi thẻ, kể cả thẻ "Lại" quay vòng về).
    const shownAt = useRef(0);

    const {
        frontSide, setFrontSide: handleFrontSideChange,
        textAlign, setTextAlign: handleTextAlignChange,
        flipMode, setFlipMode: handleFlipModeChange,
        furiganaStyle, setFuriganaStyle: handleFuriganaStyleChange,
        speakReading, setSpeakReading: handleToggleSpeakReading,
        speakMeaning, setSpeakMeaning: handleToggleSpeakMeaning,
        isShuffled, setIsShuffled,
    } = useStudyPreferences(params.get("front"));
    const isShuffledRef = useRef(isShuffled);
    useEffect(() => {
        isShuffledRef.current = isShuffled;
    }, [isShuffled]);

    // Menu tùy chọn ba chấm (...)
    const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
    const optionsMenuRef = useRef<HTMLDivElement>(null);
    const optionsButtonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!optionsMenuOpen) return;
        const onDown = (e: MouseEvent) => {
            if (optionsMenuRef.current && e.target instanceof Node && !optionsMenuRef.current.contains(e.target)) {
                setOptionsMenuOpen(false);
            }
        };
        const onEsc = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setOptionsMenuOpen(false);
                optionsButtonRef.current?.focus();
            }
        };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onEsc);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onEsc);
        };
    }, [optionsMenuOpen]);

    const { userEmail } = useAuth();
    const swipeOwnerKey = swipeSessionKey(userEmail ?? "", JSON.stringify([queueKey, pathId, classroomId, lessonId]));
    const swipeStorageKey = userEmail && deckId && !sessionReq ? swipeOwnerKey : null;
    const swipeAllIds = useMemo(() => {
        if (!data) return [];
        return data.session
            ? data.session.cards.map((c) => c.cardId)
            : range
              ? sliceRange(data.cards, range).map((c) => c.id)
              : data.cards.map((c) => c.id);
    }, [data, range]);

    const [studyModeState, setStudyModeState] = useState<{ ownerKey: string; mode: StudyMode }>({
        ownerKey: swipeOwnerKey,
        mode: "deep",
    });
    const [swipeSessionState, setSwipeSessionState] = useState<SwipeSession | null>(null);
    const [loadedSwipeKey, setLoadedSwipeKey] = useState<string | null>(null);
    const [swipeSaveStatus, setSwipeSaveStatus] = useState<{ key: string; saved: boolean } | null>(null);
    const swipeLoaded = !swipeStorageKey || loadedSwipeKey === swipeStorageKey;
    if (data && swipeStorageKey && !swipeLoaded) {
        setLoadedSwipeKey(swipeStorageKey);
        const saved = parseSavedSwipeSession(readSaved(swipeStorageKey, true), swipeAllIds);
        if (saved) {
            const { resume, elapsedMs, ...progress } = saved;
            const now = new Date().getTime();
            setSwipeSessionState({
                ...progress,
                ownerKey: swipeOwnerKey,
                size: saved.ids.length + saved.knownIds.length + saved.unknownIds.length,
                undo: [],
                startedAt: now - elapsedMs,
                lastAt: now,
            });
            if (resume) setStudyModeState({ ownerKey: swipeOwnerKey, mode: "swipe" });
        }
    }

    const swipeSession = swipeSessionState?.ownerKey === swipeOwnerKey ? swipeSessionState : null;
    const retrySwipe = swipeSession?.retry;
    const standaloneDeck = Boolean(data?.deck && !range && !pathId && !classroomId);
    const finishedToday = standaloneDeck && !cram && Boolean(live && live.size > 0 && live.ids.length === 0);
    const hasNewOrDue = useMemo(() => {
        const now = new Date(openedAt);
        return sourceData?.cards.some((card) => isDue(sourceData.reviews[card.id], now));
    }, [sourceData, openedAt]);
    // Khi mở một bộ đã ôn xong, vào thẳng Lướt thẻ. Hàng đợi đang học dở vẫn được tiếp tục.
    const reviewOnlyOnEntry = standaloneDeck && !live?.resumed && Boolean(sourceData?.cards.length) && !hasNewOrDue;
    const deepLocked = reviewOnlyOnEntry || finishedToday;
    const selectedMode = studyModeState.ownerKey === swipeOwnerKey ? studyModeState.mode : "deep";
    const studyMode = retrySwipe || (reviewOnlyOnEntry && selectedMode === "deep") ? "swipe" : selectedMode;
    const isSwipeMode = studyMode === "swipe";
    const isTableMode = studyMode === "table";
    const isNonDeepMode = studyMode !== "deep";
    const [tableShuffledIds, setTableShuffledIds] = useState<string[] | null>(null);
    const [tableShuffleVersion, setTableShuffleVersion] = useState(0);
    const [tableResetKey, setTableResetKey] = useState(0);

    // E5 – hình thức học (Đọc / Nghe): nếu chọn Lướt thẻ hoặc Dạng bảng thì bỏ qua kỹ năng nghe, mặc định chỉ dùng Đọc.
    const persistentSessionKey = standaloneDeck && !cram && userEmail ? deckSessionKey(userEmail, queueKey) : null;
    const [audioPref, setAudioPref] = useState(() => parseAudioMode(params.get("mode")) ?? loadLearningSettings(userEmail).audioOnly);
    const audioOnly = !isNonDeepMode && canSpeak && audioPref;
    // Trình duyệt chỉ phát âm sau một cử chỉ của người dùng (autoplay policy) -> cần nút "Bắt đầu nghe" trước thẻ đầu;
    // đổi sang "Nghe" giữa phiên cũng là một cú bấm nên tính luôn.
    const [listening, setListening] = useState(false);
    const speechAbort = useRef<AbortController | null>(null);
    // Tăng sau mỗi lần chấm để đọc lại cả khi thẻ kế có cùng id (hàng đợi 1 thẻ bấm "Lại").
    const [turn, setTurn] = useState(0);

    const speakItems = useCallback((items: SpeechItem[]) => {
        speechAbort.current?.abort();
        const ctrl = new AbortController();
        speechAbort.current = ctrl;
        void speakSequence(items, ctrl.signal);
    }, []);
    const stopAudio = useCallback(() => {
        speechAbort.current?.abort();
        speechAbort.current = null;
        stopSpeaking();
    }, []);
    const setAudioMode = (on: boolean) => {
        setAudioPref(on);
        if (on) {
            setListening(true);
            if (frontSide !== "term") {
                handleFrontSideChange("term");
            }
        } else {
            stopAudio();
        }
    };

    const freshQueue = (d: StudyData): QueueState => {
        const now = new Date();
        let ids = d.session
            ? d.session.cards.map((c) => c.cardId)
            : range
              ? sliceRange(d.cards, range).map((c) => c.id)
              : d.cards.filter((c) => cram || isDue(d.reviews[c.id], now)).map((c) => c.id);
        if (isShuffled && ids.length > 1) {
            ids = shuffleIds(ids);
        }
        if (standaloneDeck && !cram) {
            // Ôn thẻ đã đến hạn trước, sau đó học thẻ mới trong cùng phiên.
            ids.sort((a, b) => Number(!d.reviews[a]) - Number(!d.reviews[b]));
        }
        return { key: queueKey, ids, size: ids.length, startedAt: now.getTime(), stats: emptyStats(), undo: [], resumed: false };
    };

    // Khôi phục hàng đợi đã lưu, kể cả thẻ "Lại" chưa xong dù server đã dời lịch ôn.
    if (data && queueState?.key !== queueKey) {
        const validIds = new Set(data.cards.map((c) => c.id));
        const persistent = persistentSessionKey
            ? parseSavedSession(readSaved(persistentSessionKey, true), validIds, openedAt, DECK_SESSION_MAX_AGE_MS)
            : null;
        const tab = parseSavedSession(readSaved(savedSessionKey(queueKey)), validIds, openedAt);
        const saved = persistent && (!tab || persistent.savedAt >= tab.savedAt) ? persistent : tab;
        setQueueState(
            saved
                ? {
                      key: queueKey,
                      ids: saved.ids,
                      size: saved.size,
                      startedAt: saved.stats.startedAt || openedAt,
                      stats: saved.stats,
                      undo: [],
                      resumed: true,
                  }
                : freshQueue(data)
        );
    }

    if (swipeLoaded && isSwipeMode && !swipeSession && swipeAllIds.length > 0) {
        const ids = isShuffled ? shuffleIds(swipeAllIds) : swipeAllIds;
        setSwipeSessionState(buildSwipeSession(swipeOwnerKey, ids));
    }

    useEffect(() => {
        if (!swipeStorageKey || !swipeLoaded || !swipeSession || swipeSession.retry) return;
        const { ids, knownIds, unknownIds, round, startedAt, lastAt } = swipeSession;
        const saved = saveSwipeSession(swipeStorageKey, {
            ids, knownIds, unknownIds, round,
            elapsedMs: Math.max(0, lastAt - startedAt),
            resume: isSwipeMode,
        });
        // Hiển thị kết quả ghi thực tế, kể cả khi trình duyệt chặn localStorage.
        // oxlint-disable-next-line react/set-state-in-effect
        setSwipeSaveStatus((previous) =>
            previous?.key === swipeStorageKey && previous.saved === saved ? previous : { key: swipeStorageKey, saved }
        );
    }, [swipeStorageKey, swipeLoaded, swipeSession, isSwipeMode]);

    const handleSwitchStudyMode = (nextMode: StudyMode) => {
        if (retrySwipe || nextMode === studyMode || (nextMode === "deep" && deepLocked)) return;
        resetCardFlip();
        setNotice("");
        if (nextMode === "swipe") {
            stopAudio();
            if (!swipeSession || swipeSession.size === 0) {
                const orderedIds = isShuffled && swipeAllIds.length > 1 ? shuffleIds(swipeAllIds) : swipeAllIds;
                setSwipeSessionState(buildSwipeSession(swipeOwnerKey, orderedIds));
            } else if (swipeSession.ids.length > 0) {
                const now = new Date().getTime();
                const elapsed = swipeSession.lastAt - swipeSession.startedAt;
                setSwipeSessionState({ ...swipeSession, startedAt: now - elapsed, lastAt: now });
            }
        } else if (nextMode === "table") {
            stopAudio();
            if (isShuffled && tableShuffledIds === null && swipeAllIds.length > 1) {
                setTableShuffledIds(shuffleIds(swipeAllIds));
            }
        }
        setStudyModeState({ ownerKey: swipeOwnerKey, mode: nextMode });
    };

    const handleResetTable = () => {
        setTableResetKey((k) => k + 1);
        setTableShuffledIds(null);
        setTableShuffleVersion((v) => v + 1);
        setIsShuffled(false);
        setNotice("Đã đặt lại bảng về mặc định.");
    };

    const handleSpeakCardInTable = useCallback(
        (card: Card) => {
            speakItems(
                cardSpeechItems(card.term, card.reading, null, {
                    speakReading: true,
                    speakMeaning: false,
                    includeExamples: false,
                })
            );
        },
        [speakItems]
    );

    const queue = isSwipeMode ? (swipeSession?.ids ?? null) : (live?.ids ?? null);
    const current = isTableMode ? undefined : data?.cards.find((c) => c.id === queue?.[0]);
    const sessionCard = current && data?.session ? data.session.cards.find((c) => c.cardId === current.id) : undefined;
    const currentDeckId = sessionCard?.deckId ?? data?.deck?.id;
    // Phiên lộ trình có thể chứa nhiều bộ: kiểm tra quyền trên đúng bộ của thẻ hiện tại.
    const { data: editableDeck } = useAsync(async () => {
        if (!currentDeckId) return null;
        return data?.deck ?? await fetchDeck(currentDeckId);
    }, [fetchKey, currentDeckId]);
    const canEditCurrent = !!editableDeck && canEditDeck(editableDeck);
    const openCurrentCardEditor = () => {
        if (!current || !currentDeckId || !canEditCurrent) return;
        stopAudio();
        setEditingCard({ card: current, deckId: currentDeckId });
    };
    const closeCardEditor = () => {
        setEditingCard(null);
        shownAt.current = performance.now();
    };
    const saveCurrentCard = async (dto: CardDto) => {
        if (!editingCard) return;
        const saved = await updateCard(editingCard.deckId, editingCard.card.id, dto);
        setUpdatedCards((cards) => ({ ...cards, [saved.id]: saved }));
        setNotice("Đã cập nhật nội dung thẻ.");
    };
    // Thẻ "Luyện" (đã học, chưa đến hạn) server không đếm vào counts — chỉ có ở kind=chapter; đếm từ chính danh sách thẻ
    // để nhãn "Ôn · Nợ · Mới · Luyện" cộng lại đúng bằng số thẻ của phiên.
    const cramCount = data?.session ? data.session.cards.filter((c) => c.mode === "cram").length : 0;
    const cardsById = useMemo(() => new Map((data?.cards ?? []).map((c) => [c.id, c])), [data]);
    const tableCards = useMemo(
        () => swipeAllIds.map((id) => cardsById.get(id)).filter((c): c is Card => Boolean(c)),
        [swipeAllIds, cardsById]
    );
    const cardOrderMap = useMemo(() => {
        const map = new Map<string, number>();
        (data?.cards ?? []).forEach((c, idx) => map.set(c.id, idx));
        return map;
    }, [data?.cards]);

    // Nhãn chế độ thẻ: ?cram=1 ép Luyện; phiên lộ trình theo server; còn lại suy từ lịch SRS của máy khách.
    const modeOf = (id: string): SessionCardMode => {
        if (cram) return "cram";
        const sc = data?.session?.cards.find((c) => c.cardId === id);
        return sc?.mode ?? deckCardMode(data?.reviews[id], new Date());
    };

    // Trạng thái review thực tế của thẻ: mô phỏng theo số lần bấm "Lại" trong phiên để cập nhật chính xác số ngày trên các nút 2, 3, 4
    const effectiveReviewOf = useCallback(
        (cardId: string): Review | undefined => {
            const base = data?.reviews[cardId];
            const againCount = live?.stats.again[cardId] ?? 0;
            if (againCount === 0) return base;

            let ease = base?.ease ?? DEFAULT_EASE;
            let intervalDays = base?.intervalDays ?? 0;
            for (let i = 0; i < againCount; i++) {
                ease = clampEase(ease + 0.1 * (DEFAULT_EASE - ease) - 0.2);
                intervalDays = Math.max(1, Math.round(intervalDays * 0.3));
            }

            return {
                cardId,
                reps: base?.reps ?? 0,
                intervalDays,
                ease,
                dueAt: base?.dueAt ?? new Date().toISOString(),
            };
        },
        [data?.reviews, live?.stats.again]
    );

    useEffect(() => {
        shownAt.current = performance.now();
    }, [current?.id]);

    // Chỉ ghi hoặc xóa bản lưu hàng đợi khi máy chủ đã xác nhận các lượt chấm.
    useEffect(() => {
        if (!live || pendingCount > 0 || saveError) return;
        const graded = Object.values(live.stats.grades).some((n) => n > 0);
        const snapshot = live.ids.length > 0 && graded
            ? serializeSession({ ids: live.ids, size: live.size, stats: live.stats, savedAt: live.stats.lastAt })
            : null;
        storeStudySession(savedSessionKey(live.key), snapshot, persistentSessionKey);
    }, [live, pendingCount, persistentSessionKey, saveError]);

    useEffect(() => {
        clearError();
    }, [clearError, queueKey]);

    const reveal = () => {
        setRevealed(true);
        setHasFlipped(true);
    };
    const toggleReveal = () =>
        setRevealed((r) => {
            if (!r) setHasFlipped(true);
            return !r;
        });
    const resetCardFlip = () => {
        setRevealed(false);
        setHasFlipped(false);
    };

    const grade = (g: Grade) => {
        if (!current || !live) return;
        // Đo trước khi làm gì khác: từ lúc hiện thẻ tới cú bấm chấm (chỉ là tín hiệu phụ, không đổi SRS).
        const elapsed = performance.now() - shownAt.current;
        const reactionMs = clampReactionMs(elapsed);
        const gradedAt = Date.now();

        // Chế độ chấm từng thẻ: ?cram=1 ép cram; phiên lộ trình theo server (mode=cram = đã ôn nhưng chưa đến hạn);
        // học dải 1.0: thẻ đã ôn chưa đến hạn chỉ ghi log, không đẩy lịch SRS (mở lại dải hôm nay không thổi phồng "đã thuộc").
        const cramThis =
            cram ||
            sessionCard?.mode === "cram" ||
            (range !== null && rangeCram(data?.reviews[current.id], new Date()));

        // 1. Phản hồi giao diện ngay lập tức (0ms - Optimistic UI)
        setNotice("");
        resetCardFlip();
        const entry: UndoEntry = { cardId: current.id, term: current.term, ids: live.ids, stats: live.stats };
        setQueueState((s) =>
            s === null || s.key !== live.key
                ? s
                : {
                      ...s,
                      // "Lại": gặp lại sau 3 thẻ (§3.3) thay vì cuối hàng đợi
                      ids: g === "again" ? requeueAgain(s.ids) : s.ids.slice(1),
                      stats: recordGrade(s.stats, current.id, g, gradedAt - elapsed, gradedAt),
                      undo: pushUndo(s.undo, entry),
                  }
        );
        setTurn((t) => t + 1);
        shownAt.current = performance.now(); // hàng đợi 1 thẻ bấm "Lại": thẻ không đổi id nên effect trên không chạy

        // 2. Đưa vào hàng đợi ngầm tuần tự (Background Queue)
        enqueue({
            type: "review",
            cardId: current.id,
            grade: g,
            cramThis,
            reactionMs,
            pathId: pathId ?? undefined,
            term: current.term,
        });
        if (g !== "again" && live.ids.length === 1) flush();
    };

    // Hoàn tác lượt chấm cuối (§3.8): hoàn tác tức thì trên UI (0ms) và đưa tác vụ vào hàng đợi ngầm
    const undoLast = () => {
        const top = live?.undo[live.undo.length - 1];
        if (!top || !live) return;
        const dropTop = (s: QueueState | null) =>
            s && s.key === live.key && s.undo[s.undo.length - 1] === top ? { ...s, undo: s.undo.slice(0, -1) } : s;

        // 1. Trả lại trạng thái UI tức thì (0ms)
        setQueueState((s) => {
            const d = dropTop(s);
            return d && d !== s ? { ...d, ids: top.ids, stats: top.stats } : s;
        });
        resetCardFlip();
        setNotice(`Đã hoàn tác: ${top.term}`);
        setTurn((t) => t + 1);
        shownAt.current = performance.now();

        // 2. Gửi lệnh hoàn tác qua hàng đợi ngầm
        enqueue({
            type: "undo",
            cardId: top.cardId,
            term: top.term,
        });
    };

    // ---------- Chế độ Lướt thẻ ----------
    const markSwipe = (result: "known" | "unknown") => {
        if (!current || !swipeSession) return;
        setNotice("");
        resetCardFlip();
        const now = Date.now();
        const entry: SwipeUndoEntry = { cardId: current.id, term: current.term, result };
        setSwipeSessionState((prev) => {
            if (!prev || prev.ownerKey !== swipeOwnerKey || prev.ids[0] !== current.id) return prev;
            return {
                ...prev,
                ids: prev.ids.slice(1),
                knownIds: result === "known" ? [...prev.knownIds, current.id] : prev.knownIds,
                unknownIds: result === "unknown" ? [...prev.unknownIds, current.id] : prev.unknownIds,
                undo: pushUndo(prev.undo, entry),
                lastAt: now,
            };
        });
        setTurn((t) => t + 1);
    };

    const undoSwipe = () => {
        if (!swipeSession || swipeSession.undo.length === 0) return;
        const top = swipeSession.undo[swipeSession.undo.length - 1];
        setSwipeSessionState((prev) => {
            if (!prev || prev.ownerKey !== swipeOwnerKey || prev.undo.length === 0) return prev;
            const last = prev.undo[prev.undo.length - 1];
            if (last !== top) return prev;
            return {
                ...prev,
                ids: [top.cardId, ...prev.ids],
                knownIds: top.result === "known" ? prev.knownIds.slice(0, -1) : prev.knownIds,
                unknownIds: top.result === "unknown" ? prev.unknownIds.slice(0, -1) : prev.unknownIds,
                undo: prev.undo.slice(0, -1),
                lastAt: Date.now(),
            };
        });
        resetCardFlip();
        setNotice(`Đã hoàn tác: ${top.term}`);
        setTurn((t) => t + 1);
    };

    const retryUnknownSwipe = () => {
        if (!swipeSession || swipeSession.unknownIds.length === 0) return;
        const ids = isShuffled && swipeSession.unknownIds.length > 1
            ? shuffleIds(swipeSession.unknownIds)
            : [...swipeSession.unknownIds];
        setSwipeSessionState(buildSwipeSession(swipeOwnerKey, ids, swipeSession.round + 1, retrySwipe));
        resetCardFlip();
        setNotice("");
    };

    const restartAllSwipe = () => {
        const initialIds = retrySwipe?.initialIds ?? swipeAllIds;
        const ids = isShuffled && initialIds.length > 1 ? shuffleIds(initialIds) : initialIds;
        setSwipeSessionState(buildSwipeSession(swipeOwnerKey, ids, 1, retrySwipe));
        resetCardFlip();
        setNotice("");
    };

    const startRetrySwipe = (initialIds: string[]) => {
        if (initialIds.length === 0) return;
        const ids = isShuffled && initialIds.length > 1 ? shuffleIds(initialIds) : initialIds;
        setSwipeSessionState(buildSwipeSession(swipeOwnerKey, ids, 1, { initialIds }));
        resetCardFlip();
        setNotice("");
        stopAudio();
        window.scrollTo(0, 0);
    };

    // Bật / tắt xáo trộn thứ tự thẻ: tick là trộn, bỏ tick là về lại thứ tự ban đầu; nhấn S hoặc bấm nút đều đồng bộ
    const handleToggleShuffle = (nextState?: boolean) => {
        const willShuffle = typeof nextState === "boolean" ? nextState : !isShuffledRef.current;
        setIsShuffled(willShuffle);

        if (isTableMode) {
            setTableShuffledIds(willShuffle && swipeAllIds.length > 1 ? shuffleIds(swipeAllIds) : null);
            setTableShuffleVersion((v) => v + 1);
            setNotice("");
            return;
        }

        if (!queue || queue.length <= 1) {
            setNotice("");
            return;
        }

        let newIds: string[];
        if (willShuffle) {
            newIds = shuffleIds(queue);
            // Đảm bảo thẻ đầu tiên khác thẻ hiện tại (nếu có thể) để người học thấy rõ sự thay đổi ngay lập tức
            if (newIds.length > 1 && newIds[0] === queue[0]) {
                [newIds[0], newIds[1]] = [newIds[1], newIds[0]];
            }
        } else {
            // Khôi phục về đúng thứ tự ban đầu của bộ thẻ
            newIds = [...queue].sort((a, b) => {
                if (standaloneDeck && !cram && !isSwipeMode) {
                    const modeOrder = Number(!data?.reviews[a]) - Number(!data?.reviews[b]);
                    if (modeOrder !== 0) return modeOrder;
                }
                const orderA = cardOrderMap.get(a) ?? 999999;
                const orderB = cardOrderMap.get(b) ?? 999999;
                return orderA - orderB;
            });
        }

        setNotice("");
        if (isSwipeMode) {
            setSwipeSessionState((s) => (s && s.ownerKey === swipeOwnerKey ? { ...s, ids: newIds } : s));
        } else {
            setQueueState((s) => (s ? { ...s, ids: newIds } : s));
        }
        resetCardFlip();
        setTurn((t) => t + 1);
        shownAt.current = performance.now();
    };

    // Khi đang ở chế độ xáo thẻ, người dùng có thể bấm đổi sang một cách xáo ngẫu nhiên khác
    const handleReshuffle = () => {
        if (isTableMode) {
            if (swipeAllIds.length <= 1) return;
            setTableShuffledIds(shuffleIds(swipeAllIds));
            setTableShuffleVersion((v) => v + 1);
            setNotice("");
            return;
        }

        if (!queue || queue.length <= 1) return;
        const newIds = shuffleIds(queue);
        if (newIds.length > 1 && newIds[0] === queue[0]) {
            [newIds[0], newIds[1]] = [newIds[1], newIds[0]];
        }
        setNotice("");
        if (isSwipeMode) {
            setSwipeSessionState((s) => (s && s.ownerKey === swipeOwnerKey ? { ...s, ids: newIds } : s));
        } else {
            setQueueState((s) => (s ? { ...s, ids: newIds } : s));
        }
        resetCardFlip();
        setTurn((t) => t + 1);
        shownAt.current = performance.now();
    };

    const restart = () => {
        storeStudySession(savedSessionKey(queueKey), null, persistentSessionKey);
        clearError();
        if (data) setQueueState(freshQueue(data));
        resetCardFlip();
        setNotice("");
    };

    const closePractice = () => {
        setPractice(null);
        // Vừa luyện xong quay lại thẻ: đo phản xạ từ lúc này, không tính thời gian ở trong modal.
        shownAt.current = performance.now();
    };

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.isComposing || e.defaultPrevented) return;
            // Modal luyện tập đang mở: Space / 1–4 là của nút, ô vẽ trong modal — không lật thẻ, không chấm.
            if (practice !== null || editingCard !== null) return;
            // Bảng phím tắt đang mở: chỉ "?" hoặc "/" (đóng lại); Esc do Modal xử lý.
            if (helpOpen && e.key !== "?" && e.key !== "/" && e.code !== "Slash") return;
            // Menu tùy chọn đang mở: tạm dừng phím tắt thẻ (Esc do menu xử lý)
            if (optionsMenuOpen) return;
            const el = e.target as HTMLElement | null;
            if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
            const action = studyKeyAction(e, { revealed, hasFlipped, audioGate: audioOnly && !listening, swipeMode: isSwipeMode });
            if (!action) return;
            if (isTableMode && action.kind !== "shuffle" && action.kind !== "help") return;
            if (action.kind === "edit" && (!current || !currentDeckId || !canEditCurrent)) return;
            // Enter trên link điều hướng: để trình duyệt mở link đó
            if (e.key === "Enter" && el?.closest("a")) return;
            
            // Ngăn chặn cuộn trang của phím Space và tránh double-trigger
            e.preventDefault();
            if (el && el.tagName === "BUTTON") {
                el.blur();
            }

            switch (action.kind) {
                case "edit":
                    openCurrentCardEditor();
                    break;
                case "undo":
                    if (isSwipeMode) undoSwipe();
                    else void undoLast();
                    break;
                case "shuffle":
                    handleToggleShuffle();
                    break;
                case "help":
                    setHelpOpen((o) => !o);
                    break;
                case "replay":
                    if (current) {
                        speakItems(
                            cardSpeechItems(current.term, current.reading, revealed && speakMeaning ? current.meaning : null, {
                                speakReading,
                                speakMeaning,
                                includeExamples: true,
                            })
                        );
                    }
                    break;
                case "openAudio":
                    // Cổng "Bắt đầu nghe" đang hiện: Space mở cổng (như bấm nút) thay vì lật thẻ chưa nghe.
                    setListening(true);
                    break;
                case "reveal":
                    if (current) reveal();
                    break;
                case "hide":
                    setRevealed(false);
                    break;
                case "grade":
                    if (current && hasFlipped && !isSwipeMode) void grade(action.grade);
                    break;
                case "swipeMark":
                    if (current && isSwipeMode) markSwipe(action.result);
                    break;
                case "none":
                    break;
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    });

    // Vuốt: Học sâu vuốt khi đã lật ít nhất 1 lần (trái = Lại, phải = Tốt); Lướt thẻ vuốt tự do; Dạng bảng tắt vuốt.
    const swipe = useSwipe(!isTableMode && (isSwipeMode || hasFlipped) && practice === null && editingCard === null, (g) => {
        if (isSwipeMode) {
            markSwipe(g === "again" ? "unknown" : "known");
        } else {
            void grade(g);
        }
    });

    // E5: thẻ mới hiện ra (hoặc quay vòng về) ở chế độ chỉ nghe -> đọc thuật ngữ + cách đọc; lật thẻ -> đọc thêm dòng đầu
    // của nghĩa bằng tiếng Việt (speakSequence tự bỏ qua khi máy không có giọng Việt). MỘT effect + nhớ lượt (thẻ + turn)
    // đã đọc thuật ngữ: tách hai effect thì bật "Nghe" lúc thẻ ĐÃ lật chạy cả hai trong cùng commit, effect nghĩa huỷ chuỗi
    // thuật ngữ vừa bắt đầu -> chỉ nghe được nghĩa. Lượt chưa đọc thuật ngữ thì đọc cả chuỗi (từ, cách đọc, nghĩa nếu đã lật).
    const termSpokenFor = useRef<string | null>(null);
    useEffect(() => {
        if (!audioOnly || !listening || !current) {
            termSpokenFor.current = null; // chuyển "Đọc" rồi "Nghe" lại: đọc lại thẻ đang xem từ đầu
            return;
        }
        const key = `${current.id}|${turn}`;
        if (termSpokenFor.current === key) {
            if (revealed && speakMeaning) {
                speakItems(meaningSpeechItems(current.meaning, true));
            }
            return;
        }
        termSpokenFor.current = key;
        // Nếu mặt trước là nghĩa và chưa lật, không tự đọc tiếng Nhật để tránh lộ đáp án
        if (frontSide === "meaning" && !revealed) {
            return;
        }
        speakItems(
            cardSpeechItems(current.term, current.reading, revealed && speakMeaning ? current.meaning : null, {
                speakReading,
                speakMeaning,
                includeExamples: true,
            })
        );
    }, [audioOnly, listening, revealed, current, turn, speakItems, frontSide, speakReading, speakMeaning]);

    // Rời trang (về lộ trình / bộ thẻ, đổi route): không để tiếng đọc dở tiếp tục ở trang sau.
    useEffect(() => () => stopAudio(), [stopAudio]);

    // Tự động đánh dấu hoàn thành buổi học trong lớp khi học xong hết thẻ (chỉ áp dụng ở chế độ Học sâu)
    const classroomCompletedRef = useRef(false);
    useEffect(() => {
        if (!isNonDeepMode && !current && live && live.size > 0 && !pendingCount && !saveError && classroomId && lessonId && !classroomCompletedRef.current) {
            classroomCompletedRef.current = true;
            void completeClassroomLesson(Number(classroomId), Number(lessonId))
                .then(() => {
                    setNotice("🎉 Chúc mừng bạn đã hoàn thành buổi học này trong lớp học!");
                })
                .catch((e) => console.warn("Lỗi lưu tiến độ buổi học:", e));
        }
    }, [isNonDeepMode, current, live, pendingCount, saveError, classroomId, lessonId]);

    if (loading) {
        return (
            <section
                aria-busy="true"
                aria-label="Đang tải phiên học flashcard"
                className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center px-4 py-8"
            >
                <div className="max-w-xl w-full space-y-6">
                    {/* Header bar Skeleton */}
                    <div className="flex items-center justify-between gap-4 animate-pulse">
                        <div className="h-8 w-24 rounded-xl bg-slate-200" />
                        <div className="h-4 w-32 rounded bg-slate-200" />
                        <div className="h-8 w-8 rounded-full bg-slate-200" />
                    </div>

                    {/* Progress Bar Skeleton */}
                    <div className="w-full h-2 rounded-full bg-slate-200 animate-pulse" />

                    {/* Flashcard Skeleton */}
                    <div className="w-full h-80 rounded-3xl bg-white border border-slate-200/90 shadow-sm p-8 flex flex-col items-center justify-center gap-4 animate-pulse">
                        <div className="h-5 w-14 rounded-full bg-slate-100" />
                        <div className="h-16 w-40 rounded-2xl bg-slate-200" />
                        <div className="h-4 w-24 rounded bg-slate-100" />
                        <div className="mt-8 h-4 w-44 rounded bg-slate-100" />
                    </div>

                    {/* Action Bar Skeleton */}
                    <div className="w-full h-12 rounded-2xl bg-slate-200 animate-pulse" />
                </div>
            </section>
        );
    }

    if (error || !data) {
        return (
            <section
                aria-live="polite"
                className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center gap-space-md px-gutter text-center"
            >
                <p className="text-rose-700 font-semibold">{error || "Không tìm thấy dữ liệu bộ thẻ."}</p>
                {returnTo ? (
                    <Link to={returnTo} className="text-blue-600 hover:underline font-medium">
                        ← Quay lại
                    </Link>
                ) : classroomId ? (
                    <Link to={`/classrooms/${classroomId}`} className="text-blue-600 hover:underline font-medium">
                        ← Về lớp học
                    </Link>
                ) : pathId ? (
                    <Link to={`/roadmap/${encodeURIComponent(pathId)}`} className="text-blue-600 hover:underline font-medium">
                        ← Về lộ trình
                    </Link>
                ) : (
                    <Link to="/decks" className="text-blue-600 hover:underline font-medium">
                        ← Về danh sách bộ thẻ
                    </Link>
                )}
            </section>
        );
    }

    const deck = data.deck;
    const session = data.session;
    const swipeSaved = !retrySwipe && swipeStorageKey != null &&
        swipeSaveStatus?.key === swipeStorageKey && swipeSaveStatus.saved;
    const swipeSaveLabel = !swipeStorageKey || retrySwipe ? "Lưu tạm" : swipeSaved ? "Đã lưu trên máy này" : "Chưa lưu";
    const swipeSaveMessage = !swipeStorageKey || retrySwipe
        ? "Kết quả vòng này được giữ trong phiên hiện tại."
        : swipeSaved
          ? "Bạn có thể mở lại vòng này trên cùng trình duyệt sau khi đăng nhập lại."
          : "Kết quả chưa được lưu trên trình duyệt.";
    const studyTitle = deck?.title || (sessionCard?.chapterTitle ? `Chương: ${sessionCard.chapterTitle}` : session ? "Lộ trình học tập" : "");
    const exitTo = returnTo || (classroomId
        ? `/classrooms/${classroomId}`
        : pathId
            ? `/roadmap/${encodeURIComponent(pathId)}`
            : `/decks/${deck?.id ?? deckId}`);
    const canUndo = isSwipeMode ? (swipeSession?.undo.length ?? 0) > 0 : (live?.undo.length ?? 0) > 0;
    const undoButton = (
        <button
            type="button"
            onClick={() => {
                if (isSwipeMode) undoSwipe();
                else void undoLast();
            }}
            disabled={!canUndo}
            aria-label={isSwipeMode ? "Hoàn tác thẻ vừa lướt" : "Hoàn tác lượt chấm vừa rồi"}
            title="Hoàn tác (Z)"
            className={iconButton}
        >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                undo
            </span>
        </button>
    );
    const tableResetButton = (
        <button
            type="button"
            onClick={handleResetTable}
            aria-label="Đặt lại bảng về mặc định"
            title="Đặt lại bảng về mặc định (tách cột, hiện lại tất cả, về thứ tự gốc)"
            className={iconButton}
        >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                restart_alt
            </span>
        </button>
    );
    const messages = (
        <>
            {saveError && (
                <p role="alert" className="text-error text-label-md text-center">
                    {saveError}
                </p>
            )}
            <p aria-live="polite" className="text-on-surface-variant text-label-md text-center empty:hidden">
                {notice}
            </p>
        </>
    );

    if (!current && !isNonDeepMode && live && live.size > 0 && pendingCount > 0) {
        return (
            <section className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 px-gutter text-center">
                <span className="material-symbols-outlined animate-spin text-blue-600 motion-reduce:animate-none" aria-hidden="true">sync</span>
                <p role="status" className="text-label-md font-semibold text-slate-800">Đang lưu kết quả học…</p>
            </section>
        );
    }

    if (!current && !isTableMode) {
        const fullDeck = Boolean(deck && !session && !range && !pathId && !classroomId);
        // Tổng kết vòng Lướt thẻ và học lại các từ chưa thuộc.
        if (isSwipeMode && swipeSession) {
            const swipeDoneAll = swipeSession.unknownIds.length === 0 && swipeSession.knownIds.length > 0;
            const swipeDuration = Math.max(0, swipeSession.lastAt - swipeSession.startedAt);
            return (
                <section className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center gap-space-md px-gutter py-space-lg text-center">
                    {swipeSession.size > 0 ? (
                        <HiyokoCelebration kind={selectStudyCelebration(
                            fullDeck && !retrySwipe && swipeSession.size === deck?.cards.length,
                            swipeSession.unknownIds.length,
                        )} />
                    ) : (
                        <div className="w-16 h-16 rounded-2xl border border-amber-200/80 bg-amber-50 text-amber-600 flex items-center justify-center shadow-xs mb-1">
                            <span className="material-symbols-outlined text-[36px]" aria-hidden="true">event_busy</span>
                        </div>
                    )}
                    <h1 className="font-headline-sm text-headline-sm font-bold text-slate-900">
                        {swipeSession.size === 0
                            ? "Không có thẻ nào để lướt"
                            : swipeDoneAll
                              ? "Xuất sắc! Bạn đã thuộc hết vòng này"
                              : `Hoàn thành vòng lướt ${swipeSession.round}`}
                    </h1>
                    <p className="text-slate-600 max-w-md">
                        {swipeSession.size === 0
                            ? "Bộ thẻ hiện chưa có từ vựng nào."
                            : swipeDoneAll
                              ? `Bạn đã đánh dấu thuộc tất cả ${swipeSession.knownIds.length} thẻ trong vòng này.`
                              : `Đã lướt xong ${swipeSession.size} thẻ · Còn ${swipeSession.unknownIds.length} từ chưa thuộc cần ôn lại.`}
                    </p>
                    {swipeSession.size > 0 ? (
                        <SwipeSummary
                            round={swipeSession.round}
                            durationMs={swipeDuration}
                            knownIds={swipeSession.knownIds}
                            unknownIds={swipeSession.unknownIds}
                            saveMessage={swipeSaveMessage}
                            cardsById={cardsById}
                            onRetryUnknown={retryUnknownSwipe}
                            onRestartAll={restartAllSwipe}
                            onSwitchToDeep={retrySwipe || deepLocked ? undefined : () => handleSwitchStudyMode("deep")}
                            onSwitchToTable={deepLocked && !retrySwipe ? () => handleSwitchStudyMode("table") : undefined}
                            exitAction={
                                <Link
                                    to={exitTo}
                                    className="w-full text-center px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-label-md font-semibold shadow-xs transition-all"
                                >
                                    {classroomId ? "Về lớp học" : pathId ? "Về lộ trình" : "Thoát"}
                                </Link>
                            }
                        />
                    ) : (
                        <Link
                            to={exitTo}
                            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-label-md font-semibold shadow-xs transition-all"
                        >
                            {classroomId ? "Về lớp học" : "Quay lại"}
                        </Link>
                    )}
                    <ShortcutHelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} studyMode="swipe" />
                </section>
            );
        }

        const size = live?.size ?? 0;
        // Phiên lộ trình rỗng ngay từ đầu: nói rõ vì sao (ngày nghỉ / chưa bắt đầu / không còn gì) thay vì "Xong 🎉".
        const emptySession = session && sessionReq && size === 0;
        const summary = live ? summarize(live.stats) : null;
        const summaryMessage = emptySession
            ? sessionEmptyMessage(sessionReq.kind, session.state)
            : session
              ? `Bạn đã học xong ${size} thẻ (${sessionCountsLabel(session.counts, cramCount)}).`
              : range && size > 0
                ? `Bạn đã học xong phần hôm nay (${size} thẻ).`
                : null;
        return (
            <section className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center gap-space-md px-gutter py-space-lg text-center">
                {live && summary && summary.total > 0 && !saveError ? (
                    <HiyokoCelebration kind={selectStudyCelebration(
                        fullDeck && size === deck?.cards.length,
                        Object.keys(live.stats.again).length,
                    )} />
                ) : (
                    <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-600 shadow-xs mb-1">
                        <span className="material-symbols-outlined text-[36px]" aria-hidden="true">
                            {saveError ? "cloud_off" : size === 0 ? "event_busy" : "task_alt"}
                        </span>
                    </div>
                )}
                <h1 className="font-headline-sm text-headline-sm font-bold text-slate-900">
                    {saveError
                        ? "Tiến độ chưa được lưu đầy đủ"
                        : emptySession
                          ? "Không có thẻ nào trong phiên này"
                          : size === 0
                            ? "Chưa có thẻ để học"
                            : sessionDoneHeading(sessionReq?.kind ?? null)}
                </h1>
                {summaryMessage && !saveError && <p className="text-slate-600 max-w-md">{summaryMessage}</p>}
                {summary && summary.total > 0 ? (
                    <StudySummary
                        summary={summary}
                        cardsById={cardsById}
                        onRetry={startRetrySwipe}
                        leftAction={
                            <div className="flex flex-col gap-3">
                                <Link to={exitTo} className="w-full text-center px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-label-md font-semibold shadow-xs hover:shadow transition-all">
                                    {classroomId ? "Về lớp học" : "Quay lại"}
                                </Link>
                                {swipeAllIds.length > 0 && (
                                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
                                        <button
                                            type="button"
                                            onClick={() => handleSwitchStudyMode("swipe")}
                                            className="text-center text-indigo-600 hover:text-indigo-800 hover:underline text-label-md font-medium cursor-pointer"
                                        >
                                            Lướt thẻ nhanh
                                        </button>
                                        <span className="text-slate-300" aria-hidden="true">•</span>
                                        <button
                                            type="button"
                                            onClick={() => handleSwitchStudyMode("table")}
                                            className="text-center text-indigo-600 hover:text-indigo-800 hover:underline text-label-md font-medium cursor-pointer"
                                        >
                                            Học dạng bảng
                                        </button>
                                    </div>
                                )}
                                {pathId && deck && (
                                    <Link to={`/decks/${deck.id}`} className="text-center text-blue-600 hover:text-blue-800 hover:underline text-label-md font-medium">
                                        Xem bộ thẻ
                                    </Link>
                                )}
                            </div>
                        }
                    >
                        {canUndo && (
                            <button
                                type="button"
                                onClick={() => void undoLast()}
                                className="inline-flex items-center gap-1.5 text-blue-600 hover:text-blue-800 hover:underline text-label-md font-medium"
                            >
                                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                                    undo
                                </span>
                                Hoàn tác lượt chấm cuối
                            </button>
                        )}
                        {messages}
                        <NextDeckSuggestion
                            currentDeckId={deck?.id}
                            preferredLevel={deck?.level}
                            fallbackReviews={data?.reviews}
                        />
                    </StudySummary>
                ) : (
                    <div className="w-full max-w-md flex flex-col gap-3 items-center">
                        {messages}
                        {size === 0 && deck?.id && !classroomId && deck.access !== "viewer" ? (
                            <>
                                <Link
                                    to={`/decks/${encodeURIComponent(deck.id)}/add-cards`}
                                    className="w-full text-center px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-white font-label-md font-semibold shadow-xs hover:shadow transition-all"
                                >
                                    + Thêm thẻ vào bộ này
                                </Link>
                                <Link
                                    to={exitTo}
                                    className="w-full text-center px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-label-md font-semibold transition-all"
                                >
                                    Quay lại bộ thẻ
                                </Link>
                            </>
                        ) : (
                            <Link to={exitTo} className="w-full text-center px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-white font-label-md font-semibold shadow-xs hover:shadow transition-all">
                                {classroomId ? "Về lớp học" : "Quay lại"}
                            </Link>
                        )}
                        {swipeAllIds.length > 0 && (
                            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
                                <button
                                    type="button"
                                    onClick={() => handleSwitchStudyMode("swipe")}
                                    className="text-indigo-600 hover:text-indigo-800 hover:underline text-label-md font-medium cursor-pointer"
                                >
                                    Lướt thẻ nhanh ({swipeAllIds.length} thẻ)
                                </button>
                                <span className="text-slate-300" aria-hidden="true">•</span>
                                <button
                                    type="button"
                                    onClick={() => handleSwitchStudyMode("table")}
                                    className="text-indigo-600 hover:text-indigo-800 hover:underline text-label-md font-medium cursor-pointer"
                                >
                                    Học dạng bảng
                                </button>
                            </div>
                        )}
                        {emptySession && (
                            <Link to="/" className="text-blue-600 hover:text-blue-800 hover:underline text-label-md font-medium">
                                Về Tổng quan
                            </Link>
                        )}
                    </div>
                )}
                <ShortcutHelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} />
            </section>
        );
    }

    const mode = current ? modeOf(current.id) : "due";
    // Nút "Viết": chỉ khi từ có chữ Hán; luyện chữ đầu tiên (nét mẫu / chấm điểm do lane sau nối).
    const kanji = current && hasCjkIdeograph(current.term) ? (extractKanji(current.term)[0] ?? null) : null;
    const counts = queueCounts(queue ?? [], modeOf, live?.stats ?? emptyStats());
    const audioGate = audioOnly && !listening;
    // Vuốt: thẻ nghiêng tối đa 8°, nhãn đậm dần tới ngưỡng
    const dx = swipe.dx;
    const swipeLabel = isSwipeMode ? (dx < 0 ? "Chưa thuộc" : "Thuộc rồi") : (dx < 0 ? "Lại" : "Tốt");
    const swipeStrength = Math.min(1, Math.abs(dx) / swipeThreshold(320));
    const startedAt = isSwipeMode ? swipeSession?.startedAt : live?.startedAt;

    return (
        // Toàn màn hình, không header/sidebar: tập trung khi học.
        <section className="min-h-screen bg-slate-50 text-slate-900 px-gutter py-space-lg overflow-x-hidden">
            <div className={`${isTableMode ? "max-w-5xl" : "max-w-2xl"} mx-auto flex flex-col gap-space-lg transition-[max-width] duration-200`}>
                <header className="flex flex-col gap-2 text-label-md text-on-surface-variant">
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                            <Link to={exitTo} className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium transition-colors shrink-0 text-xs sm:text-sm">
                                {classroomId ? "← Về lớp học" : pathId ? "← Về lộ trình" : "← Thoát"}
                            </Link>

                            {/* Vị trí 1: Tên bộ thẻ hiển thị trên Top Navigation Bar */}
                            {studyTitle && (
                                <>
                                    <span className="text-slate-300 select-none shrink-0" aria-hidden="true">|</span>
                                    <div
                                        className="flex items-center gap-1.5 min-w-0"
                                        title={`Bộ thẻ đang học: ${studyTitle}`}
                                    >
                                        <span className="material-symbols-outlined text-[18px] text-blue-600 shrink-0" aria-hidden="true">
                                            menu_book
                                        </span>
                                        <span className="font-bold text-slate-800 text-xs sm:text-sm truncate max-w-[130px] sm:max-w-[260px] md:max-w-[360px]">
                                            {studyTitle}
                                        </span>
                                        {cram && !isNonDeepMode && (
                                            <span className="hidden sm:inline-block shrink-0 px-1.5 py-0.2 rounded bg-purple-50 text-purple-700 text-[10px] font-bold border border-purple-200/80">
                                                Ôn nhanh
                                            </span>
                                        )}
                                    </div>
                                </>
                            )}

                            {/* Trạng thái lưu của chế độ học hiện tại. */}
                            {isTableMode ? (
                                <span
                                    className="hidden md:inline-flex items-center gap-1 text-xs text-indigo-700 font-medium px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200/70 transition-all shrink-0"
                                    title="Chế độ Dạng bảng chỉ lưu tạm trong phiên hiện tại, không thay đổi lịch ôn tập"
                                >
                                    <span className="material-symbols-outlined text-[13px] text-indigo-600" aria-hidden="true">
                                        table_chart
                                    </span>
                                    <span>Dạng bảng · Không lưu tiến độ</span>
                                </span>
                            ) : isSwipeMode ? (
                                <span
                                    className="hidden md:inline-flex items-center gap-1 text-xs text-indigo-700 font-medium px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200/70 transition-all shrink-0"
                                    title={swipeSaveMessage}
                                >
                                    <span className="material-symbols-outlined text-[13px] text-indigo-600" aria-hidden="true">
                                        swipe
                                    </span>
                                    <span>Lướt thẻ · {swipeSaveLabel}</span>
                                </span>
                            ) : pendingCount > 0 ? (
                                <span
                                    className="hidden md:inline-flex items-center gap-1 text-xs text-amber-700 font-medium px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 shadow-2xs transition-all shrink-0"
                                    title="Đang lưu tiến độ..."
                                >
                                    <span className="material-symbols-outlined text-[13px] animate-spin text-amber-600" aria-hidden="true">
                                        sync
                                    </span>
                                    <span>Đang lưu{pendingCount > 1 ? ` (${pendingCount})` : ""}</span>
                                </span>
                            ) : saveError ? (
                                <span className="hidden md:inline-flex items-center gap-1 text-xs text-rose-700 font-medium px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 shrink-0">
                                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">cloud_off</span>
                                    <span>Chưa lưu hết</span>
                                </span>
                            ) : (
                                <span
                                    className="hidden md:inline-flex items-center gap-1 text-xs text-emerald-700 font-medium px-2 py-0.5 rounded-full bg-emerald-50/80 border border-emerald-200/60 transition-all shrink-0"
                                    title="Đã lưu tiến độ học"
                                >
                                    <span className="material-symbols-outlined text-[13px] text-emerald-600" aria-hidden="true">
                                        cloud_done
                                    </span>
                                    <span>Đã lưu</span>
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-1.5">
                            {!isTableMode && startedAt !== undefined && <StudyTimer key={startedAt} startedAt={startedAt} />}
                            {isTableMode ? tableResetButton : undoButton}

                            {/* Nút Bật/tắt Xáo thẻ (S) */}
                            <button
                                type="button"
                                onClick={() => handleToggleShuffle()}
                                disabled={(isTableMode ? tableCards.length : (queue?.length ?? 0)) <= 1}
                                aria-label={isShuffled ? "Tắt xáo trộn (về thứ tự ban đầu) (S)" : "Xáo trộn thứ tự thẻ (S)"}
                                title={isShuffled ? "Đang xáo thẻ · Nhấn S để về thứ tự ban đầu" : "Xáo thẻ (S)"}
                                className={`p-2 rounded-full transition-colors cursor-pointer ${
                                    isShuffled
                                        ? "bg-blue-100 text-blue-700 hover:bg-blue-200"
                                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                                } disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed`}
                            >
                                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                                    shuffle
                                </span>
                            </button>

                            {/* Menu tùy chọn ba chấm (...) */}
                            <div className="relative" ref={optionsMenuRef}>
                                <button
                                    ref={optionsButtonRef}
                                    type="button"
                                    onClick={() => setOptionsMenuOpen((v) => !v)}
                                    aria-expanded={optionsMenuOpen}
                                    aria-haspopup="true"
                                    aria-label="Tùy chọn học tập"
                                    title="Tùy chọn học tập (...)"
                                    className={`p-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer ${
                                        optionsMenuOpen ? "bg-slate-200 text-slate-900" : ""
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                                        more_horiz
                                    </span>
                                </button>

                                {optionsMenuOpen && (
                                    <div className="absolute right-0 top-full mt-1.5 w-80 max-w-[90vw] p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xl z-30 text-slate-800 space-y-3.5 animate-reveal">
                                        {/* CẤP CAO: Chế độ học (Học sâu | Lướt thẻ | Dạng bảng) */}
                                        <div hidden={Boolean(retrySwipe) || deepLocked}>
                                            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                                                Chế độ học:
                                            </span>
                                            <div role="group" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/60 text-xs">
                                                <button
                                                    type="button"
                                                    onClick={() => handleSwitchStudyMode("deep")}
                                                    className={`py-1.5 px-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
                                                        studyMode === "deep"
                                                            ? "bg-white text-blue-700 shadow-xs"
                                                            : "text-slate-600 hover:text-slate-900"
                                                    }`}
                                                    title="Ôn tập theo lịch ghi nhớ thông minh"
                                                >
                                                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                                        psychology
                                                    </span>
                                                    <span>Học sâu</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleSwitchStudyMode("swipe")}
                                                    className={`py-1.5 px-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
                                                        studyMode === "swipe"
                                                            ? "bg-white text-blue-700 shadow-xs"
                                                            : "text-slate-600 hover:text-slate-900"
                                                    }`}
                                                    title="Lướt thẻ nhanh (không lưu lịch ôn)"
                                                >
                                                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                                        swipe
                                                    </span>
                                                    <span>Lướt thẻ</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleSwitchStudyMode("table")}
                                                    className={`py-1.5 px-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
                                                        studyMode === "table"
                                                            ? "bg-white text-blue-700 shadow-xs"
                                                            : "text-slate-600 hover:text-slate-900"
                                                    }`}
                                                    title="Học dạng bảng 4 cột (không lưu lịch ôn)"
                                                >
                                                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                                        table_chart
                                                    </span>
                                                    <span>Dạng bảng</span>
                                                </button>
                                            </div>
                                        </div>

                                        {/* TẦNG 1: Hình thức (Đọc / Nghe) — Ẩn khi chọn Lướt thẻ hoặc Dạng bảng vì mặc định dùng Đọc */}
                                        {canSpeak && !isNonDeepMode && (
                                            <div>
                                                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                                                    Hình thức:
                                                </span>
                                                <div role="group" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/60 text-xs">
                                                    {(["read", "audio"] as const).map((m) => {
                                                        const active = m === "audio" ? audioOnly : !audioOnly;
                                                        return (
                                                            <button
                                                                key={m}
                                                                type="button"
                                                                onClick={() => setAudioMode(m === "audio")}
                                                                className={`py-1.5 px-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                                                    active
                                                                        ? "bg-white text-blue-700 shadow-xs"
                                                                        : "text-slate-600 hover:text-slate-900"
                                                                }`}
                                                            >
                                                                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                                                    {m === "audio" ? "headphones" : "visibility"}
                                                                </span>
                                                                {AUDIO_MODE_LABELS[m]}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}

                                        {/* TẦNG 2: Mặt trước thẻ (Đọc: Kanji, Hira, Định nghĩa | Nghe: chỉ có Kanji) */}
                                        {!isTableMode && (
                                            <div>
                                                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                                                    Mặt trước thẻ:
                                                </span>
                                                {audioOnly ? (
                                                    <div className="p-1 rounded-xl bg-slate-100 border border-slate-200/60 text-xs">
                                                        <div className="py-1.5 px-3 rounded-lg font-semibold text-center bg-white text-blue-700 shadow-xs flex items-center justify-center gap-1.5">
                                                            <span>Kanji</span>
                                                            <span className="text-[10px] text-slate-400 font-normal font-sans">(ẩn chữ, luyện nghe)</span>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div role="group" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/60 text-xs">
                                                        {(["term", "reading", "meaning"] as const).map((side) => {
                                                            const active = frontSide === side;
                                                            return (
                                                                <button
                                                                    key={side}
                                                                    type="button"
                                                                    onClick={() => handleFrontSideChange(side)}
                                                                    className={`py-1.5 px-1.5 rounded-lg font-semibold text-center transition-all cursor-pointer truncate ${
                                                                        active
                                                                            ? "bg-white text-blue-700 shadow-xs"
                                                                            : "text-slate-600 hover:text-slate-900"
                                                                    }`}
                                                                    title={FRONT_SIDE_LABELS[side]}
                                                                >
                                                                    {side === "reading" ? "Hiragana" : FRONT_SIDE_LABELS[side]}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* TẦNG 3: Cách hiển thị khi lật thẻ - CHỈ ÁP DỤNG VÀ HIỂN THỊ Ở CHẾ ĐỘ ĐỌC */}
                                        {!isTableMode && !audioOnly && (
                                            <div className="animate-reveal">
                                                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                                                    Cách hiển thị khi lật:
                                                </span>
                                                <div role="group" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/60 text-xs">
                                                    {(["expand", "flip"] as const).map((m) => {
                                                        const active = flipMode === m;
                                                        return (
                                                            <button
                                                                key={m}
                                                                type="button"
                                                                onClick={() => handleFlipModeChange(m)}
                                                                className={`py-1.5 px-2 rounded-lg font-semibold text-center transition-all cursor-pointer ${
                                                                    active
                                                                        ? "bg-white text-blue-700 shadow-xs"
                                                                        : "text-slate-600 hover:text-slate-900"
                                                                }`}
                                                            >
                                                                {FLIP_MODE_LABELS[m]}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}

                                        {/* TẦNG 4: Kiểu hiển thị cách đọc - CHỈ HIỆN KHI CHỌN KANJI VÀ Ở CHẾ ĐỘ ĐỌC + HIỆN CẢ 2 MẶT */}
                                        {!isTableMode && !audioOnly && frontSide === "term" && flipMode === "expand" && (
                                            <div className="animate-reveal">
                                                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                                                    Kiểu hiển thị cách đọc:
                                                </span>
                                                <div role="group" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/60 text-xs">
                                                    {[
                                                        { id: "ruby", label: "Trên đầu chữ" },
                                                        { id: "stacked", label: "Cùng định nghĩa" },
                                                    ].map((item) => {
                                                        const active = furiganaStyle === item.id;
                                                        return (
                                                            <button
                                                                key={item.id}
                                                                type="button"
                                                                onClick={() => handleFuriganaStyleChange(item.id as FuriganaStyle)}
                                                                className={`py-1.5 px-2 rounded-lg font-semibold text-center transition-all cursor-pointer ${
                                                                    active
                                                                        ? "bg-white text-blue-700 shadow-xs"
                                                                        : "text-slate-600 hover:text-slate-900"
                                                                }`}
                                                            >
                                                                {item.label}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}

                                        {/* Tùy chọn căn lề nội dung thẻ */}
                                        <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                                            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                                Căn lề nội dung thẻ:
                                            </span>
                                            <div role="group" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/60 text-xs">
                                                {[
                                                    { value: "center" as const, label: "Căn giữa", icon: "format_align_center" },
                                                    { value: "left" as const, label: "Căn trái", icon: "format_align_left" },
                                                ].map((opt) => (
                                                    <button
                                                        key={opt.value}
                                                        type="button"
                                                        onClick={() => handleTextAlignChange(opt.value)}
                                                        className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg font-medium transition-all cursor-pointer ${
                                                            textAlign === opt.value
                                                                ? "bg-white text-blue-600 font-semibold shadow-xs"
                                                                : "text-slate-600 hover:text-slate-900"
                                                        }`}
                                                    >
                                                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                                            {opt.icon}
                                                        </span>
                                                        {opt.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {/* 3. Tùy chọn giọng đọc */}
                                        {canSpeak && !isTableMode && (
                                            <div className="pt-2.5 border-t border-slate-100 space-y-2">
                                                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                                    Cài đặt giọng đọc:
                                                </span>
                                                <label className="flex items-center justify-between gap-2 cursor-pointer text-xs select-none hover:text-slate-900">
                                                    <span className="text-slate-700">Đọc Furigana trước khi lật</span>
                                                    <input
                                                        type="checkbox"
                                                        checked={speakReading}
                                                        onChange={(e) => handleToggleSpeakReading(e.target.checked)}
                                                        className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                                                    />
                                                </label>
                                                <label className="flex items-center justify-between gap-2 cursor-pointer text-xs select-none hover:text-slate-900">
                                                    <span className="text-slate-700">Đọc nghĩa & ví dụ khi lật</span>
                                                    <input
                                                        type="checkbox"
                                                        checked={speakMeaning}
                                                        onChange={(e) => handleToggleSpeakMeaning(e.target.checked)}
                                                        className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                                                    />
                                                </label>
                                            </div>
                                        )}

                                        {/* Tùy chọn xáo thẻ */}
                                        <div className="pt-2.5 border-t border-slate-100 space-y-2">
                                            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                                Thứ tự học thẻ:
                                            </span>
                                            <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100/80 border border-slate-200/80 cursor-pointer transition-colors text-xs select-none">
                                                <div className="flex items-center gap-2.5">
                                                    <span
                                                        className={`material-symbols-outlined text-[19px] ${
                                                            isShuffled ? "text-blue-600" : "text-slate-400"
                                                        }`}
                                                        aria-hidden="true"
                                                    >
                                                        shuffle
                                                    </span>
                                                    <div>
                                                        <span className="font-semibold text-slate-800 block">
                                                            Xáo trộn thứ tự thẻ
                                                        </span>
                                                        <span className="text-[11px] text-slate-500 block">
                                                            {isShuffled
                                                                ? "Bỏ tick để về thứ tự ban đầu (S)"
                                                                : "Tick để xáo ngẫu nhiên (S)"}
                                                        </span>
                                                    </div>
                                                </div>
                                                <input
                                                    type="checkbox"
                                                    checked={isShuffled}
                                                    onChange={(e) => handleToggleShuffle(e.target.checked)}
                                                    className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                                                />
                                            </label>

                                            {isShuffled && (isTableMode ? tableCards.length : (queue?.length ?? 0)) > 1 && (
                                                <button
                                                    type="button"
                                                    onClick={handleReshuffle}
                                                    className="w-full py-1.5 px-3 rounded-lg text-xs font-medium text-blue-700 bg-blue-50/70 hover:bg-blue-100/80 border border-blue-200/60 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                                                    title="Đổi sang một thứ tự ngẫu nhiên khác cho các thẻ còn lại"
                                                >
                                                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                                        autorenew
                                                    </span>
                                                    <span>Đổi sang thứ tự xáo khác</span>
                                                </button>
                                            )}
                                        </div>

                                        {/* 4. Xem phím tắt */}
                                        <div className="pt-2 border-t border-slate-100">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setOptionsMenuOpen(false);
                                                    setHelpOpen(true);
                                                }}
                                                className="w-full py-1.5 px-2 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-between cursor-pointer transition-colors"
                                            >
                                                <span className="flex items-center gap-1.5">
                                                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                                        keyboard
                                                    </span>
                                                    <span>Phím tắt khi học</span>
                                                </span>
                                                <kbd className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-mono text-[10px]">?</kbd>
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                    {!isTableMode && (
                        isSwipeMode && swipeSession ? (
                            <StudyProgress
                                done={swipeSession.size - swipeSession.ids.length}
                                size={swipeSession.size}
                                counts={counts}
                                swipeCounts={{
                                    round: swipeSession.round,
                                    known: swipeSession.knownIds.length,
                                    unknown: swipeSession.unknownIds.length,
                                }}
                            />
                        ) : (
                            <StudyProgress done={(live?.size ?? 0) - (queue?.length ?? 0)} size={live?.size ?? 0} counts={counts} />
                        )
                    )}
                    {deepLocked && !retrySwipe && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <div role="group" aria-label="Chế độ ôn tập" className="inline-flex gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
                                {(["swipe", "table"] as const).map((mode) => (
                                    <button
                                        key={mode}
                                        type="button"
                                        aria-pressed={studyMode === mode}
                                        onClick={() => handleSwitchStudyMode(mode)}
                                        className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                                            studyMode === mode ? "bg-white text-blue-700 shadow-xs" : "text-slate-600 hover:bg-slate-200"
                                        }`}
                                    >
                                        {mode === "swipe" ? "Lướt thẻ" : "Dạng bảng"}
                                    </button>
                                ))}
                            </div>
                            <span className="text-xs text-slate-500">Học sâu mở lại khi có thẻ mới hoặc đến hạn.</span>
                        </div>
                    )}
                    {!isNonDeepMode && (session || live?.resumed) && (
                        <p className="flex flex-wrap gap-x-2 text-label-sm text-slate-500">
                            {/* Phiên lộ trình: "Ôn 5 · Nợ 3 · Mới 10 (· Luyện n)" của cả phiên */}
                            {session && sessionReq && (
                                <span>
                                    {SESSION_KIND_LABELS[sessionReq.kind]}
                                    {session.dayIndex > 0 && session.state !== "before" && ` · Ngày ${session.dayIndex}`} ·{" "}
                                    {sessionCountsLabel(session.counts, cramCount)}
                                </span>
                            )}
                            {live?.resumed && (
                                <span>
                                    Đang tiếp tục phiên dở ·{" "}
                                    <button type="button" onClick={restart} className="text-blue-600 hover:underline font-medium">
                                        Bắt đầu lại
                                    </button>
                                </span>
                            )}
                        </p>
                    )}
                </header>

                {isTableMode ? (
                    <>
                        {messages}
                        <StudyTableView
                            key={`${fetchKey}:${tableResetKey}`}
                            cards={tableCards}
                            isShuffled={isShuffled}
                            shuffledIds={tableShuffledIds}
                            shuffleVersion={tableShuffleVersion}
                            textAlign={textAlign}
                            canSpeak={canSpeak}
                            onSpeakCard={handleSpeakCardInTable}
                            onToggleShuffle={handleToggleShuffle}
                            onReshuffle={handleReshuffle}
                            onClearShuffleForSort={() => {
                                setIsShuffled(false);
                                setTableShuffledIds(null);
                            }}
                        />
                    </>
                ) : current ? (
                    <>
                <div
                    {...swipe.handlers}
                    // Chạm / bấm vào thẻ để lật qua lại hai mặt (§3.1); nút "Hiện đáp án" vẫn là điều khiển chính cho bàn phím /
                    // trình đọc màn hình. Bỏ qua click ngay sau khi vuốt và khi đang bôi đen chữ trên thẻ (để copy/dịch bằng extension).
                    onClick={() => {
                        if (swipe.consumeDrag() || audioGate) return;
                        if (window.getSelection()?.toString().trim()) return;
                        toggleReveal();
                    }}
                    style={dx ? { transform: `translateX(${dx}px) rotate(${Math.max(-8, Math.min(8, dx / 20))}deg)` } : undefined}
                    className={`relative p-6 md:p-8 rounded-2xl bg-white border border-slate-200/90 shadow-sm hover:shadow-md transition-shadow text-center touch-pan-y min-h-[400px] md:min-h-[440px] flex flex-col ${
                        audioGate ? "" : "cursor-pointer"
                    } ${dx ? "" : "transition-transform duration-200 motion-reduce:transition-none"}`}
                >
                    {dx !== 0 && (
                        <span
                            aria-hidden="true"
                            style={{ opacity: swipeStrength }}
                            className={`absolute top-4 ${
                                dx < 0 ? "right-4 bg-rose-600" : isSwipeMode ? "left-4 bg-emerald-600" : "left-4 bg-blue-600"
                            } px-3.5 py-1.5 rounded-full text-white font-label-md font-bold shadow-md z-10`}
                        >
                            {swipeLabel}
                        </span>
                    )}

                    {/* Header của thẻ: Bên trái là Badge chế độ & Chương; Bên phải là Toolbar công cụ phụ */}
                    <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-label-sm">
                            {isSwipeMode ? (
                                <span className="px-2.5 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                                    Lướt thẻ
                                </span>
                            ) : (
                                <span className={`px-2.5 py-0.5 rounded-full font-semibold ${MODE_CLASS[mode]}`}>
                                    {SESSION_MODE_LABELS[mode]}
                                </span>
                            )}
                            {sessionCard?.chapterTitle && (
                                <span className="text-slate-500 truncate max-w-[180px] md:max-w-xs text-xs" title={sessionCard.chapterTitle}>
                                    {sessionCard.chapterTitle}
                                </span>
                            )}
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium border border-slate-200/70">
                                {!audioOnly && flipMode === "flip"
                                    ? revealed
                                        ? "Mặt sau · Đáp án"
                                        : `Mặt trước · ${FRONT_SIDE_LABELS[frontSide]}`
                                    : `${FRONT_SIDE_LABELS[frontSide]} ra trước`}
                            </span>
                        </div>

                        {/* Toolbar công cụ phụ (Loa, Từ điển, Mic, Viết): Đặt gọn gàng ở góc trên, click không lật thẻ */}
                        <div
                            className="inline-flex items-center gap-0.5 p-1 rounded-full bg-slate-50 border border-slate-200/80 shadow-xs"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {canEditCurrent && currentDeckId && (
                                <button
                                    type="button"
                                    onClick={openCurrentCardEditor}
                                    aria-label="Sửa thẻ"
                                    aria-keyshortcuts="E"
                                    title="Sửa nội dung thẻ (E)"
                                    className={iconButton}
                                >
                                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">edit</span>
                                </button>
                            )}
                            {canSpeak && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        speakItems(
                                            cardSpeechItems(current.term, current.reading, revealed && speakMeaning ? current.meaning : null, {
                                                speakReading,
                                                speakMeaning,
                                                includeExamples: true,
                                            })
                                        );
                                    }}
                                    aria-label={audioOnly ? "Nghe lại" : `Phát âm ${current.term}`}
                                    title={audioOnly ? "Nghe lại (R)" : "Nghe phát âm"}
                                    className={iconButton}
                                >
                                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                                        volume_up
                                    </span>
                                </button>
                            )}
                            <StudyDictButton term={current.term} className={iconButton} />
                            <button
                                type="button"
                                onClick={() => setPractice("speak")}
                                aria-label={`Luyện phát âm ${current.term}`}
                                title="Luyện phát âm"
                                className={iconButton}
                            >
                                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                                    mic
                                </span>
                            </button>
                            {kanji && (
                                <button
                                    type="button"
                                    onClick={() => setPractice("write")}
                                    aria-label={`Viết chữ ${kanji}`}
                                    title="Viết"
                                    className={iconButton}
                                >
                                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                                        draw
                                    </span>
                                </button>
                            )}
                            {/* Nút chuyển đổi nhanh căn lề giữa / trái */}
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleTextAlignChange(textAlign === "center" ? "left" : "center");
                                }}
                                aria-label={`Đổi căn lề: đang ${textAlign === "center" ? "căn giữa" : "căn trái"}`}
                                title={
                                    textAlign === "center"
                                        ? "Đang căn giữa. Bấm để chuyển sang căn trái (dễ đọc ngữ pháp / câu dài)"
                                        : "Đang căn trái. Bấm để chuyển về căn giữa (phù hợp học từ vựng)"
                                }
                                className={iconButton}
                            >
                                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                                    {textAlign === "center" ? "format_align_center" : "format_align_left"}
                                </span>
                            </button>
                        </div>
                    </div>

                    {!audioOnly && flipMode === "flip" ? (
                        /* CHẾ ĐỘ LẬT THẺ (QUIZLET): Chỉ áp dụng cho chế độ Đọc - Một mặt duy nhất tại một thời điểm, lật 3D */
                        <div
                            key={revealed ? "quizlet-back" : "quizlet-front"}
                            className="flex-1 flex flex-col items-center justify-center py-6 px-4 w-full animate-cardFlip min-h-[300px]"
                        >
                            {!revealed ? (
                                /* MẶT TRƯỚC (QUIZLET) */
                                <div className="flex flex-col items-center justify-center gap-3 w-full">
                                    {frontSide === "reading" ? (
                                        <div className="flex flex-col items-center gap-2">
                                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 px-2.5 py-0.5 rounded-full">
                                                Cách đọc (Hiragana)
                                            </span>
                                            <div lang="ja" className="text-4xl md:text-5xl font-bold font-japanese text-slate-800 leading-snug">
                                                {current.reading || current.term}
                                            </div>
                                        </div>
                                    ) : frontSide === "meaning" ? (
                                        <div className="flex flex-col items-center gap-2 max-w-lg">
                                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 px-2.5 py-0.5 rounded-full">
                                                Định nghĩa
                                            </span>
                                            <div className={`text-body-md md:text-base font-normal text-slate-800 leading-relaxed whitespace-pre-line max-w-xl mx-auto ${textAlign === "left" ? "text-left" : "text-center"}`}>
                                                {current.meaning}
                                            </div>
                                        </div>
                                    ) : (
                                        <div lang="ja" className="text-4xl md:text-6xl font-bold tracking-tight text-slate-900 leading-snug font-japanese inline-flex items-center justify-center flex-wrap gap-2">
                                            <span>{splitTermPos(current.term).cleanTerm}</span>
                                            {splitTermPos(current.term).tag && (
                                                <span className="text-xs md:text-sm font-sans font-semibold text-slate-500 bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 rounded-full align-middle tracking-normal">
                                                    {splitTermPos(current.term).tag}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                    <div className="mt-8 text-xs text-slate-400 flex items-center justify-center gap-1.5 font-medium">
                                        <span className="material-symbols-outlined text-[16px]">touch_app</span>
                                        <span>Bấm vào thẻ hoặc nhấn <kbd className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] border border-slate-200">Space</kbd> để lật mặt sau</span>
                                    </div>
                                </div>
                            ) : (
                                /* MẶT SAU (QUIZLET) - HOÀN TOÀN KHÔNG HIỂN THỊ MẶT TRƯỚC */
                                <div className="flex flex-col items-center justify-center gap-3 w-full">
                                    {frontSide === "reading" ? (
                                        <div className="flex flex-col items-center gap-2.5 w-full">
                                            <div lang="ja" className="text-3xl md:text-4xl font-japanese font-bold text-slate-900 inline-flex items-center justify-center flex-wrap gap-2">
                                                <span>{splitTermPos(current.term).cleanTerm}</span>
                                                {splitTermPos(current.term).tag && (
                                                    <span className="text-xs md:text-sm font-sans font-semibold text-slate-500 bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 rounded-full align-middle tracking-normal">
                                                        {splitTermPos(current.term).tag}
                                                    </span>
                                                )}
                                            </div>
                                            <div className={`text-body-md md:text-base font-normal text-slate-800 leading-relaxed whitespace-pre-line max-w-xl mx-auto ${textAlign === "left" ? "text-left" : "text-center"}`}>
                                                {current.meaning}
                                            </div>
                                        </div>
                                    ) : frontSide === "meaning" ? (
                                        <div className="flex flex-col items-center gap-3">
                                            <div lang="ja" className="text-3xl md:text-5xl font-japanese font-bold text-slate-900">
                                                <Ruby
                                                    term={current.term}
                                                    reading={current.reading ?? undefined}
                                                    segments={current.readingSegments}
                                                    style="ruby"
                                                />
                                            </div>
                                        </div>
                                    ) : (
                                        /* Mặt trước là Kanji -> Mặt sau chỉ hiện Cách đọc + Định nghĩa (không hiện Kanji); nếu là Katakana thì giữ nguyên Katakana */
                                        <div className="flex flex-col items-center gap-2.5 w-full">
                                            {displayCardReading(current.term, current.reading) && (
                                                <div lang="ja" className="text-2xl md:text-3xl font-japanese font-bold text-blue-700 tracking-wide">
                                                    {displayCardReading(current.term, current.reading)}
                                                </div>
                                            )}
                                            <div className={`text-body-md md:text-base font-normal text-slate-800 leading-relaxed whitespace-pre-line max-w-xl mx-auto ${textAlign === "left" ? "text-left" : "text-center"}`}>
                                                {current.meaning}
                                            </div>
                                        </div>
                                    )}
                                    <div className="mt-6 text-xs text-slate-400 flex items-center justify-center gap-1.5 font-medium">
                                        <span className="material-symbols-outlined text-[16px]">touch_app</span>
                                        <span>Bấm vào thẻ hoặc nhấn <kbd className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] border border-slate-200">Space</kbd> để lật lại mặt trước</span>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        /* CHẾ ĐỘ HIỆN CẢ HAI MẶT (EXPAND) */
                        <>
                            {/* Nửa trên thẻ: Thuật ngữ / Chữ Kanji - Cố định không gian, không dùng my-auto để vị trí đứng yên tuyệt đối khi lật thẻ */}
                            <div className="flex-1 flex flex-col items-center justify-center py-4 min-h-[140px] md:min-h-[160px]">
                                {audioGate ? (
                                    <div className="flex flex-col items-center gap-3 py-4">
                                        <button
                                            type="button"
                                            autoFocus
                                            onClick={() => setListening(true)}
                                            className="inline-flex items-center gap-2 px-6 py-3 min-h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-label-md font-semibold shadow-sm hover:shadow transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                                        >
                                            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                                                headphones
                                            </span>
                                            Bắt đầu nghe
                                        </button>
                                        <p className="text-label-sm text-slate-500 max-w-sm">
                                            Chế độ chỉ nghe: chữ được ẩn, từ tự đọc khi hiện thẻ. Bấm để trình duyệt cho phép phát âm.
                                        </p>
                                    </div>
                                ) : shouldHideTerm(audioOnly, revealed) ? (
                                    <div className="flex flex-col items-center gap-2 text-slate-500 min-h-24 justify-center">
                                        <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 mb-1">
                                            <span aria-hidden="true" className="material-symbols-outlined text-[32px]">
                                                headphones
                                            </span>
                                        </div>
                                        <span className="sr-only">Chữ đang ẩn, từ đang được đọc</span>
                                        <p className="text-label-md text-slate-600">
                                            Nhấn <kbd className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-mono text-xs">R</kbd> để nghe lại /{" "}
                                            <kbd className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-mono text-xs">Space</kbd> để lật
                                        </p>
                                    </div>
                                ) : revealed ? (
                                    frontSide === "reading" ? (
                                        <div lang="ja" className="text-4xl md:text-5xl font-bold tracking-tight text-slate-900 leading-snug font-japanese inline-flex items-center justify-center flex-wrap gap-1.5">
                                            <span>{splitTermPos(current.term).cleanTerm}</span>
                                            {splitTermPos(current.term).tag && (
                                                <span className="text-xs md:text-sm font-sans font-semibold text-slate-500 bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 rounded-full align-middle tracking-normal">
                                                    {splitTermPos(current.term).tag}
                                                </span>
                                            )}
                                        </div>
                                    ) : frontSide === "meaning" ? (
                                        <div lang="ja" className="text-4xl md:text-5xl font-bold tracking-tight text-slate-900 leading-snug font-japanese">
                                            <Ruby
                                                term={current.term}
                                                reading={current.reading ?? undefined}
                                                segments={current.readingSegments}
                                                style="ruby"
                                            />
                                        </div>
                                    ) : furiganaStyle === "stacked" ? (
                                        <Ruby
                                            term={current.term}
                                            reading={current.reading ?? undefined}
                                            segments={current.readingSegments}
                                            style="stacked"
                                        />
                                    ) : (
                                        <div lang="ja" className="text-4xl md:text-5xl font-bold tracking-tight text-slate-900 leading-snug font-japanese">
                                            <Ruby
                                                term={current.term}
                                                reading={current.reading ?? undefined}
                                                segments={current.readingSegments}
                                                style="ruby"
                                            />
                                        </div>
                                    )
                                ) : frontSide === "meaning" ? (
                                    <div className="flex flex-col items-center justify-center gap-2 py-2 px-4">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 px-2.5 py-0.5 rounded-full">
                                            Định nghĩa / Nghĩa tiếng Việt
                                        </span>
                                        <div className="text-body-md md:text-base font-normal text-slate-800 leading-relaxed max-w-lg mx-auto whitespace-pre-line">
                                            {current.meaning}
                                        </div>
                                    </div>
                                ) : frontSide === "reading" ? (
                                    <div className="flex flex-col items-center justify-center gap-2 py-2">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 px-2.5 py-0.5 rounded-full">
                                            Cách đọc (Furigana / Hiragana)
                                        </span>
                                        <div lang="ja" className="text-3xl md:text-4xl font-bold font-japanese text-slate-800 leading-snug">
                                            {current.reading || current.term}
                                        </div>
                                        <p className="text-xs text-slate-400 italic">
                                            (Lật thẻ để xem chữ Kanji và định nghĩa)
                                        </p>
                                    </div>
                                ) : (
                                    <div lang="ja" className="text-4xl md:text-5xl font-bold tracking-tight text-slate-900 leading-snug font-japanese inline-flex items-center justify-center flex-wrap gap-1.5">
                                        <span>{splitTermPos(current.term).cleanTerm}</span>
                                        {splitTermPos(current.term).tag && (
                                            <span className="text-xs md:text-sm font-sans font-semibold text-slate-500 bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 rounded-full align-middle tracking-normal">
                                                {splitTermPos(current.term).tag}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Đường kẻ phân cách cố định giữa 2 nửa */}
                            <div className="w-full border-t border-slate-100 shrink-0" />

                            {/* Nửa dưới thẻ: Khi chưa lật thì hiện CTA 'Hiện đáp án'; khi lật thì hiện Nghĩa & Cách đọc - Vị trí cố định, animate-fadeIn êm ái */}
                            <div aria-live="polite" className="flex-1 flex flex-col items-center justify-center py-4 min-h-[160px] md:min-h-[190px] w-full">
                                {revealed ? (
                                    <div className="w-full text-center animate-fadeIn motion-reduce:animate-none px-4">
                                        {frontSide === "term" && furiganaStyle === "stacked" && displayCardReading(current.term, current.reading) ? (
                                            <div className="space-y-2">
                                                <div lang="ja" className="text-xl md:text-2xl font-japanese font-bold text-blue-700 tracking-wide">
                                                    {displayCardReading(current.term, current.reading)}
                                                </div>
                                                <div className={`text-body-md md:text-base font-normal text-slate-800 leading-relaxed whitespace-pre-line max-w-xl mx-auto ${textAlign === "left" ? "text-left" : "text-center"}`}>
                                                    {current.meaning}
                                                </div>
                                            </div>
                                        ) : (
                                            <div className={`text-body-md md:text-base font-normal text-slate-800 leading-relaxed whitespace-pre-line max-w-xl mx-auto ${textAlign === "left" ? "text-left" : "text-center"}`}>
                                                {current.meaning}
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            reveal();
                                        }}
                                        className="px-6 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-label-md font-semibold border border-slate-200/80 shadow-xs hover:shadow transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 inline-flex items-center gap-2 cursor-pointer"
                                    >
                                        <span>Hiện đáp án</span>
                                        <kbd className="text-xs px-1.5 py-0.5 rounded bg-white text-slate-700 font-mono shadow-2xs border border-slate-200">Space</kbd>
                                    </button>
                                )}
                            </div>
                        </>
                    )}
                </div>

                {messages}

                {isSwipeMode ? (
                    <div className="grid grid-cols-2 sm:grid-cols-[1fr_auto_1fr] gap-2.5 items-stretch">
                        <button
                            type="button"
                            onClick={() => markSwipe("unknown")}
                            className="py-3 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-label-md font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 transition-all shadow-xs hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2 min-h-[60px] cursor-pointer"
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                                arrow_back
                            </span>
                            <span>Chưa thuộc</span>
                            <kbd className="text-[11px] px-1.5 py-0.5 rounded bg-white text-rose-700 font-mono border border-rose-200">
                                1 / ←
                            </kbd>
                        </button>

                        <button
                            type="button"
                            onClick={toggleReveal}
                            className="hidden sm:inline-flex py-3 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-label-md font-semibold transition-all shadow-xs items-center justify-center gap-1.5 cursor-pointer"
                            title="Lật thẻ để xem nghĩa (Space / ↑ / ↓)"
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                                flip
                            </span>
                            <span>Lật thẻ</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => markSwipe("known")}
                            className="py-3 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-label-md font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-all shadow-xs hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2 min-h-[60px] cursor-pointer"
                        >
                            <kbd className="text-[11px] px-1.5 py-0.5 rounded bg-white text-emerald-700 font-mono border border-emerald-200">
                                2 / →
                            </kbd>
                            <span>Thuộc rồi</span>
                            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                                arrow_forward
                            </span>
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-4 gap-2.5">
                        {GRADES.map((g) => {
                            const interval = current ? estimateNextInterval(effectiveReviewOf(current.id), g.grade) : null;
                            return (
                                <button
                                    key={g.grade}
                                    type="button"
                                    disabled={!hasFlipped}
                                    title={!hasFlipped ? "Lật thẻ ít nhất 1 lần để chấm điểm" : undefined}
                                    onClick={() => void grade(g.grade)}
                                    className={`py-2.5 px-1.5 rounded-xl font-label-md font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 transition-all shadow-xs flex flex-col items-center justify-center gap-1 min-h-[68px] ${
                                        hasFlipped
                                            ? "hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                                            : "opacity-45 cursor-not-allowed"
                                    } ${g.buttonClassName}`}
                                >
                                    <span className="text-base font-bold leading-tight">{g.label}</span>
                                    {interval && (
                                        <span className="text-xs font-semibold opacity-90 leading-tight">
                                            {interval.text}
                                        </span>
                                    )}
                                    <kbd className={`text-[11px] px-1.5 py-0.2 rounded font-mono font-medium ${g.kbdClassName}`}>{g.key}</kbd>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Gợi ý phím tắt: chỉ máy có chuột (điện thoại xem trong bảng khi bấm nút bàn phím) */}
                <p className="hidden [@media(hover:hover)]:block text-center text-label-sm text-slate-500">
                    Nhấn <kbd className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-mono text-xs">?</kbd> để xem phím tắt
                </p>
                    </>
                ) : null}
            </div>

            <CardModal
                isOpen={editingCard !== null}
                initialCard={editingCard?.card}
                onClose={closeCardEditor}
                onSave={saveCurrentCard}
            />

            {/* Luyện tập ngay trên thẻ: modal tự khoá nền + Esc; phím tắt của trang bị tắt khi modal mở (xem onKey). */}
            <Modal isOpen={practice === "speak" && Boolean(current)} onClose={closePractice} icon="mic" title="Luyện phát âm" subtitle={current?.term ?? ""} size="xl">
                {current && <PronunciationPanel key={current.id} term={current.term} reading={current.reading} cardId={current.id} />}
            </Modal>
            <Modal
                isOpen={practice === "write" && kanji !== null && Boolean(current)}
                onClose={closePractice}
                icon="draw"
                title={`Viết chữ ${kanji ?? ""}`}
                subtitle={current?.term ?? ""}
                size="lg"
            >
                {/* Bỏ trống reference / scorer: panel tự tải nét mẫu KanjiVG và chấm điểm qua máy chủ (hợp đồng đợt 2 §2) */}
                {current && kanji && <KanjiWritePanel key={`${current.id}-${kanji}`} kanji={kanji} cardId={current.id} />}
            </Modal>
            <ShortcutHelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} studyMode={studyMode} />
        </section>
    );
};

export default StudyPage;
