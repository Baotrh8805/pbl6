import { strict as assert } from "node:assert";
import { readWeaknessViewState, weaknessPage } from "../../src/features/insights/weaknessViewState.ts";

const state = readWeaknessViewState({ filters: { reasons: ["lapses","slow"], level: ["N2","N3"], kind: ["adverb","noun"], query: "trường" }, selected: ["a","b","a"], mergePaths: ["pending1"], scope: "selected", page: 2 });
assert.deepEqual(state.filters.level,["N2","N3"]);
assert.deepEqual(state.filters.kind,["adverb","noun"]);
assert.deepEqual(state.filters.reasons,["lapses","slow"]);
assert.deepEqual(state.selected,["a","b"]);
assert.deepEqual(state.mergePaths,["pending1"]);
assert.equal(state.scope,"selected");
assert.equal(state.page,2);
assert.deepEqual(readWeaknessViewState(JSON.parse(JSON.stringify(state))),state,"Navigation preserves filters, selection and pending merge choices");
assert.equal(readWeaknessViewState(null).page,1);
assert.equal(readWeaknessViewState({page:-1}).page,1);
assert.deepEqual(readWeaknessViewState({filters:{reasons:["invalid"],query:12}}).filters.reasons,[]);
assert.deepEqual(weaknessPage(29,1),{page:1,pages:3,from:0,to:12});
assert.deepEqual(weaknessPage(29,3),{page:3,pages:3,from:24,to:29});
assert.deepEqual(weaknessPage(4,9),{page:1,pages:1,from:0,to:4});
assert.deepEqual(weaknessPage(0,3),{page:1,pages:1,from:0,to:0});
