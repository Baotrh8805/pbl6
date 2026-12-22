import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DocumentExtractionProgress } from "@/features/extraction/components/DocumentExtractionProgress";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { extractErrorMessage } from "@/services/apiClient";
import { createCurriculumLearningPath } from "@/services/learningPathService";
import {
  createExtraction,
  fetchExtraction,
  fetchExtractionItems,
} from "@/services/extractionService";
import { useAuth } from "@/context/useAuth";
import { dayKey } from "@/lib/learningStats";
import { runOnce } from "@/lib/inFlight";
import type { Deck, ExtractionItem, ExtractionOptions, ExtractionStage } from "@/types/api.types";
import { ExistingDeckSourcePicker } from "./ExistingDeckSourcePicker";
import { existingDeckCurriculum } from "../existingDeckCurriculum";
import { loadSavedOptions, saveOptions } from "@/features/extraction/extractionUtils";
import { SourceFields, type UploadSource } from "@/features/extraction/components/SourceFields";
import { ExtractionOptionsFields } from "@/features/extraction/components/ExtractionOptionsFields";
import { ALL_WEEK } from "../roadmapUtils";
import {
  WEEKDAYS,
  calculateDates,
  formatDateVN,
  formatDateWithWeekdayVN,
  computeBalancedDailyCounts,
} from "@/features/insights/remedialPreview";
import { ExpandableInput } from "@/features/insights/components/PreviewRemedialDeckModal";
import { ReviewCardsModal } from "./ReviewCardsModal";
import type { AiCard } from "@/features/classroom/aiCurriculumParser";

interface CreateLearningPathModalProps {
  isOpen: boolean;
  onClose: () => void;
  initial?: { days?: number; title?: string };
}

export interface CurriculumCardItem extends AiCard {
  dayIndex: number;
}

export interface CurriculumChapterDraft {
  key: string;
  title: string;
  orderIndex: number;
  cards: CurriculumCardItem[];
}

export interface CurriculumReviewCard {
  term: string;
  reading?: string;
  meaning: string;
  sourceChapterTitle: string;
  learnedDay: number;
  cycleDays: number;
}

export interface CurriculumDailySummary {
  dayNum: number;
  scheduledDate: string | null;
  dateLabel: string;
  lessonItems: {
    chapterIndex: number;
    chapterKey: string;
    chapterTitle: string;
    cardsOnDay: CurriculumCardItem[];
    isContinuation: boolean;
  }[];
  newCardsCount: number;
  reviewCards: CurriculumReviewCard[];
  reviewCount: number;
  totalLoad: number;
}

function selectedDaysToMask(days: number[]): string {
  const mapping = [1, 2, 3, 4, 5, 6, 0];
  const mask = mapping.map((d) => (days.includes(d) ? "1" : "0")).join("");
  return mask === "0000000" ? ALL_WEEK : mask;
}

function buildCurriculumChapters(
  allCards: AiCard[],
  numLessons: number,
  totalDays: number,
  rawItems: Array<ExtractionItem & { chapterNo?: number | null }>,
  stats: any,
  preferOriginalChapters: boolean
): CurriculumChapterDraft[] {
  const N = allCards.length;
  if (N === 0) return [];

  const validDays = Math.max(3, Math.min(365, totalDays));
  const dailyCounts = computeBalancedDailyCounts(N, validDays);
  const cardDays: number[] = [];
  for (let d = 1; d <= validDays; d++) {
    const count = dailyCounts[d - 1] || 0;
    for (let c = 0; c < count; c++) {
      cardDays.push(d);
    }
  }
  while (cardDays.length < N) {
    cardDays.push(validDays);
  }

  const cardsByChapter = new Map<number, typeof rawItems>();
  for (const it of rawItems) {
    if (typeof it.chapterNo === "number" && it.chapterNo > 0) {
      const list = cardsByChapter.get(it.chapterNo) || [];
      list.push(it);
      cardsByChapter.set(it.chapterNo, list);
    }
  }

  const chapters: CurriculumChapterDraft[] = [];

  if (preferOriginalChapters && cardsByChapter.size > 1) {
    const chNumbers = Array.from(cardsByChapter.keys()).sort((a, b) => a - b);
    let cardIdx = 0;
    for (let k = 0; k < chNumbers.length; k++) {
      const chNum = chNumbers[k];
      const chItems = (cardsByChapter.get(chNum) || []).filter(
        (it) => (it.meaningVi || "").trim().length > 0 && (it.term || "").trim().length > 0
      );
      if (chItems.length === 0) continue;
      const foundStat = (stats?.chapters || []).find((c: any) => c.index === chNum);
      const chTitle = foundStat?.title || `Bài ${chNum}`;
      const mappedCards: CurriculumCardItem[] = chItems.map((it) => {
        const assignedDay = cardDays[cardIdx] || validDays;
        cardIdx++;
        return {
          term: it.term.trim(),
          reading: (it.reading || it.term).trim(),
          meaning: (it.meaningVi || "").trim(),
          hanViet: it.hanViet?.trim() || undefined,
          dayIndex: assignedDay,
        };
      });
      chapters.push({
        key: `chap-${chNum}-${k + 1}`,
        title: chTitle,
        orderIndex: k + 1,
        cards: mappedCards,
      });
    }
  } else {
    const validLessons = Math.max(1, Math.min(N, Math.min(150, numLessons)));
    const baseCount = Math.floor(N / validLessons);
    const remainder = N % validLessons;

    let cardIdx = 0;
    for (let i = 0; i < validLessons; i++) {
      const count = baseCount + (i < remainder ? 1 : 0);
      const chapterCardsSlice = allCards.slice(cardIdx, cardIdx + count);
      const scheduledCards: CurriculumCardItem[] = chapterCardsSlice.map((c, cIdx) => ({
        ...c,
        dayIndex: cardDays[cardIdx + cIdx] || validDays,
      }));
      cardIdx += count;

      const sampleWords = scheduledCards.slice(0, 3).map((s) => s.term).join(", ");
      const defaultTitle = `Bài ${i + 1}: ${sampleWords ? `${sampleWords}...` : `Bài học ${i + 1}`}`;

      chapters.push({
        key: `chap-${i + 1}`,
        title: defaultTitle,
        orderIndex: i + 1,
        cards: scheduledCards,
      });
    }
  }

  return chapters;
}

const STANDARD_MILESTONES = [1, 3, 7, 14] as const;

function calculateCurriculumDailySummaries(
  chapters: CurriculumChapterDraft[],
  totalDays: number,
  dates: string[]
): CurriculumDailySummary[] {
  const validDays = Math.max(3, Math.min(365, totalDays));

  // 1. Tạo danh sách các sự kiện ôn tập chuẩn theo đúng 4 mốc: 1 ngày, 3 ngày, 7 ngày, 14 ngày
  interface ReviewEvent {
    cardId: string;
    term: string;
    reading?: string;
    meaning: string;
    sourceChapterTitle: string;
    chapterIndex: number;
    learnedDay: number;
    milestone: number; // 1 | 3 | 7 | 14
    targetDay: number;
  }

  const allEvents: ReviewEvent[] = [];

  for (let chIdx = 0; chIdx < chapters.length; chIdx++) {
    const ch = chapters[chIdx];
    for (let cIdx = 0; cIdx < ch.cards.length; cIdx++) {
      const card = ch.cards[cIdx];
      const ld = card.dayIndex;
      const cardId = `${chIdx}_${cIdx}_${card.term}`;
      for (const m of STANDARD_MILESTONES) {
        const targetDay = ld + m;
        if (targetDay <= validDays) {
          allEvents.push({
            cardId,
            term: card.term,
            reading: card.reading,
            meaning: card.meaning,
            sourceChapterTitle: ch.title,
            chapterIndex: chIdx,
            learnedDay: ld,
            milestone: m,
            targetDay,
          });
        }
      }
    }
  }

  // 2. Thống kê số thẻ học mới/tiếp theo từng ngày
  const newCardsPerDay = new Array(validDays + 1).fill(0);
  for (const ch of chapters) {
    for (const c of ch.cards) {
      if (c.dayIndex >= 1 && c.dayIndex <= validDays) {
        newCardsPerDay[c.dayIndex]++;
      }
    }
  }

  // 3. Phân bổ các sự kiện ôn tập theo cơ chế Spillover (Đẩy lui khi quá tải, giữ nguyên mốc 1, 3, 7, 14)
  // Cho phép ôn tập từ 2 bài học trở lên trong cùng một ngày nếu đến hạn.
  const reviewsByDay = new Map<number, CurriculumReviewCard[]>();
  for (let d = 1; d <= validDays; d++) {
    reviewsByDay.set(d, []);
  }

  let unassignedEvents = [...allEvents];

  for (let d = 2; d <= validDays; d++) {
    const daysRemaining = validDays - d + 1;
    // Tìm các sự kiện đã đến hạn tính đến ngày d (bao gồm cả các sự kiện bị dồn từ các ngày trước)
    const dueEvents = unassignedEvents.filter((e) => e.targetDay <= d);

    // Tính hạn mức ôn tập hợp lý trong ngày d để cân bằng tải (học mới + ôn tập)
    const avgRemainingNeeded = Math.ceil(unassignedEvents.length / daysRemaining);
    let dayCap = Math.max(15, avgRemainingNeeded);
    if (d === validDays) {
      dayCap = 999999; // Ngày cuối nhận toàn bộ thẻ còn lại để không bỏ sót từ nào
    } else {
      dayCap = Math.min(50, Math.max(dayCap, dueEvents.length > 40 ? 40 : 20));
    }

    // Sắp xếp các sự kiện ôn tập:
    // 1. Quá hạn từ hôm trước đẩy sang được ưu tiên xếp trước (targetDay nhỏ hơn)
    // 2. Mốc nhỏ ưu tiên trước (Mốc 1 ngày -> 3 ngày -> 7 ngày -> 14 ngày)
    // 3. Gom theo bài học (chapterIndex) để từ cùng bài được gom cạnh nhau
    dueEvents.sort((a, b) => {
      if (a.targetDay !== b.targetDay) return a.targetDay - b.targetDay;
      if (a.milestone !== b.milestone) return a.milestone - b.milestone;
      return a.chapterIndex - b.chapterIndex;
    });

    const dayList: CurriculumReviewCard[] = [];
    const scheduledCardIds = new Set<string>();

    for (const ev of dueEvents) {
      if (dayList.length >= dayCap) break;
      // Tránh ôn 1 từ 2 lần trong cùng 1 buổi
      if (scheduledCardIds.has(ev.cardId)) continue;

      dayList.push({
        term: ev.term,
        reading: ev.reading,
        meaning: ev.meaning,
        sourceChapterTitle: ev.sourceChapterTitle,
        learnedDay: ev.learnedDay,
        cycleDays: ev.milestone, // GIỮ NGUYÊN MỐC GỐC 1, 3, 7, 14 DÙ ĐƯỢC ĐẨY LÙI SANG NGÀY HÔM SAU
      });
      scheduledCardIds.add(ev.cardId);

      const idx = unassignedEvents.indexOf(ev);
      if (idx !== -1) unassignedEvents.splice(idx, 1);
    }

    reviewsByDay.set(d, dayList);
  }

  // Đảm bảo 100% sự kiện được phân bổ, không từ nào bị bỏ sót
  if (unassignedEvents.length > 0) {
    for (const ev of unassignedEvents) {
      let bestDay = validDays;
      let minRev = 999999;
      for (let d = ev.learnedDay + 1; d <= validDays; d++) {
        const c = reviewsByDay.get(d)?.length || 0;
        if (c < minRev) {
          minRev = c;
          bestDay = d;
        }
      }
      const list = reviewsByDay.get(bestDay) || [];
      list.push({
        term: ev.term,
        reading: ev.reading,
        meaning: ev.meaning,
        sourceChapterTitle: ev.sourceChapterTitle,
        learnedDay: ev.learnedDay,
        cycleDays: ev.milestone,
      });
      reviewsByDay.set(bestDay, list);
    }
  }

  const summaries: CurriculumDailySummary[] = [];

  for (let d = 1; d <= validDays; d++) {
    const dateStr = dates[d - 1] || null;
    const dateLabel = dateStr ? formatDateWithWeekdayVN(dateStr) : `Buổi ${d}`;

    const lessonItems = chapters
      .map((ch, chIdx) => {
        const cardsOnDay = ch.cards.filter((c) => c.dayIndex === d);
        const allDaysOfChapter = Array.from(new Set(ch.cards.map((c) => c.dayIndex))).sort((a, b) => a - b);
        const isContinuation = allDaysOfChapter.length > 0 && d > allDaysOfChapter[0];
        return {
          chapterIndex: chIdx + 1,
          chapterKey: ch.key,
          chapterTitle: ch.title,
          cardsOnDay,
          isContinuation,
        };
      })
      .filter((item) => item.cardsOnDay.length > 0);

    const newCardsCount = lessonItems.reduce((sum, item) => sum + item.cardsOnDay.length, 0);
    const reviewCards = reviewsByDay.get(d) || [];

    summaries.push({
      dayNum: d,
      scheduledDate: dateStr,
      dateLabel,
      lessonItems,
      newCardsCount,
      reviewCards,
      reviewCount: reviewCards.length,
      totalLoad: newCardsCount + reviewCards.length,
    });
  }

  return summaries;
}

export const CreateLearningPathModal: React.FC<CreateLearningPathModalProps> = (props) =>
  props.isOpen ? <CreateLearningPathModalBody {...props} /> : null;

const CreateLearningPathModalBody: React.FC<CreateLearningPathModalProps> = ({
  isOpen,
  onClose,
  initial,
}) => {
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  // Body chỉ mount khi modal mở: đóng modal thì vòng chờ OCR dừng, không gọi tiếp /extractions/{id}
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Step 1 vs Step 2
  const [step, setStep] = useState<1 | 2>(1);

  // Form Inputs (Step 1)
  const [source, setSource] = useState<UploadSource>("file");
  const [existingSource, setExistingSource] = useState<"folder" | "decks" | null>(null);
  const [existingDecks, setExistingDecks] = useState<Deck[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [startDate, setStartDate] = useState(() => dayKey(new Date()));
  const [title, setTitle] = useState(initial?.title ?? "");
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0]);
  const [options, setOptions] = useState<ExtractionOptions>(() => loadSavedOptions(userProfile?.jlptLevel));
  const [startPage, setStartPage] = useState<number | undefined>(undefined);
  const [endPage, setEndPage] = useState<number | undefined>(undefined);

  // Step 2 Data
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [ocrStage, setOcrStage] = useState<ExtractionStage | "READ">("READ");
  const [sourceName, setSourceName] = useState("");
  const [numDays, setNumDays] = useState(14);
  const [daysInput, setDaysInput] = useState("14");
  const [numLessons, setNumLessons] = useState(14);
  const [lessonsInput, setLessonsInput] = useState("14");
  const [originalChapterCount, setOriginalChapterCount] = useState(0);
  const [chapters, setChapters] = useState<CurriculumChapterDraft[]>([]);
  const [allExtractedCards, setAllExtractedCards] = useState<AiCard[]>([]);
  const [editingChapterIdx, setEditingChapterIdx] = useState<number | null>(null);
  const [viewingReviewDay, setViewingReviewDay] = useState<CurriculumDailySummary | null>(null);
  const [rawExtractionItems, setRawExtractionItems] = useState<Array<ExtractionItem & { chapterNo?: number | null }>>([]);
  const [extractionStats, setExtractionStats] = useState<any>(null);

  // Master-detail & phân trang cho Bước 2 (bỏ thanh cuộn)
  const [selectedDayNum, setSelectedDayNum] = useState(1);
  const [dayPage, setDayPage] = useState(1);
  const [lessonPage, setLessonPage] = useState(1);
  const [reviewChapPage, setReviewChapPage] = useState(1);

  // Errors & Loading
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(new Set<string>());

  const toggleDay = (dayId: number) => {
    setSelectedDays((prev) => {
      let next: number[];
      if (prev.includes(dayId)) {
        if (prev.length <= 1) return prev; // ít nhất 1 ngày
        next = prev.filter((d) => d !== dayId);
      } else {
        next = [...prev, dayId];
      }
      return next;
    });
  };

  const initializeDesign = (rawItems: typeof rawExtractionItems, stats: typeof extractionStats) => {
    const allCards: AiCard[] = rawItems.map((it) => ({
      term: it.term.trim(),
      reading: (it.reading || it.term).trim(),
      meaning: (it.meaningVi || "").trim(),
      hanViet: it.hanViet?.trim() || undefined,
    }));
    setAllExtractedCards(allCards);


    setRawExtractionItems(rawItems);
    setExtractionStats(stats);

    // Đếm số chương gốc
    const detectedChapters = new Set<number>();
    for (const it of rawItems) {
      if (typeof it.chapterNo === "number" && it.chapterNo > 0) {
        detectedChapters.add(it.chapterNo);
      }
    }
    const origCount = detectedChapters.size;
    setOriginalChapterCount(origCount);

    // Gợi ý số ngày và số bài ban đầu
    const defaultDays = Math.max(3, Math.min(60, Math.ceil(allCards.length / 25)));
    const defaultLessons = origCount > 1 ? origCount : Math.max(1, Math.min(30, Math.ceil(allCards.length / 30)));

    setNumDays(defaultDays);
    setDaysInput(String(defaultDays));
    setNumLessons(defaultLessons);
    setLessonsInput(String(defaultLessons));

    const generatedChapters = buildCurriculumChapters(
      allCards,
      defaultLessons,
      defaultDays,
      rawItems,
      stats,
      origCount > 1
    );

    if (generatedChapters.length === 0) {
      throw new Error("Không có thẻ từ vựng nào được tạo từ tài liệu này.");
    }

    setChapters(generatedChapters);
    setStep(2);
  };

  // Step 1 -> Analyze & OCR thực tế qua backend -> Step 2
  const handleProceedToDesign = async () => {
    if (existingSource) {
      if (!existingDecks.length) { setError("Hãy chọn ít nhất một bộ thẻ để tạo lộ trình."); return; }
      try {
        const prepared = existingDeckCurriculum(existingDecks);
        if (!prepared.items.length) throw new Error("Các bộ đã chọn chưa có từ vựng có nghĩa để tạo lộ trình.");
        setError(null);
        setSourceName(existingDecks.length === 1 ? existingDecks[0].title : `Lộ trình từ ${existingDecks.length} bộ thẻ`);
        initializeDesign(prepared.items, prepared.stats);
      } catch (err) { setError(extractErrorMessage(err)); }
      return;
    }
    if (source === "file" && !file) {
      setError("Hãy chọn tệp cần bóc tách.");
      return;
    }
    if (source === "text" && !text.trim()) {
      setError("Hãy dán văn bản tiếng Nhật.");
      return;
    }
    setError(null);
    setIsAnalyzing(true);
    setOcrStage("READ");

    try {
      saveOptions(options);
      const detectedName = source === "file" && file ? file.name : (title.trim() || "Văn bản bóc tách");
      setSourceName(detectedName);

      // 1. Gọi backend bóc tách & OCR tài liệu thực tế
      const job = await createExtraction({
        file: source === "file" ? file : null,
        text: source === "text" ? text : null,
        options: {
          ...options,
          splitChapters: true,
          ...(source === "file" && file?.name.toLowerCase().endsWith(".pdf")
            ? {
                startPage: startPage || undefined,
                endPage: endPage || undefined,
              }
            : {}),
        } as any,
      });

      // 2. Chờ hệ thống OCR & bóc tách hoàn tất
      let currentJob = job;
      while (currentJob.status === "QUEUED" || currentJob.status === "RUNNING") {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (!mounted.current) return;
        currentJob = await fetchExtraction(currentJob.id);
        if (currentJob.stage) {
          setOcrStage(currentJob.stage);
        }
      }

      if (currentJob.status === "FAILED") {
        throw new Error(currentJob.errorMessage || "Không thể bóc tách tài liệu.");
      }

      // 3. Lấy kết quả các thẻ từ vựng thực tế được bóc tách
      const itemsResponse = await fetchExtractionItems(currentJob.id);
      const rawItemsList: Array<ExtractionItem & { chapterNo?: number | null }> = (itemsResponse as any) || [];

      // Lọc bỏ các từ không có nghĩa tiếng Việt (chỉ giữ lại từ nhận diện thành công có đầy đủ nghĩa)
      const rawItems = rawItemsList.filter((it) => {
        const vi = (it.meaningVi || "").trim();
        const term = (it.term || "").trim();
        return term.length > 0 && vi.length > 0;
      });

      if (!rawItems || rawItems.length === 0) {
        throw new Error(
          "Không trích xuất được từ vựng tiếng Nhật nào có nghĩa tiếng Việt từ tài liệu đã chọn. Vui lòng kiểm tra lại file tải lên hoặc nội dung văn bản."
        );
      }

      initializeDesign(rawItems, currentJob.stats);
    } catch (err: any) {
      console.error("Lỗi phân tích tài liệu:", err);
      setError(extractErrorMessage(err) || err.message || "Không thể phân tích tài liệu.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Step 2: Đổi số ngày học
  const handleDaysChange = (valStr: string) => {
    setDaysInput(valStr);
    const parsed = parseInt(valStr, 10);
    if (!isNaN(parsed) && parsed >= 3 && parsed <= 365) {
      setNumDays(parsed);
      const updated = buildCurriculumChapters(
        allExtractedCards,
        numLessons,
        parsed,
        rawExtractionItems,
        extractionStats,
        numLessons === originalChapterCount && originalChapterCount > 1
      );
      setChapters(updated);
    }
  };

  const handleDaysBlur = () => {
    const parsed = parseInt(daysInput, 10);
    const valid = isNaN(parsed) ? 14 : Math.max(3, Math.min(365, parsed));
    setNumDays(valid);
    setDaysInput(String(valid));
    const updated = buildCurriculumChapters(
      allExtractedCards,
      numLessons,
      valid,
      rawExtractionItems,
      extractionStats,
      numLessons === originalChapterCount && originalChapterCount > 1
    );
    setChapters(updated);
  };

  // Step 2: Đổi số bài học muốn chia
  const handleLessonsChange = (valStr: string) => {
    setLessonsInput(valStr);
    const parsed = parseInt(valStr, 10);
    const maxL = Math.max(1, Math.min(150, allExtractedCards.length));
    if (!isNaN(parsed) && parsed >= 1 && parsed <= maxL) {
      setNumLessons(parsed);
      const updated = buildCurriculumChapters(
        allExtractedCards,
        parsed,
        numDays,
        rawExtractionItems,
        extractionStats,
        parsed === originalChapterCount && originalChapterCount > 1
      );
      setChapters(updated);
    }
  };

  const handleLessonsBlur = () => {
    const parsed = parseInt(lessonsInput, 10);
    const maxL = Math.max(1, Math.min(150, allExtractedCards.length));
    const valid = isNaN(parsed) ? Math.min(14, maxL) : Math.max(1, Math.min(maxL, parsed));
    setNumLessons(valid);
    setLessonsInput(String(valid));
    const updated = buildCurriculumChapters(
      allExtractedCards,
      valid,
      numDays,
      rawExtractionItems,
      extractionStats,
      valid === originalChapterCount && originalChapterCount > 1
    );
    setChapters(updated);
  };

  // Step 2: Sửa tiêu đề chương học
  const handleChapterTitleChange = (idx: number, newTitle: string) => {
    setChapters((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], title: newTitle };
      return next;
    });
  };

  // Step 2: Finish & Create Active Roadmap
  const handleFinishCreate = async () => {
    setError(null);
    setSaving(true);
    try {
      const mask = selectedDaysToMask(selectedDays);

      const validChapters = chapters
        .filter((ch) => ch.cards && ch.cards.length > 0)
        .map((ch, idx) => ({
          title: (ch.title.trim() || `Bài ${idx + 1}`).slice(0, 100),
          dayIndex: Math.max(1, Math.min(numDays, ch.cards[0]?.dayIndex || idx + 1)),
          cards: ch.cards.map((c) => ({
            term: (c.term || "").trim() || "Từ vựng",
            reading: (c.reading || c.term || "").trim() || null,
            meaning: (c.meaning || "").trim() || (c.term || "").trim() || "Từ vựng",
            hanViet: c.hanViet ? c.hanViet.trim() : null,
            level: userProfile?.jlptLevel || "N5",
            dayIndex: Math.max(1, Math.min(numDays, c.dayIndex || 1)),
          })),
        }));

      if (validChapters.length === 0) {
        throw new Error("Không có bài học hoặc thẻ từ vựng nào hợp lệ để tạo lộ trình.");
      }

      const path = await createCurriculumLearningPath({
        title: (title.trim() || sourceName || "Lộ trình học tập").slice(0, 100),
        sourceName: (sourceName || "").slice(0, 255),
        totalDays: numDays,
        startDate,
        studyDays: mask,
        dailyCap: undefined,
        chapters: validChapters,
      });

      onClose();
      navigate(`/roadmap/${encodeURIComponent(path.id)}`);
    } catch (err: any) {
      console.error("Lỗi khi tạo lộ trình:", err);
      setError(extractErrorMessage(err) || err.message || "Không thể tạo lộ trình. Vui lòng thử lại.");
      setSaving(false);
    }
  };

  // Tính ngày và tóm tắt theo thời gian thực
  const calculatedDates = useMemo(
    () => calculateDates(startDate, selectedDays, numDays),
    [startDate, selectedDays, numDays]
  );

  const endDateStr = calculatedDates.length > 0 ? formatDateVN(calculatedDates[calculatedDates.length - 1]) : "";

  const dailySummaries = useMemo(
    () => calculateCurriculumDailySummaries(chapters, numDays, calculatedDates),
    [chapters, numDays, calculatedDates]
  );

  const DAYS_PER_PAGE = 10;
  const totalDayPages = Math.max(1, Math.ceil(dailySummaries.length / DAYS_PER_PAGE));
  const safeDayPage = Math.min(dayPage, totalDayPages);
  const pagedDays = useMemo(
    () => dailySummaries.slice((safeDayPage - 1) * DAYS_PER_PAGE, safeDayPage * DAYS_PER_PAGE),
    [dailySummaries, safeDayPage]
  );
  const activeSummary = useMemo(
    () => dailySummaries.find((s) => s.dayNum === selectedDayNum) ?? dailySummaries[0] ?? null,
    [dailySummaries, selectedDayNum]
  );

  const LESSONS_PER_PAGE = 3;
  const REVIEW_CHAPS_PER_PAGE = 4;

  const existingDeckCardTotal = useMemo(
    () => existingDecks.reduce((sum, d) => sum + d.cards.length, 0),
    [existingDecks]
  );

  return (
    <>
      <Modal
        isOpen={isOpen && editingChapterIdx === null}
        onClose={onClose}
        icon="alt_route"
        size="5xl"
        title={step === 1 ? "Tạo lộ trình học tập" : "Thiết kế lộ trình học (Bước 2/2)"}
        closeOnBackdrop={!saving && !isAnalyzing}
        footer={
          step === 1 ? (
            <>
              <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={saving || isAnalyzing}>
                Hủy
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void runOnce(inFlight.current, "analyze", handleProceedToDesign)}
                isLoading={isAnalyzing}
                disabled={saving}
              >
                {isAnalyzing ? "Đang phân tích..." : "Tiếp tục: Thiết kế lộ trình →"}
              </Button>
            </>
          ) : (
            <div className="flex flex-col gap-2.5 w-full">
              {error && (
                <div role="alert" className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center gap-1.5 shadow-2xs">
                  <span className="material-symbols-outlined text-[16px] shrink-0 text-red-600">error</span>
                  <span className="truncate">{error}</span>
                </div>
              )}
              <div className="flex items-center justify-between w-full">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setStep(1)}
                  disabled={saving}
                  className="flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                  Quay lại
                </Button>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={saving}>
                    Hủy bỏ
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void runOnce(inFlight.current, "createCurriculum", handleFinishCreate)}
                    isLoading={saving}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold"
                  >
                    <span className="material-symbols-outlined text-[16px] mr-1">check_circle</span>
                    {saving ? "Đang tạo lộ trình..." : "Hoàn tất & Tạo lộ trình"}
                  </Button>
                </div>
              </div>
            </div>
          )
        }
      >
        {error && (
          <p role="alert" className="p-3 mb-3 rounded-lg bg-error/10 border border-error/20 text-error text-body-sm">
            {error}
          </p>
        )}

        {step === 1 ? (
          <div>
            {isAnalyzing ? (
              <DocumentExtractionProgress stage={ocrStage} filename={file?.name} startPage={startPage} endPage={file?.name.toLowerCase().endsWith(".pdf") ? endPage : undefined} />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* CỘT TRÁI: CHỌN NGUỒN DỮ LIỆU */}
                <div className="lg:col-span-7 flex flex-col gap-3">
                  <div role="tablist" aria-label="Nguồn tạo lộ trình" className="flex flex-wrap gap-1 p-1 rounded-lg bg-surface-container-low w-fit">
                    {([{ key: "file", label: "Tải file" }, { key: "text", label: "Dán văn bản" }, { key: "folder", label: "Chọn thư mục" }, { key: "decks", label: "Chọn bộ thẻ" }] as const).map(tab => (
                      <button key={tab.key} type="button" role="tab" aria-selected={(existingSource ?? source) === tab.key}
                        onClick={() => { if ((existingSource ?? source) === tab.key) return; setError(null); setExistingDecks([]); if (tab.key === "file" || tab.key === "text") { setSource(tab.key); setExistingSource(null); } else setExistingSource(tab.key); }}
                        className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors cursor-pointer ${(existingSource ?? source) === tab.key ? "bg-white text-primary shadow-xs" : "text-on-surface-variant hover:text-on-surface"}`}>
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {existingSource ? (
                    <ExistingDeckSourcePicker key={existingSource} mode={existingSource} onChange={setExistingDecks} />
                  ) : (
                    <SourceFields
                      showSourceTabs={false}
                      source={source}
                      onSourceChange={setSource}
                      file={file}
                      onFileChange={(f) => {
                        setError(null);
                        setFile(f);
                      }}
                      text={text}
                      onTextChange={setText}
                      onError={setError}
                    />
                  )}
                </div>

                {/* CỘT PHẢI: CẤU HÌNH LỘ TRÌNH & TUỲ CHỌN */}
                <div className="lg:col-span-5 flex flex-col gap-3 p-4 rounded-xl bg-slate-50/80 border border-slate-200/80">
                  <Input
                    label="Tên lộ trình (tuỳ chọn)"
                    type="text"
                    maxLength={100}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Mặc định: Tên file hoặc ngày tạo"
                  />
                  <Input
                    label="Ngày bắt đầu học"
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setError(null);
                    }}
                    helperText="Mặc định hôm nay; có thể đổi ở bước xem trước."
                  />

                  {!existingSource && source === "file" && file && file.name.toLowerCase().endsWith(".pdf") && (
                    <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-blue-950 text-xs">
                          <span className="material-symbols-outlined text-blue-600 text-[16px]">menu_book</span>
                          <span>Phạm vi trang PDF</span>
                        </div>
                        <span className="text-[10px] text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded-full font-medium">
                          Tối đa 100 trang
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-slate-700 font-medium">Từ:</span>
                          <input
                            type="number"
                            min={1}
                            placeholder="1"
                            value={startPage ?? ""}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              setStartPage(!isNaN(v) && v > 0 ? v : undefined);
                            }}
                            className="w-16 px-2 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 focus:border-blue-500 outline-none"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-slate-700 font-medium">Đến:</span>
                          <input
                            type="number"
                            min={1}
                            placeholder="100"
                            value={endPage ?? ""}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              setEndPage(!isNaN(v) && v > 0 ? v : undefined);
                            }}
                            className="w-16 px-2 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 focus:border-blue-500 outline-none"
                          />
                        </div>
                        {(startPage !== undefined || endPage !== undefined) && (
                          <button
                            type="button"
                            onClick={() => {
                              setStartPage(undefined);
                              setEndPage(undefined);
                            }}
                            className="text-[11px] text-slate-500 hover:text-red-600 underline cursor-pointer ml-auto"
                          >
                            Đặt lại
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {!existingSource ? (
                    <ExtractionOptionsFields
                      options={options}
                      onChange={(key, val) => setOptions((o) => ({ ...o, [key]: val }))}
                      file={source === "file" ? file : null}
                    />
                  ) : (
                    <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <span className="material-symbols-outlined text-[16px] text-primary">summarize</span>
                        <span>Tóm tắt nguồn đã chọn</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                          <span className="text-slate-500 block text-[11px]">Số bộ thẻ</span>
                          <strong className="text-slate-900 text-sm tabular-nums">{existingDecks.length} bộ</strong>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                          <span className="text-slate-500 block text-[11px]">Tổng từ vựng</span>
                          <strong className="text-slate-900 text-sm tabular-nums">{existingDeckCardTotal} thẻ</strong>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {existingDeckCardTotal > 0
                          ? `Gợi ý ở bước tiếp theo: khoảng ${Math.max(3, Math.ceil(existingDeckCardTotal / 25))} buổi (~${Math.min(25, existingDeckCardTotal)} từ mới/buổi).`
                          : "Hãy chọn ít nhất 1 bộ thẻ ở cột bên trái để tiếp tục."}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* STEP 2: THIẾT KẾ LỘ TRÌNH HỌC (MASTER-DETAIL 2 CỘT, KHÔNG THANH CUỘN) */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start" onClick={(e) => e.stopPropagation()}>
            {/* CỘT TRÁI (MASTER): CẤU HÌNH & CHỌN BUỔI HỌC */}
            <div className="lg:col-span-5 flex flex-col gap-3">
              {/* Lưới cấu hình 2x2 */}
              <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Tổng số buổi học
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={365}
                    value={daysInput}
                    disabled={saving}
                    onChange={(e) => handleDaysChange(e.target.value)}
                    onBlur={handleDaysBlur}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Số bài học muốn chia
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={Math.min(150, allExtractedCards.length || 150)}
                    value={lessonsInput}
                    disabled={saving}
                    onChange={(e) => handleLessonsChange(e.target.value)}
                    onBlur={handleLessonsBlur}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800 focus:ring-1 focus:ring-purple-500 focus:border-purple-500 outline-none bg-white transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Ngày bắt đầu học
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    disabled={saving}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Ngày kết thúc dự kiến
                  </label>
                  <div className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-100/80 text-xs font-semibold text-slate-700 flex items-center">
                    <span>{endDateStr || "---"}</span>
                  </div>
                </div>
              </div>

              {/* Lịch học trong tuần */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="text-[11px] font-semibold text-slate-700 flex items-center justify-between">
                  <span>Lịch học trong tuần</span>
                  <span className="text-slate-400 font-normal text-[10px]">Bật/tắt thứ để dời ngày</span>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAYS.map((w) => {
                    const active = selectedDays.includes(w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => toggleDay(w.id)}
                        className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer text-center ${
                          active
                            ? "bg-blue-600 text-white shadow-2xs"
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Lưới chọn buổi học (5 cột x 2 hàng = 10 buổi/trang) */}
              <div className="p-3 rounded-xl bg-white border border-slate-200/90 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Chọn buổi ({dailySummaries.length} buổi)
                  </span>
                  {totalDayPages > 1 && (
                    <div className="flex items-center gap-1 text-[11px]">
                      <button
                        type="button"
                        disabled={safeDayPage <= 1}
                        onClick={() => setDayPage((p) => Math.max(1, p - 1))}
                        className="px-2 py-0.5 rounded border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        aria-label="Trang buổi trước"
                      >
                        ‹
                      </button>
                      <span className="text-slate-500 tabular-nums px-1">
                        {safeDayPage}/{totalDayPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeDayPage >= totalDayPages}
                        onClick={() => setDayPage((p) => Math.min(totalDayPages, p + 1))}
                        className="px-2 py-0.5 rounded border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        aria-label="Trang buổi sau"
                      >
                        ›
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {pagedDays.map((s) => {
                    const isSelected = activeSummary?.dayNum === s.dayNum;
                    return (
                      <button
                        key={s.dayNum}
                        type="button"
                        onClick={() => {
                          setSelectedDayNum(s.dayNum);
                          setLessonPage(1);
                          setReviewChapPage(1);
                        }}
                        className={`p-1.5 rounded-lg border text-center transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                          isSelected
                            ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                            : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-blue-300 hover:bg-blue-50/40"
                        }`}
                      >
                        <span className="text-[11px] font-extrabold leading-tight">B{s.dayNum}</span>
                        <span
                          className={`text-[10px] tabular-nums leading-tight ${
                            isSelected ? "text-blue-100" : "text-slate-500"
                          }`}
                        >
                          {s.totalLoad}t
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* CỘT PHẢI (DETAIL): CHI TIẾT 1 BUỔI ĐANG CHỌN */}
            <div className="lg:col-span-7">
              {activeSummary && (() => {
                const totalLessonPages = Math.max(1, Math.ceil(activeSummary.lessonItems.length / LESSONS_PER_PAGE));
                const safeLessonPage = Math.min(lessonPage, totalLessonPages);
                const pagedLessons = activeSummary.lessonItems.slice(
                  (safeLessonPage - 1) * LESSONS_PER_PAGE,
                  safeLessonPage * LESSONS_PER_PAGE
                );

                const reviewChaps = Array.from(new Set(activeSummary.reviewCards.map((r) => r.sourceChapterTitle)));
                const totalReviewPages = Math.max(1, Math.ceil(reviewChaps.length / REVIEW_CHAPS_PER_PAGE));
                const safeReviewPage = Math.min(reviewChapPage, totalReviewPages);
                const pagedReviewChaps = reviewChaps.slice(
                  (safeReviewPage - 1) * REVIEW_CHAPS_PER_PAGE,
                  safeReviewPage * REVIEW_CHAPS_PER_PAGE
                );

                return (
                  <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3.5">
                    {/* Header Buổi học */}
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                          {activeSummary.dayNum}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          Buổi {activeSummary.dayNum}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-semibold shrink-0">
                          {activeSummary.dateLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 font-bold text-xs tabular-nums">
                          Tổng: {activeSummary.totalLoad} thẻ
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          ({activeSummary.newCardsCount} mới · {activeSummary.reviewCount} ôn)
                        </span>
                      </div>
                    </div>

                    {/* KHU VỰC 1: BÀI HỌC TRONG BUỔI */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[16px] text-purple-600">school</span>
                          <span>Bài học trong buổi ({activeSummary.newCardsCount} từ)</span>
                        </div>
                        {totalLessonPages > 1 && (
                          <div className="flex items-center gap-1 text-[11px]">
                            <button
                              type="button"
                              disabled={safeLessonPage <= 1}
                              onClick={() => setLessonPage((p) => Math.max(1, p - 1))}
                              className="px-2 py-0.5 rounded border border-slate-200 font-semibold disabled:opacity-40 cursor-pointer"
                            >
                              ‹
                            </button>
                            <span className="text-slate-500 tabular-nums">
                              {safeLessonPage}/{totalLessonPages}
                            </span>
                            <button
                              type="button"
                              disabled={safeLessonPage >= totalLessonPages}
                              onClick={() => setLessonPage((p) => Math.min(totalLessonPages, p + 1))}
                              className="px-2 py-0.5 rounded border border-slate-200 font-semibold disabled:opacity-40 cursor-pointer"
                            >
                              ›
                            </button>
                          </div>
                        )}
                      </div>

                      {pagedLessons.length > 0 ? (
                        <div className="space-y-2">
                          {pagedLessons.map((item) => (
                            <div
                              key={item.chapterKey}
                              className="p-2.5 rounded-xl border border-purple-200/80 bg-purple-50/40 hover:bg-purple-50/80 hover:border-purple-300 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
                            >
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <span className="px-1.5 py-0.5 rounded bg-purple-200 text-purple-900 font-extrabold text-[10px] shrink-0">
                                  Bài {item.chapterIndex}
                                </span>
                                <input
                                  type="text"
                                  value={item.chapterTitle}
                                  disabled={saving}
                                  onChange={(e) => handleChapterTitleChange(item.chapterIndex - 1, e.target.value)}
                                  placeholder={`Tiêu đề bài học ${item.chapterIndex}`}
                                  className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:border-purple-500 outline-none"
                                />
                                {item.isContinuation ? (
                                  <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[11px] shrink-0 inline-flex items-center gap-1">
                                    <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                                    <span>Tiếp · {item.cardsOnDay.length}</span>
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-bold text-[11px] shrink-0 inline-flex items-center gap-1">
                                    <span className="material-symbols-outlined text-[13px]">fiber_new</span>
                                    <span>Mới · {item.cardsOnDay.length}</span>
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setEditingChapterIdx(item.chapterIndex - 1)}
                                className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs shrink-0 self-end sm:self-auto"
                                title="Xem và chỉnh sửa danh sách từ vựng của bài học này"
                              >
                                <span className="material-symbols-outlined text-[14px]">edit_note</span>
                                <span>Xem & Sửa từ</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-2.5 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 text-emerald-800 text-xs flex items-center justify-between">
                          <span className="font-medium flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[15px] text-emerald-600">check_circle</span>
                            <span>Không có từ mới trong buổi này (Tập trung ôn tập củng cố)</span>
                          </span>
                          <span className="text-[11px] font-bold text-emerald-700 shrink-0">0 thẻ mới</span>
                        </div>
                      )}
                    </div>

                    {/* KHU VỰC 2: ÔN TẬP CỦNG CỐ */}
                    {activeSummary.reviewCount > 0 ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[18px] text-amber-700">history_edu</span>
                            <span className="font-bold text-xs text-amber-950">
                              Ôn tập củng cố: {activeSummary.reviewCount} từ
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setViewingReviewDay(activeSummary)}
                            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs ml-auto"
                            title="Mở popup xem danh sách từ vựng ôn tập"
                          >
                            <span className="material-symbols-outlined text-[15px]">visibility</span>
                            <span>Xem chi tiết {activeSummary.reviewCount} từ</span>
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-amber-900">Bài cần ôn:</span>
                            {totalReviewPages > 1 && (
                              <div className="flex items-center gap-1 text-[11px]">
                                <button
                                  type="button"
                                  disabled={safeReviewPage <= 1}
                                  onClick={() => setReviewChapPage((p) => Math.max(1, p - 1))}
                                  className="px-1.5 py-0.5 rounded border border-amber-300 bg-white text-amber-900 font-semibold disabled:opacity-40 cursor-pointer"
                                >
                                  ‹
                                </button>
                                <span className="text-amber-800 tabular-nums">
                                  {safeReviewPage}/{totalReviewPages}
                                </span>
                                <button
                                  type="button"
                                  disabled={safeReviewPage >= totalReviewPages}
                                  onClick={() => setReviewChapPage((p) => Math.min(totalReviewPages, p + 1))}
                                  className="px-1.5 py-0.5 rounded border border-amber-300 bg-white text-amber-900 font-semibold disabled:opacity-40 cursor-pointer"
                                >
                                  ›
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="grid grid-cols-1 min-[500px]:grid-cols-2 gap-2">
                            {pagedReviewChaps.map((chapTitle) => {
                              const chapCardsCount = activeSummary.reviewCards.filter(
                                (r) => r.sourceChapterTitle === chapTitle
                              ).length;
                              return (
                                <div
                                  key={chapTitle}
                                  className="inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-200/90 text-amber-950 font-bold text-xs shadow-2xs min-w-0 w-full"
                                >
                                  <span className="truncate">Ôn {chapTitle}</span>
                                  <span className="shrink-0 bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded text-[11px] font-extrabold border border-amber-300/60">
                                    {chapCardsCount} từ
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-amber-200/60 flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-semibold text-amber-900 shrink-0">Chu kỳ ôn tập:</span>
                          {Array.from(new Set(activeSummary.reviewCards.map((r) => r.cycleDays)))
                            .sort((a, b) => a - b)
                            .map((cycle) => {
                              const cycleCount = activeSummary.reviewCards.filter((r) => r.cycleDays === cycle).length;
                              return (
                                <span
                                  key={cycle}
                                  className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-semibold text-[11px] border border-amber-200"
                                >
                                  Mốc {cycle} ngày: {cycleCount} từ
                                </span>
                              );
                            })}
                        </div>
                      </div>
                    ) : activeSummary.dayNum === 1 ? (
                      <div className="px-2.5 py-1.5 text-[11px] text-slate-400 italic">
                        Buổi khởi đầu lộ trình: Chưa có từ cần ôn tập lại.
                      </div>
                    ) : null}
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL CON: XEM & CHỈNH SỬA TỪ VỰNG CHO BÀI HỌC ĐƯỢC CHỌN */}
      {editingChapterIdx !== null && chapters[editingChapterIdx] && (
        <PreviewCurriculumDeckModal
          isOpen={true}
          onClose={() => setEditingChapterIdx(null)}
          chapterIndex={editingChapterIdx}
          chapters={chapters}
          totalDays={numDays}
          onSaveChapters={(updatedChapters) => {
            setChapters(updatedChapters);
            setEditingChapterIdx(null);
          }}
        />
      )}

      {/* MODAL CON: XEM CHI TIẾT TỪ VỰNG ÔN TẬP THEO CHU KỲ */}
      {viewingReviewDay && (
        <ReviewCardsModal
          isOpen={viewingReviewDay !== null}
          onClose={() => setViewingReviewDay(null)}
          dayNum={viewingReviewDay.dayNum}
          dateLabel={viewingReviewDay.dateLabel}
          cards={viewingReviewDay.reviewCards}
        />
      )}
    </>
  );
};

interface PreviewCurriculumDeckModalProps {
  isOpen: boolean;
  onClose: () => void;
  chapterIndex: number;
  chapters: CurriculumChapterDraft[];
  totalDays: number;
  onSaveChapters: (updatedChapters: CurriculumChapterDraft[]) => void;
}

const PreviewCurriculumDeckModal: React.FC<PreviewCurriculumDeckModalProps> = ({
  isOpen,
  onClose,
  chapterIndex,
  chapters,
  totalDays,
  onSaveChapters,
}) => {
  const [localChapters, setLocalChapters] = useState<CurriculumChapterDraft[]>(() =>
    chapters.map((ch) => ({
      ...ch,
      cards: ch.cards.map((c) => ({ ...c })),
    }))
  );

  const currentChapter = localChapters[chapterIndex] || {
    key: `chap-${chapterIndex + 1}`,
    orderIndex: chapterIndex + 1,
    title: `Bài ${chapterIndex + 1}`,
    cards: [],
  };

  const [chapterTitle, setChapterTitle] = useState(currentChapter.title);

  // Cập nhật trường nội dung của một từ vựng
  const handleCardFieldChange = (cardIdx: number, field: keyof AiCard, value: string) => {
    setLocalChapters((prev) =>
      prev.map((ch, chIdx) => {
        if (chIdx !== chapterIndex) return ch;
        const nextCards = [...ch.cards];
        nextCards[cardIdx] = { ...nextCards[cardIdx], [field]: value };
        return { ...ch, cards: nextCards };
      })
    );
  };

  // Đổi ngày học của một từ vựng
  const handleCardDayChange = (cardIdx: number, newDay: number) => {
    setLocalChapters((prev) =>
      prev.map((ch, chIdx) => {
        if (chIdx !== chapterIndex) return ch;
        const nextCards = [...ch.cards];
        nextCards[cardIdx] = { ...nextCards[cardIdx], dayIndex: newDay };
        return { ...ch, cards: nextCards };
      })
    );
  };

  // Xóa một từ vựng
  const handleDeleteCard = (cardIdx: number) => {
    setLocalChapters((prev) =>
      prev.map((ch, chIdx) => {
        if (chIdx !== chapterIndex) return ch;
        return {
          ...ch,
          cards: ch.cards.filter((_, i) => i !== cardIdx),
        };
      })
    );
  };

  // Thêm một từ vựng mới vào bài học hiện tại
  const handleAddCard = () => {
    setLocalChapters((prev) =>
      prev.map((ch, chIdx) => {
        if (chIdx !== chapterIndex) return ch;
        const fallbackDay = ch.cards[0]?.dayIndex || 1;
        return {
          ...ch,
          cards: [...ch.cards, { term: "", reading: "", meaning: "", dayIndex: fallbackDay }],
        };
      })
    );
  };

  // Chuyển từ sang bài học khác
  const handleMoveCard = (cardIdx: number, targetChapterIdx: number) => {
    if (targetChapterIdx === chapterIndex) return;
    setLocalChapters((prev) => {
      const cardToMove = prev[chapterIndex]?.cards[cardIdx];
      if (!cardToMove) return prev;

      return prev.map((ch, chIdx) => {
        if (chIdx === chapterIndex) {
          return {
            ...ch,
            cards: ch.cards.filter((_, i) => i !== cardIdx),
          };
        }
        if (chIdx === targetChapterIdx) {
          return {
            ...ch,
            cards: [...ch.cards, cardToMove],
          };
        }
        return ch;
      });
    });
  };

  // Lưu các thay đổi
  const handleSave = () => {
    const updated = localChapters.map((ch, chIdx) => {
      if (chIdx === chapterIndex) {
        return {
          ...ch,
          title: chapterTitle.trim() || ch.title,
          cards: ch.cards.filter((c) => c.term.trim() && c.meaning.trim()),
        };
      }
      return {
        ...ch,
        cards: ch.cards.filter((c) => c.term.trim() && c.meaning.trim()),
      };
    });
    onSaveChapters(updated);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Xem & Chỉnh sửa danh sách từ vựng"
      icon="auto_stories"
      size="4xl"
    >
      <div className="space-y-4 text-xs">
        {/* Banner thông tin bài học màu tím */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-950">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="text"
                value={chapterTitle}
                onChange={(e) => setChapterTitle(e.target.value)}
                className="font-bold text-sm text-purple-950 bg-transparent border-b border-purple-300 focus:border-purple-600 outline-none pb-0.5 max-w-sm"
                placeholder="Tên bài học..."
              />
              <span className="px-2 py-0.5 rounded bg-purple-200 text-purple-900 font-extrabold text-[11px]">
                {currentChapter.cards.length} từ vựng
              </span>
              <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold text-[11px]">
                Bài {chapterIndex + 1}
              </span>
            </div>
            <span className="text-[11px] text-purple-700 mt-1 block leading-relaxed">
              Bấm vào ô bất kỳ để <strong>phóng to dễ đọc & chỉnh sửa</strong>. Bạn có thể đổi{" "}
              <strong>Buổi học</strong> của từng từ hoặc <strong>chuyển từ sang bài học khác</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={handleAddCard}
            className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1 shrink-0 cursor-pointer shadow-2xs transition-colors self-start sm:self-center"
          >
            <span className="material-symbols-outlined text-[16px]">add</span>
            <span>Thêm từ mới</span>
          </button>
        </div>

        {/* Bảng danh sách từ vựng */}
        <div className="max-h-[440px] overflow-y-auto overflow-x-auto pr-1 space-y-2 border border-slate-200 rounded-xl p-2.5 bg-slate-50/50">
          <div className="grid grid-cols-12 gap-2 px-2 py-1 font-bold text-slate-500 text-[11px] min-w-[720px]">
            <span className="col-span-1 text-center">STT</span>
            <span className="col-span-2">Từ vựng (Kanji)</span>
            <span className="col-span-2">Cách đọc</span>
            <span className="col-span-2">Nghĩa tiếng Việt</span>
            <span className="col-span-2 text-center">Buổi học</span>
            <span className="col-span-2 text-center">Chuyển bài</span>
            <span className="col-span-1 text-center">Xóa</span>
          </div>

          {currentChapter.cards.map((c, idx) => (
            <div
              key={idx}
              className="grid grid-cols-12 gap-2 items-center bg-white p-2.5 rounded-lg border border-slate-200/80 shadow-2xs hover:border-slate-300 transition-colors min-w-[720px]"
            >
              <span className="col-span-1 text-center font-bold text-slate-400 text-xs">{idx + 1}</span>

              {/* Ô Từ vựng - Phóng to khi bấm */}
              <div className="col-span-2">
                <ExpandableInput
                  value={c.term}
                  onChange={(val) => handleCardFieldChange(idx, "term", val)}
                  label="Từ vựng (Kanji)"
                  placeholder="Từ vựng"
                  isJapanese
                  expandWidthClass="w-[280px] -left-2"
                />
              </div>

              {/* Ô Cách đọc - Phóng to khi bấm */}
              <div className="col-span-2">
                <ExpandableInput
                  value={c.reading || ""}
                  onChange={(val) => handleCardFieldChange(idx, "reading", val)}
                  label="Cách đọc (Furigana)"
                  placeholder="Hiragana"
                  isJapanese
                  expandWidthClass="w-[260px] -left-4"
                />
              </div>

              {/* Ô Nghĩa tiếng Việt - Phóng to đa dòng khi bấm */}
              <div className="col-span-2">
                <ExpandableInput
                  value={c.meaning}
                  onChange={(val) => handleCardFieldChange(idx, "meaning", val)}
                  label="Nghĩa tiếng Việt"
                  placeholder="Nghĩa tiếng Việt"
                  multiline
                  expandWidthClass="w-[380px] -left-16 sm:-left-24"
                />
              </div>

              {/* Dropdown Đổi ngày học (Buổi 1, Buổi 2...) */}
              <div className="col-span-2">
                <SelectDropdown
                  aria-label={`Chọn buổi học cho ${c.term || "từ"}`}
                  value={c.dayIndex}
                  onValueChange={(nextValue) => handleCardDayChange(idx, Number(nextValue))}
                  className="w-full h-8 px-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[11px] font-semibold text-blue-900 transition-colors cursor-pointer outline-none focus:ring-1 focus:ring-blue-400"
                >
                  {Array.from({ length: totalDays }, (_, i) => i + 1).map((dayNum) => (
                    <option key={dayNum} value={dayNum}>
                      Buổi {dayNum}
                    </option>
                  ))}
                </SelectDropdown>
              </div>

              {/* Dropdown Chuyển sang bài học khác */}
              <div className="col-span-2">
                <SelectDropdown
                  aria-label={`Chuyển ${c.term || "từ"} sang bài khác`}
                  value={chapterIndex}
                  onValueChange={(nextValue) => handleMoveCard(idx, Number(nextValue))}
                  className="w-full h-8 px-2 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-[11px] font-semibold text-purple-900 transition-colors cursor-pointer outline-none focus:ring-1 focus:ring-purple-400 truncate"
                >
                  {localChapters.map((ch, chIdx) => (
                    <option key={chIdx} value={chIdx}>
                      {ch.title}
                    </option>
                  ))}
                </SelectDropdown>
              </div>

              <div className="col-span-1 text-center">
                <button
                  type="button"
                  onClick={() => handleDeleteCard(idx)}
                  className="w-7 h-7 rounded-lg hover:bg-rose-100 text-slate-400 hover:text-rose-600 transition-colors inline-flex items-center justify-center cursor-pointer font-bold"
                  title="Xóa từ này khỏi bài học"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}

          {currentChapter.cards.length === 0 && (
            <div className="py-12 text-center text-slate-400 italic">
              Bài học này hiện không có từ vựng nào. Bạn có thể bấm "Thêm từ mới" ở trên hoặc chuyển từ từ bài khác sang đây.
            </div>
          )}
        </div>

        {/* Footer Modal */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium text-xs cursor-pointer transition-colors"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">check</span>
            <span>Lưu thay đổi ({currentChapter.cards.length} từ)</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
