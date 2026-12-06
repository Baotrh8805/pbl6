import { strict as assert } from "node:assert";
import { activeRemedialPremium, movePreviewCard, previewPlacements, reordered, scheduleLessons, addScheduledLesson, moveScheduledCard } from "../../src/features/insights/remedialPreview.ts";
import type { RemedialPreview, WeakCard } from "../../src/types/api.types.ts";
import { readRemedialDraft } from "../../src/features/insights/remedialDraft.ts";

assert.equal(activeRemedialPremium({ isPremium: false }), false);
assert.equal(activeRemedialPremium({ isPremium: true, premiumUntil: "2026-01-01" }, Date.parse("2026-01-02")), false);
assert.equal(activeRemedialPremium({ isPremium: true, premiumUntil: "2026-01-03" }, Date.parse("2026-01-02")), true);
assert.equal(activeRemedialPremium({ isPremium: true, premiumUntil: "bad" }), false);
const card = (id: string, day: number) => ({ source: { cardId: id } as WeakCard, day, position: 1, weight: 1 });
const original: RemedialPreview = { startDate: "2026-11-14", days: 3, dailyCap: 50, overflow: false, chapters: [
  { key: "a", title: "A", position: 1, cards: [card("1", 1), card("2", 2)] },
  { key: "b", title: "B", position: 2, cards: [card("3", 3)] },
] };
const moved = movePreviewCard(original, "2", "b");
assert.deepEqual(original.chapters[0].cards.map(c => c.source.cardId), ["1", "2"]);
assert.deepEqual(moved.chapters[1].cards.map(c => c.source.cardId), ["3", "2"]);
assert.deepEqual(previewPlacements(moved).map(p => p.day), [1, 3, 2]);
const sorted = { ...moved, chapters: reordered(moved.chapters, 1, -1) };
assert.deepEqual(previewPlacements(sorted).map(p => [p.cardId, p.chapterPosition, p.position]), [["3",1,1],["2",1,2],["1",2,1]]);
assert.equal(new Set(previewPlacements(sorted).map(p => p.cardId)).size, 3);
const emptied = movePreviewCard(movePreviewCard(original, "1", "b"), "2", "b");
assert.equal(previewPlacements(emptied).every(p => p.chapterPosition === 1), true);
assert.equal(movePreviewCard(original, "1", "unknown"), original);

const schedule = scheduleLessons(original);
assert.deepEqual(schedule.chapters.map(c => [c.title, c.scheduledDay]), [["Bài 1",1],["Bài 2",2],["Bài 3",3]]);
assert.equal(schedule.chapters.some(c => original.chapters.some(source => source.key === c.key)), false, "Lesson keys must be new schedule keys");
const target = schedule.chapters[2].key;
const dayMoved = moveScheduledCard(schedule, "1", target);
assert.equal(previewPlacements(dayMoved).find(p => p.cardId === "1")?.day, 3);
assert.equal(previewPlacements(dayMoved).find(p => p.cardId === "1")?.chapterKey, target);
assert.deepEqual(original.chapters[0].cards.map(c => c.day), [1,2], "Source snapshot is never mutated");
const split = addScheduledLesson(dayMoved, 3, "new-lesson");
const splitMoved = moveScheduledCard(split, "1", "new-lesson");
assert.equal(previewPlacements(splitMoved).find(p => p.cardId === "1")?.chapterKey, "new-lesson");
assert.equal(previewPlacements(splitMoved).find(p => p.cardId === "1")?.day, 3);
assert.equal(previewPlacements(splitMoved).length, 3);
assert.equal(new Set(previewPlacements(splitMoved).map(p => p.cardId)).size, 3);
const emptyDay = { ...schedule, days: 4 };
const emptyDayMoved = moveScheduledCard(addScheduledLesson(emptyDay,4,"day4"),"1","day4");
assert.equal(previewPlacements(emptyDayMoved).find(p => p.cardId === "1")?.day, 4);
const named = scheduleLessons({ ...original, chapters: [{ ...original.chapters[0], title: "Danh từ" }] }, true);
assert.equal(named.chapters[0].title, "Bài 1 · Danh từ");
assert.equal(addScheduledLesson(named,3,"extra").chapters[0].title,"Bài 1 · Danh từ");
const savedDraft = { request:{days:3,groupBy:"deck",cardIds:["1","2","3"]}, preview:{...schedule,chapters:schedule.chapters.map(c=>({...c,cards:c.cards.map(card=>({...card,source:{...card.source,term:"語",meaning:"từ"}}))}))},returnTo:"/roadmap/weaknesses",returnState:{weakness:{mergePaths:["old-path"]}} };
assert.ok(readRemedialDraft(savedDraft));
assert.ok(readRemedialDraft(JSON.parse(JSON.stringify(savedDraft))),"Preview survives a browser-history reload without creating a path");
assert.equal(readRemedialDraft(null),null);
assert.equal(readRemedialDraft({...savedDraft,request:{...savedDraft.request,cardIds:["1"]}}),null,"Do not confirm a draft with missing selected words");
assert.equal(readRemedialDraft({...savedDraft,returnTo:"https://example.com"})?.returnTo,"/roadmap");

// Check calculateDates
import { calculateDates, changePreviewDays, updateChapterTitle, formatDateVN } from "../../src/features/insights/remedialPreview.ts";
const dates = calculateDates("2026-11-14", [1, 2, 3, 4, 5, 6, 0], 3);
assert.equal(dates.length, 3);
assert.equal(dates[0], "2026-11-14");
assert.equal(dates[1], "2026-11-15");
assert.equal(dates[2], "2026-11-16");
assert.equal(formatDateVN(dates[0]), "14/11/2026");

// Check changePreviewDays
const extended = changePreviewDays(original, 5);
assert.equal(extended.days, 5);
const contracted = changePreviewDays(original, 3);
assert.equal(contracted.days, 3);

// Check updateChapterTitle
const renamed = updateChapterTitle(original, "a", "Bài mới A");
assert.equal(renamed.chapters[0].title, "Bài mới A");

// Test load balancing & review calculation
import { computeBalancedDailyCounts, getCardReviewDays, calculateDailySchedule, rebalanceRemedialSchedule } from "../../src/features/insights/remedialPreview.ts";

// 1. computeBalancedDailyCounts
const counts30_3 = computeBalancedDailyCounts(30, 3);
assert.equal(counts30_3.length, 3);
assert.equal(counts30_3.reduce((a, b) => a + b, 0), 30);
assert.ok(counts30_3[0] >= counts30_3[1]); // Day 1 has more new cards because 0 reviews

const counts90_9 = computeBalancedDailyCounts(90, 9);
assert.equal(counts90_9.length, 9);
assert.equal(counts90_9.reduce((a, b) => a + b, 0), 90);

// 2. getCardReviewDays
const rDays = getCardReviewDays(1, 0, 14);
assert.ok(rDays.some(r => r.cycleDays >= 1 && r.cycleDays <= 3)); // short-term
assert.ok(rDays.some(r => r.cycleDays >= 7 && r.cycleDays <= 8)); // mid-term

// 3. rebalanceRemedialSchedule with K < D (e.g. 3 lessons across 9 days)
const manyCards = Array.from({ length: 90 }, (_, i) => card(`c-${i + 1}`, 1));
const preview90: RemedialPreview = {
    startDate: "2026-11-14",
    days: 9,
    dailyCap: 50,
    overflow: false,
    chapters: [{ key: "initial", title: "Tất cả từ", position: 1, cards: manyCards }],
};
const balanced3Lessons = rebalanceRemedialSchedule(preview90, 3, 9);
assert.equal(balanced3Lessons.chapters.length, 3);
assert.equal(balanced3Lessons.chapters[0].cards.length, 30);
assert.equal(balanced3Lessons.chapters[1].cards.length, 30);
assert.equal(balanced3Lessons.chapters[2].cards.length, 30);

// Check that multi-day lessons span multiple days
const sched3 = calculateDailySchedule(balanced3Lessons, 9, dates);
assert.equal(sched3.length, 9);
// Day 1 must be new
assert.equal(sched3[0].lessonItems[0].isContinuation, false);
// Day 2 must be continuation
assert.equal(sched3[1].lessonItems[0].isContinuation, true);
// Day 2 has review cards from Day 1
assert.ok(sched3[1].reviewCount > 0);
// Check daily loads are balanced (variance is low)
const loads = sched3.map(s => s.totalLoad);
const maxLoad = Math.max(...loads);
const minLoad = Math.min(...loads);
assert.ok(maxLoad - minLoad <= 3, `Max load ${maxLoad} and min load ${minLoad} must be close`);

// 4. rebalanceRemedialSchedule with K > D (e.g. 6 lessons across 3 days)
const balanced6Lessons = rebalanceRemedialSchedule(preview90, 6, 3);
assert.equal(balanced6Lessons.chapters.length, 6);
const sched6 = calculateDailySchedule(balanced6Lessons, 3, ["2026-11-14", "2026-11-15", "2026-11-16"]);
assert.equal(sched6.length, 3);
// Day 1 has multiple chapters, none continuation
assert.ok(sched6[0].lessonItems.length >= 2);
assert.ok(sched6[0].lessonItems.every(item => !item.isContinuation));


