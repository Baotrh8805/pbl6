import assert from "node:assert/strict";
import { apiClient } from "../../src/services/apiClient.ts";
import { parseCurriculumFromFile } from "../../src/features/classroom/aiCurriculumParser.ts";

const storage = { getItem: () => null } as unknown as Storage;
Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
Object.defineProperty(globalThis, "sessionStorage", { value: storage, configurable: true });
const requests: string[] = [];
let empty = false;
apiClient.defaults.adapter = async (config) => {
    requests.push(`${config.method} ${config.url}`);
    let data: unknown;
    if (config.method === "post") {
        assert.ok(config.data instanceof FormData);
        const options = JSON.parse(config.data.get("options") as string);
        assert.equal(options.startPage, 5);
        assert.equal(options.endPage, 8);
        assert.equal(options.splitChapters, true);
        data = { id: "real-ocr-job", stage: "TEXT", status: "RUNNING" };
    } else if (config.url?.endsWith("/items")) {
        data = empty ? [] : [{ kind: "vocab", term: "留守", reading: "るす", meaningVi: "vắng nhà", chapterNo: 1 }];
    } else {
        data = { id: "real-ocr-job", stage: "DONE", status: "DONE", stats: null };
    }
    return { data, status: 200, statusText: "OK", headers: {}, config };
};
const pdf = new File(["PDF fixture"], "Minna_N3.pdf", { type: "application/pdf" });
const result = await parseCurriculumFromFile(pdf, { startPage: 5, endPage: 8 });
assert.deepEqual(result.lessons.flatMap((lesson) => lesson.cards.map((card) => card.term)), ["留守"]);
assert.deepEqual(requests, ["post /extractions", "get /extractions/real-ocr-job", "get /extractions/real-ocr-job/items"]);
empty = true;
await assert.rejects(parseCurriculumFromFile(pdf, { startPage: 5, endPage: 8 }), /Không tìm thấy từ vựng/);
await assert.rejects(parseCurriculumFromFile(pdf, { startPage: 8, endPage: 5 }), /Trang kết thúc/);
console.log("Classroom OCR request checks passed");
