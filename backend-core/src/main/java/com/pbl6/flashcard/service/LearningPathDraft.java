package com.pbl6.flashcard.service;

import com.pbl6.flashcard.model.ExtractionItem;
import com.pbl6.flashcard.model.LearningPath;
import com.pbl6.flashcard.model.LearningPathChapter;
import com.pbl6.flashcard.service.LearningPathScheduler.CardIn;
import com.pbl6.flashcard.service.LearningPathScheduler.DayRange;
import com.pbl6.flashcard.service.LearningPathScheduler.PlanResult;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Thứ tự thẻ và lịch xem trước của bản nháp lộ trình. */
final class LearningPathDraft {
    private LearningPathDraft() {}

    static List<ExtractionItem> orderItems(List<ExtractionItem> items, boolean manualLayout) {
        if (manualLayout) return items;
        List<ExtractionItem> ordered = new ArrayList<>(items.size());
        items.stream().filter(item -> !isGrammar(item)).forEach(ordered::add);
        items.stream().filter(LearningPathDraft::isGrammar).forEach(ordered::add);
        return ordered;
    }

    private static boolean isGrammar(ExtractionItem item) {
        return ExtractionItem.GRAMMAR.equals(item.getKind());
    }

    /**
     * Lịch xem trước của bản nháp. cards: thẻ mà {@link LearningPathService#activate} sẽ tạo, cùng thứ tự (chương theo position; trong chương từ vựng
     * rồi ngữ pháp theo thứ tự tài liệu), cùng trọng số (cấp item = cấp thẻ, §3.1), id = id item; pos: vị trí của thẻ trong bộ của
     * chương (1-based, = flashcards.position sau kích hoạt); counts: [số thẻ chọn, từ vựng, ngữ pháp] theo chương; result:
     * {@link LearningPathScheduler#plan} với số ngày / trần của lộ trình (null khi chưa chọn thẻ nào); ranges: dải ngày của MỌI
     * chương — chương có thẻ = min/max ngày của thẻ; chương 0 thẻ (kích hoạt sẽ bỏ) đứng một ngày ở cuối chương có thẻ liền trước
     * (không có thì đầu chương sau, không có nữa thì ngày 1) để client vẫn có "Ngày N".
     */
    record DraftSchedule(List<CardIn> cards, Map<String, Integer> pos, Map<UUID, int[]> counts,
                         PlanResult result, Map<UUID, DayRange> ranges) {}

    static DraftSchedule draftSchedule(LearningPath path, List<LearningPathChapter> chapters,
                                       List<ExtractionItem> items, String userLevel) {
        Map<UUID, int[]> counts = new HashMap<>();
        Map<UUID, List<ExtractionItem>> chosen = new HashMap<>();
        for (ExtractionItem i : items) {
            if (!i.isSelected() || i.getChapterId() == null) continue;
            int[] c = counts.computeIfAbsent(i.getChapterId(), k -> new int[3]);
            c[0]++;
            if (ExtractionItem.GRAMMAR.equals(i.getKind())) c[2]++; else c[1]++;
            chosen.computeIfAbsent(i.getChapterId(), k -> new ArrayList<>()).add(i);
        }
        List<CardIn> ins = new ArrayList<>();
        Map<String, Integer> pos = new HashMap<>();
        for (LearningPathChapter c : chapters) {
            int n = 0;
            for (ExtractionItem i : orderItems(chosen.getOrDefault(c.getId(), List.of()), path.isManualLayout())) {
                String id = i.getId().toString();
                ins.add(new CardIn(id, c.getId(), ins.size() + 1,
                        LearningPathScheduler.weight(i.getLevel(), userLevel, isGrammar(i)), false, i.getScheduledDay()));
                pos.put(id, ++n);
            }
        }
        PlanResult r = ins.isEmpty() ? null : LearningPathScheduler.planWithManualDays(ins, path.getTotalDays(), path.getDailyCap());
        Map<UUID, int[]> span = new HashMap<>(); // [min, max] ngày theo chương
        if (r != null) {
            for (CardIn c : ins) {
                int d = r.dayOf().get(c.cardId());
                int[] a = span.computeIfAbsent(c.chapterId(), k -> new int[]{d, d});
                a[0] = Math.min(a[0], d);
                a[1] = Math.max(a[1], d);
            }
        }
        Map<UUID, DayRange> ranges = new HashMap<>();
        for (int idx = 0; idx < chapters.size(); idx++) {
            int[] a = span.get(chapters.get(idx).getId());
            if (a != null) {
                ranges.put(chapters.get(idx).getId(), new DayRange(a[0], a[1]));
                continue;
            }
            Integer day = null;
            for (int j = idx - 1; j >= 0 && day == null; j--) {
                int[] b = span.get(chapters.get(j).getId());
                if (b != null) day = b[1];
            }
            for (int j = idx + 1; j < chapters.size() && day == null; j++) {
                int[] b = span.get(chapters.get(j).getId());
                if (b != null) day = b[0];
            }
            int d = day != null ? day : 1;
            ranges.put(chapters.get(idx).getId(), new DayRange(d, d));
        }
        return new DraftSchedule(ins, pos, counts, r, ranges);
    }
}
