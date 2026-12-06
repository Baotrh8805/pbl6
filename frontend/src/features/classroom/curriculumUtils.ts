import type { ExtractionItem, ExtractionStats } from "../../types/api.types.ts";

export interface AiCard {
    term: string;
    reading: string;
    meaning: string;
    hanViet?: string;
}

export interface LessonTemplate {
    title: string;
    cards: AiCard[];
}

/** Split only the supplied cards, preserving order and every card exactly once. */
export function splitCurriculumCards(cards: AiCard[], count: number): LessonTemplate[] {
    if (!cards.length) return [];
    const size = Math.max(1, Math.min(60, cards.length, Math.floor(count) || 1));
    let offset = 0;
    return Array.from({ length: size }, (_, i) => {
        const length = Math.floor(cards.length / size) + (i < cards.length % size ? 1 : 0);
        const part = cards.slice(offset, offset + length);
        offset += length;
        return { title: `Bài ${i + 1}: ${part.slice(0, 3).map((c) => c.term).join(", ")}`, cards: part };
    });
}

export function splitCurriculumBySize(cards: AiCard[], wordsPerLesson: number): LessonTemplate[] {
    const size = Math.max(1, Math.min(500, Math.floor(wordsPerLesson) || 1));
    if (Math.ceil(cards.length / size) > 60) throw new Error("Số từ mỗi bài quá ít: lớp học chỉ hỗ trợ tối đa 60 buổi.");
    const lessons: LessonTemplate[] = [];
    for (let offset = 0; offset < cards.length; offset += size) {
        const part = cards.slice(offset, offset + size);
        lessons.push({ title: `Bài ${lessons.length + 1}: ${part.slice(0, 3).map((card) => card.term).join(", ")}`, cards: part });
    }
    return lessons;
}

export function lessonsFromExtraction(
    items: Array<ExtractionItem & { chapterNo?: number | null }>,
    stats: ExtractionStats | null,
): LessonTemplate[] {
    const valid = items.filter((item) => item.kind === "vocab" && item.term.trim() && item.meaningVi?.trim());
    const toCard = (item: ExtractionItem): AiCard => ({
        term: item.term.trim(), reading: (item.reading || item.term).trim(),
        meaning: item.meaningVi!.trim(), hanViet: item.hanViet?.trim() || undefined,
    });
    if (!valid.length) return [];
    const chapterNumbers = [...new Set(valid.map((item) => item.chapterNo).filter((n): n is number => typeof n === "number" && n > 0))];
    if (chapterNumbers.length > 1 && chapterNumbers.length <= 60) {
        const groups = new Map<number, typeof valid>();
        for (const item of valid) {
            const key = item.chapterNo ?? 0;
            const group = groups.get(key) ?? [];
            group.push(item);
            groups.set(key, group);
        }
        return [...groups].sort(([a], [b]) => a - b).map(([chapter, group]) => ({
            title: stats?.chapters?.find((c) => c.index === chapter)?.title || (chapter > 0 ? `Bài ${chapter}` : "Từ vựng bổ sung"),
            cards: group.map(toCard),
        }));
    }
    return splitCurriculumCards(valid.map(toCard), Math.ceil(valid.length / 30));
}

export function pageRangeError(start: number | undefined, end: number | undefined): string | null {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start! < 1 || end! < 1) {
        return "Vui lòng nhập trang bắt đầu và trang kết thúc của PDF (từ trang 1).";
    }
    return end! < start! ? "Trang kết thúc phải lớn hơn hoặc bằng trang bắt đầu." : null;
}
