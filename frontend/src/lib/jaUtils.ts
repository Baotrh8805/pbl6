import type { ReadingSegment } from "@/types/api.types";

export type FuriganaStyle = "ruby" | "stacked";

// Nhận diện nhãn loại từ hoặc ghi chú đặt trong ngoặc ở đuôi từ (ví dụ: (V), [N], (v1), (adj), (N3), （動）)
export const isPosTag = (str: string): boolean => {
    return /^[[（(【][^\]）)】]+[\]）)】]$/.test(str.trim());
};

export function splitTermPos(term: string): { cleanTerm: string; tag: string } {
    const m = term.match(/\s*([[（(【][^\]）)】]+[\]）)】])\s*$/);
    if (m && m.index != null) {
        return {
            cleanTerm: term.slice(0, m.index).trim(),
            tag: m[1].trim(),
        };
    }
    return { cleanTerm: term.trim(), tag: "" };
}

/** Only Han characters receive ruby; kana and punctuation are literal anchors. */
export const hasRubyKanji = (text: string): boolean => /\p{Script=Han}/u.test(text);

/**
 * Trả về cách đọc hiển thị ở mặt sau thẻ học:
 * nếu thuật ngữ không chứa Kanji và có Katakana, giữ nguyên dạng Katakana của thuật ngữ
 * thay vì hiển thị cách đọc Hiragana; các trường hợp có Kanji hoặc thuần Hiragana giữ nguyên reading.
 */
export function displayCardReading(term: string, reading?: string | null): string {
    const { cleanTerm } = splitTermPos(term);
    if (!hasRubyKanji(cleanTerm) && /\p{Script=Katakana}/u.test(cleanTerm)) {
        return cleanTerm;
    }
    return reading?.trim() ?? "";
}
const kanaKey = (text: string): string => text.normalize("NFKC").replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\p{P}\p{S}\s]/gu, "");
const kanaOnly = (text: string): boolean => /^[\p{Script=Hiragana}\p{Script=Katakana}ー]*$/u.test(text);

export function autoAlignFurigana(term: string, reading?: string | null): ReadingSegment[] {
    const { cleanTerm, tag } = splitTermPos(term);
    const finish = (parts: ReadingSegment[]) => tag ? [...parts, { kanji: tag, kana: tag }] : parts;
    const plain = () => finish([{ kanji: cleanTerm, kana: cleanTerm }]);
    if (!hasRubyKanji(cleanTerm) || !reading?.trim()) return plain();
    const r = kanaKey(splitTermPos(reading).cleanTerm);
    const parts = cleanTerm.match(/[\p{Script=Han}々〆]+|[^\p{Script=Han}々〆]+/gu) ?? [];
    if (!r || !kanaOnly(r) || r.length > 500 || parts.length > 100 || parts.some(p => !hasRubyKanji(p) && !kanaOnly(kanaKey(p)))) return plain();
    const memo = new Map<string, ReadingSegment[][]>();
    const align = (index: number, offset: number): ReadingSegment[][] => {
        if (index === parts.length) return offset === r.length ? [[]] : [];
        const key = `${index}:${offset}`;
        const cached = memo.get(key);
        if (cached) return cached;
        const text = parts[index];
        const found: ReadingSegment[][] = [];
        if (!hasRubyKanji(text)) {
            const literal = kanaKey(text);
            if (r.startsWith(literal, offset)) for (const tail of align(index + 1, offset + literal.length)) found.push([{ kanji: text, kana: text }, ...tail]);
        } else {
            const anchor = index + 1 < parts.length ? kanaKey(parts[index + 1]) : null;
            for (let end = offset + 1; end <= r.length && found.length < 2; end++) {
                if (anchor === null && end !== r.length || anchor && !r.startsWith(anchor, end)) continue;
                for (const tail of align(index + 1, end)) {
                    found.push([{ kanji: text, kana: r.slice(offset, end) }, ...tail]);
                    if (found.length >= 2) break;
                }
            }
        }
        memo.set(key, found);
        return found;
    };
    const solutions = align(0, 0);
    // Ambiguous or mismatched input must not assign a guessed reading to the wrong character.
    return solutions.length === 1 ? finish(solutions[0]) : plain();
}

export function furiganaSegments(term: string, reading?: string | null, supplied?: ReadingSegment[] | null): ReadingSegment[] {
    const { cleanTerm } = splitTermPos(term);
    const valid = supplied?.length && supplied.filter(s => !isPosTag(s.kanji)).map(s => s.kanji).join("").trim() === cleanTerm &&
        supplied.every(s => hasRubyKanji(s.kanji) || isPosTag(s.kanji) || !s.kana || kanaKey(s.kanji) === kanaKey(s.kana));
    return valid && supplied ? supplied.flatMap(s => isPosTag(s.kanji) ? [{ kanji: s.kanji, kana: s.kanji }] : autoAlignFurigana(s.kanji, s.kana)) : autoAlignFurigana(term, reading);
}
