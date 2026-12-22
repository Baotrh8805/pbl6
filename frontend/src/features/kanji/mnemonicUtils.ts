// Mẹo nhớ chữ Hán (C4, hợp đồng đợt 2 §4): nhãn trạng thái (màn duyệt của admin) và nguồn mẹo trên thẻ bộ thủ.
// Hàm thuần, không gọi API / DOM -> kiểm được bằng scripts/selfcheck/learner.ts.
import type { MnemonicStatus, RadicalMnemonicSource } from "../../types/learner.types.ts";

const asRecord = (v: unknown): Record<string, unknown> | null =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export const MNEMONIC_STATUS_LABELS: Record<MnemonicStatus, string> = {
    PENDING: "Chờ duyệt",
    APPROVED: "Đã duyệt",
    REJECTED: "Đã từ chối",
};

// ---- Thẻ bộ thủ (/api/nlp/radicals/cards) --------------------------------------------------------------------------

const isRadicalSource = (v: unknown): v is RadicalMnemonicSource => v === "approved" || v === "template" || v === "gemini";

/**
 * Nguồn mẹo từng chữ trong response thẻ bộ thủ. parseRadicalCards (lib/kanjiUtils) chỉ nhận "gemini" | "template" nên bỏ
 * mất "approved" mà server đợt 2 gửi; đọc riêng ở đây để thẻ hiện được nhãn "Đã duyệt". Chữ không có mẹo bị bỏ qua.
 */
export function parseRadicalMnemonicSources(raw: unknown): Record<string, RadicalMnemonicSource> {
    const out: Record<string, RadicalMnemonicSource> = {};
    for (const item of list(asRecord(raw)?.items)) {
        const c = asRecord(item);
        const kanji = c ? strOrNull(c.kanji) : null;
        if (!c || !kanji || !strOrNull(c.mnemonicVi) || kanji in out) continue;
        const source = typeof c.mnemonicSource === "string" ? c.mnemonicSource.trim().toLowerCase() : null;
        if (isRadicalSource(source)) out[kanji] = source;
    }
    return out;
}

export const radicalMnemonicSourceLabel = (source: RadicalMnemonicSource | null | undefined): string | null =>
    source === "approved"
        ? "Đã duyệt"
        : source === "template"
          ? "Mẹo gợi ý tự động"
          : source === "gemini"
            ? "Mẹo do AI viết"
            : null;
