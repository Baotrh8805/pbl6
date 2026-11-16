import assert from "node:assert/strict";
import { lessonsFromExtraction, pageRangeError, splitCurriculumCards, splitCurriculumBySize } from "../../src/features/classroom/curriculumUtils.ts";
import type { ExtractionItem } from "../../src/types/api.types.ts";

const item = (term: string, chapterNo: number | null, meaningVi = "nghĩa") =>
    ({ kind: "vocab", term, chapterNo, reading: term, meaningVi } as ExtractionItem & { chapterNo: number | null });
const lessons = lessonsFromExtraction([item("駅", 1), item("電車", 2), item("車", 2), item("無", 3, "")], null);
assert.deepEqual(lessons.map((lesson) => lesson.cards.map((card) => card.term)), [["駅"], ["電車", "車"]]);
assert.deepEqual(lessonsFromExtraction([], null), [], "no extracted words means no invented lessons");
const cards = lessons.flatMap((lesson) => lesson.cards);
for (const count of [1, 2, 3, 60]) {
    const split = splitCurriculumCards(cards, count);
    assert.deepEqual(split.flatMap((lesson) => lesson.cards), cards, "changing lesson count must preserve every extracted card");
    assert.ok(split.every((lesson) => lesson.cards.length > 0));
}
assert.equal(pageRangeError(2, 5), null);
assert.ok(pageRangeError(5, 2));
assert.ok(pageRangeError(1, undefined));
assert.ok(pageRangeError(0, 3));
assert.ok(pageRangeError(1.5, 3));
const many = Array.from({ length: 107 }, (_, i) => ({ term: String(i), reading: "", meaning: "từ" }));
const bySize = splitCurriculumBySize(many, 20);
assert.deepEqual(bySize.map((lesson) => lesson.cards.length), [20, 20, 20, 20, 20, 7]);
assert.deepEqual(bySize.flatMap((lesson) => lesson.cards), many);
assert.throws(() => splitCurriculumBySize(many, 1), /60 buổi/);
console.log("Classroom curriculum checks passed");
