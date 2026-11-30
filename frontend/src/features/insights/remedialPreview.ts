import type { RemedialPreview, RemedialPlacement } from "../../types/api.types.ts";

export const activeRemedialPremium = (profile: { isPremium?: boolean; premiumUntil?: string | null } | null, now = Date.now()): boolean =>
    !!profile?.isPremium && (!profile.premiumUntil || Date.parse(profile.premiumUntil) > now);

export function previewPlacements(preview: RemedialPreview): RemedialPlacement[] {
    return preview.chapters.filter(c => c.cards.length).flatMap((chapter, ci) => chapter.cards.map((card, i) => ({
        cardId: card.source.cardId, chapterKey: chapter.key, chapterTitle: chapter.title.trim(),
        chapterPosition: ci + 1, day: card.day, position: i + 1,
    })));
}

export function movePreviewCard(preview: RemedialPreview, cardId: string, targetKey: string): RemedialPreview {
    const card = preview.chapters.flatMap(c => c.cards).find(c => c.source.cardId === cardId);
    const source = preview.chapters.find(c => c.cards.some(c => c.source.cardId === cardId));
    if (!card || source?.key === targetKey || !preview.chapters.some(c => c.key === targetKey)) return preview;
    return { ...preview, chapters: preview.chapters.map(c => ({ ...c, cards: c.key === targetKey ? [...c.cards, card] : c.cards.filter(c => c.source.cardId !== cardId) })) };
}

export function reordered<T>(items: T[], index: number, offset: number): T[] {
    const target = index + offset;
    if (target < 0 || target >= items.length) return items;
    const result = [...items];
    [result[index], result[target]] = [result[target], result[index]];
    return result;
}

/** Split generated groups into lessons in the NEW schedule; source decks remain read-only metadata. */
export function scheduleLessons(preview: RemedialPreview, showGroup = false): RemedialPreview {
    const chapters: RemedialPreview["chapters"] = [];
    for (let day = 1; day <= preview.days; day++) {
        for (const group of preview.chapters) {
            const cards = group.cards.filter(c => c.day === day);
            if (cards.length) chapters.push({ key: `lesson:${day}:${group.key}`, title: `Bài ${chapters.length + 1}${showGroup ? ` · ${group.title}` : ""}`, groupLabel: showGroup ? group.title : undefined, position: chapters.length + 1, scheduledDay: day, cards });
        }
    }
    return { ...preview, chapters };
}

export function orderSchedule(preview: RemedialPreview): RemedialPreview {
    return { ...preview, chapters: [...preview.chapters].sort((a, b) => (a.scheduledDay ?? 1) - (b.scheduledDay ?? 1))
        .map((c, i) => ({ ...c, title: `Bài ${i + 1}${c.groupLabel ? ` · ${c.groupLabel}` : ""}`, position: i + 1 })) };
}

export function addScheduledLesson(preview: RemedialPreview, day: number, key: string): RemedialPreview {
    if (day < 1 || day > preview.days || preview.chapters.some(c => c.key === key) || preview.chapters.length >= 150) return preview;
    return orderSchedule({ ...preview, chapters: [...preview.chapters, { key, title: "Bài mới", position: 0, scheduledDay: day, cards: [] }] });
}

export function moveScheduledCard(preview: RemedialPreview, cardId: string, targetKey: string): RemedialPreview {
    const target = preview.chapters.find(c => c.key === targetKey);
    if (!target?.scheduledDay) return preview;
    const moved = movePreviewCard(preview, cardId, targetKey);
    return { ...moved, chapters: moved.chapters.map(c => c.key === targetKey ? { ...c, cards: c.cards.map(card => card.source.cardId === cardId ? { ...card, day: target.scheduledDay! } : card) } : c) };
}

export function updateChapterTitle(preview: RemedialPreview, chapterKey: string, newTitle: string): RemedialPreview {
    return {
        ...preview,
        chapters: preview.chapters.map(c => c.key === chapterKey ? { ...c, title: newTitle } : c),
    };
}

export function updateChapterCards(
    preview: RemedialPreview,
    chapterKey: string,
    cards: RemedialPreview["chapters"][0]["cards"],
    newTitle?: string
): RemedialPreview {
    return {
        ...preview,
        chapters: preview.chapters.map(c =>
            c.key === chapterKey
                ? { ...c, cards, ...(newTitle ? { title: newTitle } : {}) }
                : c
        ),
    };
}

export function removeCardFromPreview(preview: RemedialPreview, cardId: string): RemedialPreview {
    return {
        ...preview,
        chapters: preview.chapters.map(c => ({
            ...c,
            cards: c.cards.filter(card => card.source.cardId !== cardId),
        })),
    };
}

export function changePreviewDays(preview: RemedialPreview, newDays: number): RemedialPreview {
    return rebalanceRemedialSchedule(preview, preview.chapters.length || 3, newDays);
}

export interface ReviewCardItem {
    cardId: string;
    term: string;
    reading?: string | null;
    meaning: string;
    chapterKey: string;
    chapterTitle: string;
    learnedDay: number;
    cycleDays: number; // 1, 3, 7, 14
}

export interface DayScheduleSummary {
    dayNum: number;
    dateStr?: string;
    dateLabel: string;
    lessonItems: {
        chapter: RemedialPreview["chapters"][0];
        cardsOnDay: RemedialPreview["chapters"][0]["cards"];
        isContinuation: boolean;
    }[];
    newCardsCount: number;
    reviewCards: ReviewCardItem[];
    reviewCount: number;
    totalLoad: number;
}

/** Tính toán ngày ôn tập cho một thẻ học vào ngày learnedDay */
export function getCardReviewDays(learnedDay: number, cardIndex: number, totalDays: number): { day: number; cycleDays: number }[] {
    const reviews: { day: number; cycleDays: number }[] = [];
    
    // Chu kỳ 1 (ngắn hạn: 1 - 3 ngày)
    const r1 = learnedDay + 1 + (cardIndex % 3);
    if (r1 <= totalDays) {
        reviews.push({ day: r1, cycleDays: r1 - learnedDay });
    }
    
    // Chu kỳ 2 (trung hạn: 7 - 9 ngày)
    const r2 = learnedDay + 7 + (cardIndex % 3);
    if (r2 <= totalDays) {
        reviews.push({ day: r2, cycleDays: r2 - learnedDay });
    }
    
    // Chu kỳ 3 (dài hạn: 14 - 16 ngày)
    const r3 = learnedDay + 14 + (cardIndex % 3);
    if (r3 <= totalDays) {
        reviews.push({ day: r3, cycleDays: r3 - learnedDay });
    }
    
    return reviews;
}

/** Tính toán phân bổ số thẻ mới cho từng ngày để tổng tải (mới/tiếp + ôn) cân bằng nhất */
export function computeBalancedDailyCounts(totalCards: number, totalDays: number): number[] {
    const D = Math.max(3, Math.min(30, totalDays));
    const N = totalCards;
    if (N <= 0) return new Array(D).fill(0);
    if (N < D) {
        const counts = new Array(D).fill(0);
        for (let i = 0; i < N; i++) counts[i] = 1;
        return counts;
    }

    const minT = Math.max(1, Math.floor(N / D));
    const maxT = Math.max(minT + 1, Math.floor((N * 2) / D) + 15);

    let bestCounts: number[] = new Array(D).fill(0);
    let bestMetric = Infinity;

    const milestones = [1, 3, 7, 14] as const;

    for (let T = minT; T <= maxT; T++) {
        const counts = new Array(D).fill(0);
        const revDue = new Array(D).fill(0);
        const revTaken = new Array(D).fill(0);
        let remaining = N;
        let spillover = 0;

        for (let d = 1; d <= D; d++) {
            const availableDue = revDue[d - 1] + spillover;
            const minNewNeeded = remaining > (D - d + 1) ? 1 : 0;
            const maxRevForDay = Math.max(0, T - minNewNeeded);
            const takenRev = Math.min(availableDue, maxRevForDay);
            spillover = availableDue - takenRev;
            revTaken[d - 1] = takenRev;

            const alloc = Math.min(remaining, Math.max(minNewNeeded, T - takenRev));
            counts[d - 1] = alloc;
            remaining -= alloc;

            for (const m of milestones) {
                if (d + m <= D) {
                    revDue[d + m - 1] += alloc;
                }
            }
        }

        if (remaining > 0) {
            for (let rem = 0; rem < remaining; rem++) {
                let minIdx = 0;
                let minLoad = counts[0] + revTaken[0];
                for (let i = 1; i < D; i++) {
                    const load = counts[i] + revTaken[i];
                    if (load < minLoad) {
                        minLoad = load;
                        minIdx = i;
                    }
                }
                counts[minIdx]++;
                const day = minIdx + 1;
                for (const m of milestones) {
                    if (day + m <= D) {
                        revTaken[day + m - 1]++;
                    }
                }
            }
        }

        const loads = counts.map((c, i) => c + revTaken[i]);
        const diff = Math.max(...loads) - Math.min(...loads) + spillover;
        if (diff < bestMetric) {
            bestMetric = diff;
            bestCounts = counts;
        }
    }

    return bestCounts;
}

/** Tính toán tóm tắt lịch học và danh sách từ ôn tập theo chu kỳ cho từng ngày */
export function calculateDailySchedule(
    preview: RemedialPreview,
    totalDays: number,
    dates: string[]
): DayScheduleSummary[] {
    const validDays = Math.max(3, Math.min(30, totalDays));
    const STANDARD_MILESTONES = [1, 3, 7, 14] as const;
    
    // 1. Tạo danh sách các sự kiện ôn tập chuẩn theo đúng 4 mốc: 1 ngày, 3 ngày, 7 ngày, 14 ngày
    interface RemedialReviewEvent {
        cardId: string;
        term: string;
        reading?: string | null;
        meaning: string;
        chapterKey: string;
        chapterTitle: string;
        learnedDay: number;
        milestone: number; // 1 | 3 | 7 | 14
        targetDay: number;
    }

    const allEvents: RemedialReviewEvent[] = [];

    for (const ch of preview.chapters) {
        for (const card of ch.cards) {
            const ld = card.day;
            for (const m of STANDARD_MILESTONES) {
                const targetDay = ld + m;
                if (targetDay <= validDays) {
                    allEvents.push({
                        cardId: card.source.cardId,
                        term: card.source.term,
                        reading: card.source.reading ?? null,
                        meaning: card.source.meaning || "",
                        chapterKey: ch.key,
                        chapterTitle: ch.title,
                        learnedDay: ld,
                        milestone: m,
                        targetDay,
                    });
                }
            }
        }
    }

    // 2. Thống kê số thẻ học mới/tiếp theo từng ngày
    const newCardsPerDay = new Array(validDays + 1).fill(0);
    for (const ch of preview.chapters) {
        for (const c of ch.cards) {
            if (c.day >= 1 && c.day <= validDays) {
                newCardsPerDay[c.day]++;
            }
        }
    }

    // 3. Phân bổ các sự kiện ôn tập theo cơ chế Spillover (Đẩy lui khi quá tải, giữ nguyên mốc 1, 3, 7, 14)
    // Cho phép ôn tập từ 2 bài học trở lên trong cùng một ngày nếu đến hạn.
    const reviewsByDay = new Map<number, ReviewCardItem[]>();
    for (let d = 1; d <= validDays; d++) {
        reviewsByDay.set(d, []);
    }

    let unassignedEvents = [...allEvents];
    const totalNewCards = newCardsPerDay.reduce((sum, n) => sum + n, 0);
    const targetDailyLoad = Math.ceil((totalNewCards + allEvents.length) / validDays);

    for (let d = 2; d <= validDays; d++) {
        const daysRemaining = validDays - d + 1;
        const dueEvents = unassignedEvents.filter((e) => e.targetDay <= d);

        const avgRemainingNeeded = Math.ceil(unassignedEvents.length / daysRemaining);
        const roomInDay = Math.max(1, targetDailyLoad - (newCardsPerDay[d] || 0));
        let dayCap = Math.max(roomInDay, avgRemainingNeeded);
        if (d === validDays) {
            dayCap = 999999;
        } else {
            dayCap = Math.min(50, dayCap);
        }

        dueEvents.sort((a, b) => {
            if (a.targetDay !== b.targetDay) return a.targetDay - b.targetDay;
            if (a.milestone !== b.milestone) return a.milestone - b.milestone;
            return a.chapterKey.localeCompare(b.chapterKey);
        });

        const dayReviews: ReviewCardItem[] = [];
        const scheduledCardIds = new Set<string>();

        for (const ev of dueEvents) {
            if (dayReviews.length >= dayCap) break;
            if (scheduledCardIds.has(ev.cardId)) continue;

            dayReviews.push({
                cardId: ev.cardId,
                term: ev.term,
                reading: ev.reading,
                meaning: ev.meaning,
                chapterKey: ev.chapterKey,
                chapterTitle: ev.chapterTitle,
                learnedDay: ev.learnedDay,
                cycleDays: ev.milestone, // GIỮ NGUYÊN MỐC GỐC 1, 3, 7, 14 DÙ ĐƯỢC ĐẨY LÙI SANG NGÀY HÔM SAU
            });
            scheduledCardIds.add(ev.cardId);

            const idx = unassignedEvents.indexOf(ev);
            if (idx !== -1) unassignedEvents.splice(idx, 1);
        }

        reviewsByDay.set(d, dayReviews);
    }

    // Đảm bảo 100% sự kiện được phân bổ, không từ nào bị bỏ sót
    if (unassignedEvents.length > 0) {
        for (const ev of unassignedEvents) {
            let bestDay = validDays;
            let minLoad = 999999;
            for (let d = ev.learnedDay + 1; d <= validDays; d++) {
                const load = (newCardsPerDay[d] || 0) + (reviewsByDay.get(d)?.length || 0);
                if (load < minLoad) {
                    minLoad = load;
                    bestDay = d;
                }
            }
            const list = reviewsByDay.get(bestDay) || [];
            list.push({
                cardId: ev.cardId,
                term: ev.term,
                reading: ev.reading,
                meaning: ev.meaning,
                chapterKey: ev.chapterKey,
                chapterTitle: ev.chapterTitle,
                learnedDay: ev.learnedDay,
                cycleDays: ev.milestone,
            });
            reviewsByDay.set(bestDay, list);
        }
    }

    const summaries: DayScheduleSummary[] = [];

    for (let d = 1; d <= validDays; d++) {
        const dateStr = dates[d - 1];
        const dateLabel = dateStr ? formatDateWithWeekdayVN(dateStr) : `Ngày ${d}`;

        const lessonItems = preview.chapters
            .map(ch => {
                const cardsOnDay = ch.cards.filter(c => c.day === d);
                const allDaysOfChapter = Array.from(new Set(ch.cards.map(c => c.day))).sort((a, b) => a - b);
                const isContinuation = allDaysOfChapter.length > 0 && d > allDaysOfChapter[0];
                return {
                    chapter: ch,
                    cardsOnDay,
                    isContinuation,
                };
            })
            .filter(item => item.cardsOnDay.length > 0);

        const newCardsCount = lessonItems.reduce((sum, item) => sum + item.cardsOnDay.length, 0);
        const reviewCards = reviewsByDay.get(d) || [];

        summaries.push({
            dayNum: d,
            dateStr,
            dateLabel,
            lessonItems,
            newCardsCount,
            reviewCards,
            reviewCount: reviewCards.length,
            totalLoad: newCardsCount + reviewCards.length,
        });
    }

    return summaries;
}

/** Tự động cân bằng tải và phân bổ lại bài học & từ vựng theo số bài và số ngày độc lập */
export function rebalanceRemedialSchedule(
    preview: RemedialPreview,
    numLessons: number,
    totalDays: number
): RemedialPreview {
    const validDays = Math.max(3, Math.min(30, totalDays));
    const allCards = preview.chapters.flatMap(ch => ch.cards);
    if (!allCards.length) return { ...preview, days: validDays };

    const validLessons = Math.max(1, Math.min(allCards.length, Math.min(150, numLessons)));

    // 1. Phân bổ số thẻ học mới cho từng ngày để tổng tải (mới + ôn) cân bằng nhất
    const dailyCounts = computeBalancedDailyCounts(allCards.length, validDays);
    const cardDays: number[] = [];
    for (let d = 1; d <= validDays; d++) {
        const count = dailyCounts[d - 1] || 0;
        for (let c = 0; c < count; c++) {
            cardDays.push(d);
        }
    }
    // Đảm bảo cardDays có đủ độ dài allCards.length
    while (cardDays.length < allCards.length) {
        cardDays.push(validDays);
    }

    // 2. Chia đều allCards thành validLessons bộ thẻ (chương)
    const baseCount = Math.floor(allCards.length / validLessons);
    const remainder = allCards.length % validLessons;

    let cardIdx = 0;
    const newChapters: RemedialPreview["chapters"] = [];

    for (let i = 0; i < validLessons; i++) {
        const count = baseCount + (i < remainder ? 1 : 0);
        const chapterCardsSlice = allCards.slice(cardIdx, cardIdx + count);

        const existing = preview.chapters[i];
        const chapterKey = existing?.key || `chap-${i + 1}-${crypto.randomUUID().slice(0, 8)}`;
        const defaultTitle = existing?.title || `Bài ${i + 1}: Điểm yếu củng cố`;
        const groupLabel = existing?.groupLabel || `Nhóm ${i + 1}`;

        const scheduledCards = chapterCardsSlice.map((card, cIdx) => {
            const assignedDay = cardDays[cardIdx + cIdx] || validDays;
            return {
                ...card,
                day: assignedDay,
                position: cIdx + 1,
            };
        });

        cardIdx += count;

        const startDay = scheduledCards.length > 0 ? scheduledCards[0].day : 1;

        newChapters.push({
            key: chapterKey,
            title: defaultTitle,
            position: i + 1,
            scheduledDay: startDay,
            groupLabel,
            cards: scheduledCards,
        });
    }

    return {
        ...preview,
        days: validDays,
        chapters: newChapters,
    };
}

export function updateCardDay(preview: RemedialPreview, cardId: string, newDay: number): RemedialPreview {
    return {
        ...preview,
        chapters: preview.chapters.map(ch => ({
            ...ch,
            cards: ch.cards.map(card => card.source.cardId === cardId ? { ...card, day: newDay } : card),
        })),
    };
}

export const WEEKDAYS = [
    { id: 1, label: "T2" },
    { id: 2, label: "T3" },
    { id: 3, label: "T4" },
    { id: 4, label: "T5" },
    { id: 5, label: "T6" },
    { id: 6, label: "T7" },
    { id: 0, label: "CN" },
];

export function calculateDates(startStr: string, days: number[], count: number): string[] {
    if (!startStr || days.length === 0 || count <= 0) return [];
    const res: string[] = [];
    const curr = new Date(`${startStr}T00:00:00`);
    let safety = 0;
    while (res.length < count && safety < 500) {
        safety++;
        const dayOfWeek = curr.getDay();
        if (days.includes(dayOfWeek)) {
            const year = curr.getFullYear();
            const month = String(curr.getMonth() + 1).padStart(2, "0");
            const day = String(curr.getDate()).padStart(2, "0");
            res.push(`${year}-${month}-${day}`);
        }
        curr.setDate(curr.getDate() + 1);
    }
    return res;
}

export function formatDateVN(dateStr: string): string {
    if (!dateStr) return "";
    const [y, m, d] = dateStr.split("-");
    if (!y || !m || !d) return dateStr;
    return `${d}/${m}/${y}`;
}

export function formatDateWithWeekdayVN(dateStr: string): string {
    if (!dateStr) return "";
    const date = new Date(`${dateStr}T00:00:00`);
    const dayNames = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
    const weekday = dayNames[date.getDay()] ?? "";
    const formatted = formatDateVN(dateStr);
    return `${weekday}, ${formatted}`;
}

