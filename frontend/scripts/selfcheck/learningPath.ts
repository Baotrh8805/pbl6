// Self-check lộ trình 2.0 đợt cuối: chống gửi trùng (LP-13), bộ thẻ thuộc lộ trình (LP-15), nút "Kiểm tra chương" chỉ vào lượt
// exam (chapterQuizTarget) và hỏi trước khi nộp thay lượt đang làm dở (chapterQuizReplaceNotice), chaptersTotal dự phòng chỉ đếm
// chương có bài kiểm tra tính được (meaningQuestions), thẻ "Lộ trình học tập" của Tổng quan admin (learningPathBreakdown).
// scripts/selfCheck.ts gọi: await runLearningPathChecks(assert). Hàm thuần; import tương đối + đuôi
// .ts để node chạy trực tiếp (--experimental-strip-types). Async vì khoá chống gửi trùng phải kiểm qua Promise thật.
import { runOnce } from "../../src/lib/inFlight.ts";
import {
  againTrend,
  barPct,
  formatRate,
  formatReaction,
  parseAdminPathEffect,
  parsePathEffect,
} from "../../src/lib/pathEffect.ts";
import {
  CHAPTER_QUIZ_NO_ATTEMPT,
  CHAPTER_QUIZ_NOT_EXAM,
  DECK_PATH_NOTICE,
  chapterQuizReplaceNotice,
  chapterQuizTarget,
  completionFallback,
  activePathIds,
  deckPathLink,
  deleteCardMessage,
  deleteDeckMessage,
  folderLearningPathId,
  meaningQuestions,
  mergeLockKey,
} from "../../src/features/roadmap/roadmapUtils.ts";
import { learningPathBreakdown } from "../../src/features/admin/adminUtils.ts";
import type { LearningPath } from "../../src/types/api.types.ts";

export async function runLearningPathChecks(assert: (cond: boolean, msg: string) => void): Promise<void> {
  // ---------- LP-13: bấm đúp không gửi request thứ hai ----------
  const inFlight = new Set<string>();
  let calls = 0;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = runOnce(inFlight, "activate", async () => {
    calls++;
    await gate;
    return "ok";
  });
  const second = runOnce(inFlight, "activate", async () => {
    calls++;
    return "dup";
  });
  assert(calls === 1 && inFlight.has("activate"), "LP-13: lần gọi thứ hai cùng khoá bị bỏ ngay (đồng bộ, trước khi lần đầu xong)");
  const other = runOnce(inFlight, "merge", async () => "merged");
  release();
  assert((await first) === "ok" && (await second) === undefined, "LP-13: lần đầu trả kết quả, lần trùng trả undefined");
  assert((await other) === "merged", "LP-13: khoá khác (gộp chương) không bị chặn bởi kích hoạt");
  assert(!inFlight.has("activate") && !inFlight.has("merge"), "LP-13: xong thì nhả khoá");
  assert((await runOnce(inFlight, "activate", async () => "again")) === "again", "LP-13: nhả khoá rồi bấm lại chạy bình thường");
  let thrown = "";
  try {
    await runOnce(inFlight, "rebalance", async () => {
      throw new Error("409");
    });
  } catch (e) {
    thrown = (e as Error).message;
  }
  assert(thrown === "409" && !inFlight.has("rebalance"), "LP-13: lỗi vẫn ném cho nơi gọi và khoá được nhả (bấm lại được)");
  // Gộp chương: khoá theo từng chương — bấm đúp cùng chương bị chặn, chương khác đang gộp không nuốt cú bấm này.
  let releaseMerge: () => void = () => {};
  const mergeGate = new Promise<void>((resolve) => {
    releaseMerge = resolve;
  });
  const merged: string[] = [];
  const merge3 = runOnce(inFlight, mergeLockKey("c3"), async () => {
    await mergeGate;
    merged.push("c3");
    return "c3";
  });
  const merge3Again = runOnce(inFlight, mergeLockKey("c3"), async () => {
    merged.push("c3-dup");
    return "c3-dup";
  });
  const merge6 = runOnce(inFlight, mergeLockKey("c6"), async () => {
    merged.push("c6");
    return "c6";
  });
  assert((await merge6) === "c6" && (await merge3Again) === undefined, "LP-13: gộp chương khác vẫn gửi khi một chương đang gộp; bấm đúp cùng chương bị bỏ");
  releaseMerge();
  assert((await merge3) === "c3" && merged.join() === "c6,c3" && inFlight.size === 0, "LP-13: mỗi chương gộp đúng một lần, xong nhả hết khoá");

  // ---------- LP-15: bộ thẻ thuộc lộ trình ----------
  const PATH_ID = "7f1c2a9e-0000-4000-8000-000000000001";
  assert(folderLearningPathId(`{"learningPathId":"${PATH_ID}"}`) === PATH_ID, "LP-15: metadata thư mục lộ trình (đúng chuỗi backend ghi) -> id");
  assert(folderLearningPathId(`{ "learningPathId": " ${PATH_ID} ", "color": "red" }`) === PATH_ID, "LP-15: cắt khoảng trắng, bỏ qua khoá khác");
  assert(
    [null, undefined, "", "không phải JSON", "[1]", '"chuỗi"', "null", '{"color":"red"}', '{"learningPathId":5}', '{"learningPathId":"  "}']
      .map(folderLearningPathId)
      .every((v) => v === null),
    "LP-15: metadata trống / hỏng / thiếu khoá / sai kiểu -> không thuộc lộ trình"
  );
  const activePath = {
    id: PATH_ID,
    title: "Minna bài 1–5",
    status: "ACTIVE",
    chapters: [
      { id: "c1", deckId: "d1" },
      { id: "c2", deckId: null },
      { id: "c3", deckId: "d3" },
    ],
  } as unknown as LearningPath;
  const link = deckPathLink(activePath, "d3");
  assert(link?.pathId === PATH_ID && link.pathTitle === "Minna bài 1–5", "LP-15: bộ của một chương -> liên kết tới lộ trình");
  assert(deckPathLink(activePath, "d9") === null, "LP-15: bộ tự tạo thêm trong thư mục lộ trình (không là chương) -> không nhắc");
  // B5.8: không phụ thuộc thư mục — bộ của chương dù đã rời thư mục lộ trình vẫn nhắc; chỉ lộ trình ACTIVE chưa chốt được tra
  assert(deckPathLink({ ...activePath, folderId: null } as LearningPath, "d3")?.pathId === PATH_ID, "LP-15: lộ trình không còn thư mục vẫn nhận ra bộ của chương");
  assert(
    activePathIds([
      { id: "p1", status: "ACTIVE", completedAt: null },
      { id: "p2", status: "ACTIVE", completedAt: "2026-10-20T00:00:00Z" },
      { id: "p3", status: "DRAFT", completedAt: null },
      { id: "p4", status: "ACTIVE" },
    ] as LearningPath[]).join() === "p1,p4",
    "LP-15: chỉ lộ trình ACTIVE chưa chốt được tra chapters[].deckId, giữ thứ tự"
  );
  assert(
    deckPathLink({ ...activePath, status: "DRAFT" } as LearningPath, "d1") === null &&
      deckPathLink({ ...activePath, chapters: undefined } as LearningPath, "d1") === null &&
      deckPathLink(null, "d1") === null &&
      deckPathLink(activePath, "") === null,
    "LP-15: lộ trình chưa ACTIVE / thiếu chương / không tải được / thiếu id bộ -> không nhắc"
  );
  assert(
    deckPathLink({ ...activePath, title: "  " } as LearningPath, "d1")?.pathTitle === "không tên",
    "LP-15: tên lộ trình trống vẫn ra câu đọc được"
  );
  assert(
    DECK_PATH_NOTICE.includes("không có trong lịch") && DECK_PATH_NOTICE.includes("rời lịch"),
    "LP-15: lời nhắc nói cả thêm thẻ (ngoài lịch) lẫn xoá thẻ (rời lịch)"
  );
  assert(
    deleteCardMessage("学校", null) === 'Thẻ "学校" sẽ bị xoá khỏi bộ thẻ, kèm lịch sử ôn tập của thẻ này.' &&
      deleteCardMessage("学校", link) ===
        'Thẻ "学校" sẽ bị xoá khỏi bộ thẻ, kèm lịch sử ôn tập của thẻ này và rời lịch của lộ trình «Minna bài 1–5».',
    "LP-15: xác nhận xoá thẻ nói rõ thẻ rời lịch lộ trình; bộ thường giữ câu cũ"
  );
  assert(
    deleteDeckMessage("Bài 1", null) ===
      'Bộ thẻ "Bài 1" và toàn bộ thẻ từ vựng bên trong sẽ bị xoá vĩnh viễn. Nếu bộ thẻ thuộc lộ trình học, chỉ các từ vựng của bộ này rời khỏi lộ trình; các từ vựng khác và lộ trình vẫn được giữ nguyên.' &&
      deleteDeckMessage("Bài 1", link) ===
        'Bộ thẻ "Bài 1" và toàn bộ thẻ từ vựng bên trong sẽ bị xoá vĩnh viễn; mọi thẻ của chương này rời lịch của lộ trình «Minna bài 1–5». Các từ vựng thuộc bộ thẻ khác và lộ trình học vẫn được giữ nguyên.',
    "LP-15: xác nhận xoá cả bộ của một chương cũng nhắc lộ trình (nặng hơn xoá một thẻ); bộ thường giữ câu cũ"
  );

  // ---------- Kiểm tra chương chỉ vào lượt exam (lượt practice đang mở không được chiếm chỗ bài kiểm tra) ----------
  const exam = chapterQuizTarget({ attemptId: "a 1", deckId: "d/1", mode: "exam" }, PATH_ID);
  assert(
    "url" in exam && exam.url === `/decks/d%2F1/quiz?attempt=a%201&path=${PATH_ID}`,
    "Kiểm tra chương: lượt exam -> vào QuizPage đúng lượt, kèm ?path= (id được mã hoá)"
  );
  const practice = chapterQuizTarget({ attemptId: "a1", deckId: "d1", mode: "practice" }, PATH_ID);
  assert(
    "error" in practice && practice.error === CHAPTER_QUIZ_NOT_EXAM,
    "Kiểm tra chương: server trả lượt practice (làm đúng hết cũng không qua chương) -> báo lỗi, không điều hướng"
  );
  const none = [chapterQuizTarget(null, PATH_ID), chapterQuizTarget({ attemptId: null, deckId: "d1", mode: "exam" }, PATH_ID)];
  assert(
    none.every((t) => "error" in t && t.error === CHAPTER_QUIZ_NO_ATTEMPT),
    "Kiểm tra chương: response hỏng / không phát được đề (attemptId null) -> lời nhắc cần 2 nghĩa khác nhau như cũ"
  );

  // ---------- Kiểm tra chương nộp thay lượt đang làm dở: hỏi trước ----------
  const q = (...chosen: (string | null)[]) => chosen.map((c) => ({ chosen: c }));
  const openOf = (mode: "practice" | "exam", questions: { chosen: string | null }[], finished = false) => ({
    attemptId: "a1",
    mode,
    finished,
    questions,
  });
  const practiceNotice = chapterQuizReplaceNotice(openOf("practice", q("viết", "", null, null)), 12);
  assert(
    practiceNotice ===
      "Bộ thẻ của chương đang có một lượt luyện tập dở (đã trả lời 2/4 câu). Bắt đầu kiểm tra chương sẽ nộp lượt đó ngay, câu chưa trả lời tính sai.",
    `Nộp thay: luyện tập đã làm (kể cả câu "Bỏ qua" = "") -> hỏi, kèm số câu đã làm: ${practiceNotice}`
  );
  const tinyNotice = chapterQuizReplaceNotice(openOf("exam", q("viết", null)), 12);
  assert(
    tinyNotice ===
      "Bộ thẻ của chương đang có một bài kiểm tra 2 câu mở từ trang Quiz (đã trả lời 1/2 câu) — bài đó không tính cho chương. Bắt đầu kiểm tra chương sẽ nộp bài đó ngay, câu chưa trả lời tính sai.",
    `Nộp thay: bài kiểm tra ít câu hơn min(10, số thẻ) -> hỏi (kể cả chưa làm câu nào: vẫn ghi kết quả): ${tinyNotice}`
  );
  assert(
    chapterQuizReplaceNotice(openOf("exam", q(null, null)), 12) !== null,
    "Nộp thay: bài kiểm tra ít câu chưa làm câu nào vẫn hỏi (server vẫn chấm 0 điểm)"
  );
  const quiet = [
    chapterQuizReplaceNotice(null, 12),
    chapterQuizReplaceNotice({ ...openOf("exam", q(null)), attemptId: null }, 12),
    chapterQuizReplaceNotice(openOf("practice", q(null, null)), 12),
    chapterQuizReplaceNotice(openOf("practice", q("viết"), true), 12),
    chapterQuizReplaceNotice(openOf("exam", q(...Array<string | null>(10).fill(null))), 12),
    chapterQuizReplaceNotice(openOf("exam", q("viết", null, null)), 3),
  ];
  assert(
    quiet.every((n) => n === null),
    "Không hỏi khi không mất gì: không có lượt mở, luyện tập chưa làm câu nào, lượt đã nộp, lượt chính là bài kiểm tra chương (đủ min(10, số thẻ) câu)"
  );

  // ---------- chaptersTotal dự phòng: chỉ chương có bài kiểm tra tính được (như LearningPathService.inChaptersTotal) ----------
  assert(
    meaningQuestions([{ meaning: "viết\nví dụ" }, { meaning: "  \nđọc" }, { meaning: "viết" }]) === 3 &&
      meaningQuestions([{ meaning: "ăn\nví dụ 1" }, { meaning: "ăn\nví dụ 2" }]) === 0 &&
      meaningQuestions([{ meaning: "ăn" }]) === 0 &&
      meaningQuestions([{ meaning: "ăn" }, { meaning: " \n " }, { meaning: "uống" }]) === 2,
    "Số câu nghĩa: dòng nghĩa chính, cần ≥ 2 nghĩa khác nhau; thẻ không có dòng nghĩa không ra câu"
  );
  const cardsOf = (...meanings: string[]) => meanings.map((meaning, i) => ({ id: `${meanings.length}-${i}`, meaning }));
  const ten = Array.from({ length: 9 }, (_, i) => `nghĩa ${i}`);
  const quizDecks = [
    { id: "q1", cards: cardsOf("viết", "đọc", "nghe") },
    { id: "q2", cards: cardsOf("ăn\nví dụ 1", "ăn\nví dụ 2") },
    { id: "q3", cards: cardsOf(...ten, " ", " ", " ") },
    { id: "q4", cards: cardsOf("một mình") },
  ] as unknown as Parameters<typeof completionFallback>[1];
  const total = (passedQ2: boolean) =>
    completionFallback(
      [
        { deckId: "q1", quizPassedAt: null },
        { deckId: "q2", quizPassedAt: passedQ2 ? "2026-10-20T00:00:00Z" : null },
        { deckId: "q3", quizPassedAt: null },
        { deckId: "q4", quizPassedAt: null },
      ],
      quizDecks,
      {},
      new Date("2026-10-20T00:00:00Z")
    );
  assert(
    total(false).chaptersTotal === 1 && `${total(true).chaptersPassed}/${total(true).chaptersTotal}` === "1/2",
    "chaptersTotal dự phòng: bỏ chương mọi thẻ cùng nghĩa, chương 9 câu nghĩa / 12 thẻ (< 10), chương 1 thẻ; chương đã qua luôn đếm"
  );

  // ---------- Admin: thẻ "Lộ trình học tập" (stats.learningPathBreakdown) ----------
  assert(learningPathBreakdown(10, null) === null && learningPathBreakdown(10, undefined) === null, "Admin LP: backend cũ thiếu breakdown -> ẩn thẻ");
  const view = learningPathBreakdown(10, { active: 5, completed: 2, failed: 1, remedial: 3, draft: 1 })!;
  assert(
    view.segments.map((s) => `${s.key}:${s.label}:${s.value}:${s.pct}`).join("|") ===
      "active:Đang học:5:50|completed:Hoàn thành:2:20|draft:Bản nháp:1:10|failed:Thất bại:1:10|processing:Đang xử lý:1:10",
    "Admin LP: đủ 5 mục theo thứ tự, nhãn tiếng Việt; Đang xử lý = tổng − bốn nhóm (PROCESSING không đếm riêng)"
  );
  assert(view.total === 10 && view.remedial === 3 && view.remedialPct === 30, "Admin LP: bổ khuyết đếm chéo, % theo tổng");
  assert(view.segments.reduce((a, s) => a + s.pct, 0) === 100, "Admin LP: có lộ trình đang xử lý -> các % cộng đủ 100");
  const race = learningPathBreakdown(3, { active: 2, completed: 1, failed: 1, remedial: 9, draft: 0 })!;
  assert(
    race.total === 4 && race.segments[4].value === 0 && race.segments[4].pct === 0 && race.remedial === 4,
    "Admin LP: đếm lệch nhau (tổng < tổng nhóm) -> tổng = tổng nhóm, không có Đang xử lý âm, bổ khuyết không vượt tổng"
  );
  const empty = learningPathBreakdown(0, { active: 0, completed: 0, failed: 0, remedial: 0, draft: 0 })!;
  assert(empty.total === 0 && empty.segments.every((s) => s.value === 0 && s.pct === 0) && empty.remedialPct === 0, "Admin LP: chưa có lộ trình -> mọi mục 0 %");
  const thirds = learningPathBreakdown(3, { active: 1, completed: 1, failed: 0, remedial: 0, draft: 1 })!;
  assert(thirds.segments[4].pct === 0, "Admin LP: không có lộ trình đang xử lý -> 0 % dù làm tròn lệch (như Cơ cấu Bóc tách)");
  const junk = learningPathBreakdown(Number.NaN, { active: -2, completed: Number.NaN, failed: 1.7, remedial: -1, draft: 2 })!;
  assert(
    junk.total === 3 && junk.segments.map((s) => s.value).join() === "0,0,2,1,0" && junk.remedial === 0,
    "Admin LP: số âm / NaN / lẻ từ server -> 0 hoặc làm tròn xuống, không vỡ thanh"
  );

  // ---------- B3: hiệu quả lộ trình ----------
  const eff = parsePathEffect({
    pathId: "p1",
    title: "Lộ trình",
    remedial: false,
    total: { cards: 4, studiedCards: 3, reviews: 4, again: 1, againRate: 0.25, medianReactionMs: 3000, retentionEligible: 2, retained: 1, retention7d: 0.5 },
    chapters: [
      { chapterId: "c2", position: 2, title: "", stats: { reviews: 1, againRate: 2, medianReactionMs: -5 } },
      { chapterId: "c1", position: 1, title: "Chương đầu", stats: { cards: 2, reviews: 3, againRate: 0.333 } },
      { position: 3 },
    ],
    remedialSplit: { remedialPathId: "r1", remedialTitle: "Bổ khuyết", at: "2026-10-10T00:00:00Z", before: { reviews: 3 }, after: {} },
  });
  assert(eff.chapters.map((c) => c.chapterId).join() === "c1,c2", "Hiệu quả LT: sắp theo thứ tự chương, bỏ chương thiếu id");
  assert(eff.chapters[1].title === "Chương 2", "Hiệu quả LT: chương không tên -> 'Chương N'");
  assert(eff.chapters[1].stats.againRate === null && eff.chapters[1].stats.medianReactionMs === null, "Hiệu quả LT: tỷ lệ ngoài 0..1 / phản xạ âm -> null");
  assert(eff.chapters[1].stats.cards === 0 && eff.chapters[1].stats.retention7d === null, "Hiệu quả LT: thiếu trường -> 0 / null");
  assert(eff.remedialSplit?.before.reviews === 3 && eff.remedialSplit.after.reviews === 0, "Hiệu quả LT: cửa sổ trước / sau đọc đủ");
  assert(parsePathEffect(null).chapters.length === 0 && parsePathEffect(null).remedialSplit === null, "Hiệu quả LT: response hỏng -> rỗng, không lỗi");
  assert(parsePathEffect({ remedialSplit: { before: {} } }).remedialSplit === null, "Hiệu quả LT: split thiếu remedialPathId -> null");

  assert(formatRate(0.333) === "33%" && formatRate(null) === "—" && formatRate(0) === "0%", "Hiệu quả LT: định dạng tỷ lệ");
  assert(formatReaction(850) === "0,9 giây" && formatReaction(12400) === "12 giây" && formatReaction(null) === "—", "Hiệu quả LT: định dạng phản xạ");
  assert(barPct(0.257) === 26 && barPct(null) === 0 && barPct(1) === 100, "Hiệu quả LT: bề rộng thanh");

  const w = (reviews: number, againRate: number | null) => ({ reviews, again: 0, againRate, medianReactionMs: null });
  assert(againTrend({ before: w(10, 0.4), after: w(10, 0.2) }) === "better", "Hiệu quả LT: 'Lại' giảm -> tốt hơn");
  assert(againTrend({ before: w(10, 0.2), after: w(10, 0.4) }) === "worse", "Hiệu quả LT: 'Lại' tăng -> kém hơn");
  assert(againTrend({ before: w(10, 0.3), after: w(10, 0.31) }) === "same", "Hiệu quả LT: chênh < 2 điểm % -> không đổi");
  assert(againTrend({ before: w(4, 0.5), after: w(10, 0.1) }) === "unknown", "Hiệu quả LT: một bên < 5 lượt -> chưa đủ dữ liệu");

  const adm = parseAdminPathEffect({ inPath: { reviews: 7, againRate: 0.1 }, outside: { reviews: 3 } });
  assert(adm?.inPath.reviews === 7 && adm.outside.againRate === null, "Admin hiệu quả LT: đọc hai cửa sổ");
  assert(parseAdminPathEffect(undefined) === undefined && parseAdminPathEffect({ inPath: {} }) === undefined, "Admin hiệu quả LT: thiếu -> ẩn");
}
