import assert from "node:assert/strict";
import type { Deck } from "../../src/types/api.types.ts";
import { deckCreationDestination, parseCreatedDeckIds, prioritizeCreatedDecks } from "../../src/features/decks/deckCreationFeedback.ts";
import { existingDeckCurriculum } from "../../src/features/roadmap/existingDeckCurriculum.ts";
import { filterExistingDecks, retainVisibleDeckSelection, toggleVisibleDeckSelection } from "../../src/features/roadmap/existingDeckSearch.ts";
import { ownFolderDecks } from "../../src/features/folders/folderDecks.ts";
import { levelSourceKey, parseLevelSourceKey } from "../../src/features/decks/editor/editorCards.ts";
import type { FolderNode } from "../../src/types/api.types.ts";

assert.deepEqual(deckCreationDestination([{ id: "d1", folderId: "Unit 1" }]), {
  pathname: "/folders?folderId=Unit%201", state: { createdDeckIds: ["d1"] },
});
assert.equal(deckCreationDestination([{ id: "d1", folderId: null }]).pathname, "/decks");
assert.deepEqual(parseCreatedDeckIds({ createdDeckIds: ["d1", "d1", 2, null, ""] }), ["d1"]);
assert.deepEqual(parseCreatedDeckIds(null), []);
const listed = [{ id: "old" }, { id: "new1" }, { id: "other" }, { id: "new2" }];
assert.deepEqual(prioritizeCreatedDecks(listed, new Set(["new1", "new2"])).map(d => d.id), ["new1", "new2", "old", "other"]);
assert.equal(listed[0].id, "old");

const first = { id: "d1", title: "Bộ 1", cards: [
  { id: "a", term: "学校", reading: "がっこう", meaning: "trường học", kind: "vocab", hanViet: "HỌC HIỆU" },
  { id: "noise", term: "キキ", reading: null, meaning: " ", kind: "vocab" },
  { id: "grammar", term: "ながら", reading: null, meaning: "vừa… vừa…", kind: "grammar" },
] } as Deck;
const second = { id: "d2", title: "Bộ 2", cards: [{ id: "b", term: "本", reading: "ほん", meaning: "sách\nVí dụ có sẵn" }] } as Deck;
const result = existingDeckCurriculum([first, second]);
assert.deepEqual(result.items.map(item => [item.id, item.chapterNo]), [["a", 1], ["b", 2]]);
assert.deepEqual(result.stats.chapters.map(ch => ch.title), ["Bộ 1", "Bộ 2"]);
assert.equal(result.items[1].meaningVi, "sách\nVí dụ có sẵn");
assert.equal(result.items[0].hanViet, "HỌC HIỆU");
assert.equal(first.cards.length, 3, "Import must not modify source decks");
assert.equal(existingDeckCurriculum([]).items.length, 0);
const large = { id: "large", title: "Bộ lớn", cards: Array.from({ length: 501 }, (_, i) => ({ id: String(i), term: `語${i}`, reading: null, meaning: `nghĩa ${i}` })) } as Deck;
const chunked = existingDeckCurriculum([large]);
assert.deepEqual(chunked.stats.chapters.map(ch => ch.vocab), [500, 1]);
assert.equal(chunked.items.length, 501);
assert.equal(new Set(chunked.items.map(item => item.id)).size, 501);
console.log("Existing deck source and creation destination checks passed");

const searchable = [
  { id: "n2", title: "100 Mẫu Ngữ Pháp N2" },
  { id: "radicals", title: "214 Bộ Thủ" },
  { id: "day2", title: "２日目 引っ越しは大変です" },
  { id: "vocab", title: "Từ_vựng tiếng Việt" },
];
assert.deepEqual(filterExistingDecks(searchable, "2").map(d => d.id), ["n2", "radicals", "day2"]);
assert.deepEqual(filterExistingDecks(searchable, "Ｎ２").map(d => d.id), ["n2"]);
assert.deepEqual(filterExistingDecks(searchable, "  tu vung  ").map(d => d.id), ["vocab"]);
assert.deepEqual(filterExistingDecks(searchable, "bộ thủ").map(d => d.id), ["radicals"]);
assert.deepEqual(filterExistingDecks(searchable, "missing"), []);
assert.equal(filterExistingDecks(searchable, "").length, 4);
const matching = filterExistingDecks(searchable, "2");
const chosen = toggleVisibleDeckSelection(new Set(["vocab"]), matching);
assert.deepEqual([...chosen], ["n2", "radicals", "day2"]);
assert.deepEqual([...toggleVisibleDeckSelection(chosen, matching)], []);
assert.deepEqual([...toggleVisibleDeckSelection(chosen, [])], []);
const selectedAll = new Set(searchable.map(deck => deck.id));
const afterSearch = retainVisibleDeckSelection(selectedAll, matching);
assert.deepEqual([...afterSearch], ["n2", "radicals", "day2"]);
const narrowed = retainVisibleDeckSelection(afterSearch, filterExistingDecks(searchable, "N2"));
assert.deepEqual([...narrowed], ["n2"]);
assert.deepEqual([...retainVisibleDeckSelection(narrowed, searchable)], ["n2"], "Clearing search must not restore hidden selections");
assert.deepEqual([...retainVisibleDeckSelection(selectedAll, [])], [], "No matches must select no decks");
console.log("Existing deck search and filtered selection checks passed");

// Bộ thẻ của thư mục: thư mục của mình lọc cả nhánh từ danh sách shell; thư mục được chia sẻ / không có trong cây -> null (gọi API)
const folderTree = [
  { id: "root", title: "Gốc", access: "owner", children: [{ id: "child", title: "Con", access: "owner", children: [] }] },
  { id: "shared", title: "Được chia sẻ", access: "viewer", children: [] },
] as FolderNode[];
const myDecks = [
  { id: "a", folderId: "root" }, { id: "b", folderId: "child" }, { id: "c", folderId: null }, { id: "d", folderId: "other" },
] as Deck[];
assert.deepEqual(ownFolderDecks("root", folderTree, myDecks)?.map((d) => d.id), ["a", "b"]);
assert.deepEqual(ownFolderDecks("child", folderTree, myDecks)?.map((d) => d.id), ["b"]);
assert.equal(ownFolderDecks("shared", folderTree, myDecks), null);
assert.equal(ownFolderDecks("missing", folderTree, myDecks), null);
console.log("Own folder deck filtering checks passed");

// Gợi ý cấp độ chỉ chạy lại khi từ / cách đọc đổi: sửa nghĩa giữ nguyên khoá; khoá giải ngược đúng từng hàng
const editorRows = [{ term: "学校", reading: "がっこう", meaning: "trường" }, { term: "本", reading: null, meaning: "sách" }];
assert.equal(levelSourceKey(editorRows), levelSourceKey([{ ...editorRows[0], meaning: "đổi nghĩa" }, editorRows[1]]));
assert.notEqual(levelSourceKey(editorRows), levelSourceKey([{ ...editorRows[0], reading: "がく" }, editorRows[1]]));
assert.deepEqual(parseLevelSourceKey(levelSourceKey(editorRows)), [{ term: "学校", reading: "がっこう" }, { term: "本", reading: "" }]);
console.log("Deck level source key checks passed");
