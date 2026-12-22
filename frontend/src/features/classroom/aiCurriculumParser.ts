import { createExtraction, fetchExtraction, fetchExtractionItems } from "../../services/extractionService.ts";
import { defaultOptions } from "../extraction/extractionUtils.ts";
import type { ExtractionStage } from "../../types/api.types.ts";
import { lessonsFromExtraction, pageRangeError, type LessonTemplate } from "./curriculumUtils.ts";
export type { AiCard, LessonTemplate } from "./curriculumUtils.ts";

interface ParseCurriculumOptions {
    userLevel?: string;
    startPage?: number;
    endPage?: number;
    onStage?: (stage: ExtractionStage) => void;
    /** Huỷ khi người dùng đóng modal: dừng vòng chờ OCR thay vì gọi tiếp mỗi 1,5 giây. */
    signal?: AbortSignal;
}

export interface ParsedCurriculumResult {
    curriculumTitle: string;
    totalLessons: number;
    lessons: LessonTemplate[];
}

/** Use the same OCR/extraction API as the personal learning-path designer. No template fallback. */
export async function parseCurriculumFromFile(file: File, config: ParseCurriculumOptions = {}): Promise<ParsedCurriculumResult> {
    const isPdf = file.name.toLowerCase().endsWith(".pdf");
    if (isPdf) {
        const error = pageRangeError(config.startPage, config.endPage);
        if (error) throw new Error(error);
    }
    let job = await createExtraction({ file, options: {
        ...defaultOptions(config.userLevel),
        levelFilter: "all", includeGrammar: false, meaningLang: "vi", splitChapters: true,
        ...(isPdf ? { startPage: config.startPage, endPage: config.endPage } : {}),
    } });
    config.onStage?.(job.stage);
    while (job.status === "QUEUED" || job.status === "RUNNING") {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        config.signal?.throwIfAborted();
        job = await fetchExtraction(job.id);
        config.onStage?.(job.stage);
    }
    if (job.status !== "DONE") throw new Error(job.errorMessage || "Không thể đọc/bóc tách tài liệu. Vui lòng thử lại.");
    const lessons = lessonsFromExtraction(await fetchExtractionItems(job.id), job.stats);
    if (!lessons.length) throw new Error("Không tìm thấy từ vựng có nghĩa tiếng Việt trong các trang đã chọn. Hãy kiểm tra lại phạm vi trang hoặc tài liệu.");
    return { curriculumTitle: file.name, totalLessons: lessons.length, lessons };
}
