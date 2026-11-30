package com.pbl6.flashcard.service;

import com.pbl6.flashcard.dto.insights.WeaknessResponse.WeakCard;
import com.pbl6.flashcard.dto.learningpath.LearningPathRequests;
import com.pbl6.flashcard.dto.learningpath.LearningPathRequests.RemedialPlacement;
import com.pbl6.flashcard.model.Flashcard;
import com.pbl6.flashcard.model.User;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Pure grouping and validation, shared by preview and final creation. */
final class RemedialPlan {
    private static final int MAX_GROUPS = 12;
    private static final int MAX_TITLE = 100;

    record Chapter(String key, String title, int position, List<WeakCard> cards) {}
    static List<Chapter> chapters(List<WeakCard> cards, LearningPathRequests.Remedial req) {
        if (req.placements() == null) {
            var chapterGroups=groups(cards,req.groupBy());
            List<Chapter> out=new ArrayList<>();
            chapterGroups.forEach((key,words)->out.add(new Chapter(UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString(),
                    chapterTitle(key,req.groupBy(),words),out.size()+1,words)));
            return out;
        }
        var places=req.placements();
        if(places.size()!=cards.size()) throw invalid("Bản xem trước phải chứa đúng các từ đã chọn.");
        Map<String,WeakCard> byId=new HashMap<>();cards.forEach(c->byId.put(c.cardId(),c));
        Set<String> seen=new HashSet<>();Map<String,List<RemedialPlacement>> grouped=new LinkedHashMap<>();
        for(var p:places) {
            if(p==null || !byId.containsKey(p.cardId()) || !seen.add(p.cardId())) throw invalid("Bản xem trước có từ lạ hoặc bị lặp.");
            if(p.day()<1 || p.day()>req.days() || p.position()<1 || p.position()>150 || p.chapterPosition()<1 || p.chapterPosition()>150
                    || p.chapterKey()==null || p.chapterKey().isBlank() || p.chapterTitle()==null || p.chapterTitle().isBlank() || p.chapterTitle().length()>100) throw invalid("Ngày, thứ tự hoặc tên chương không hợp lệ.");
            grouped.computeIfAbsent(p.chapterKey(),k->new ArrayList<>()).add(p);
        }
        if(grouped.size()>150) throw invalid("Mỗi lộ trình bổ khuyết có tối đa 150 bài học.");
        List<Chapter> out=new ArrayList<>();Set<Integer> chapterPositions=new HashSet<>();
        grouped.forEach((key,list)->{
            var first=list.get(0);Set<Integer> positions=new HashSet<>();
            if(!chapterPositions.add(first.chapterPosition())) throw invalid("Thứ tự chương bị lặp.");
            for(var p:list) if(p.chapterPosition()!=first.chapterPosition() || !p.chapterTitle().trim().equals(first.chapterTitle().trim()) || !positions.add(p.position())) throw invalid("Thứ tự thẻ hoặc thông tin chương không nhất quán.");
            list.sort(Comparator.comparingInt(RemedialPlacement::position));
            out.add(new Chapter(key,first.chapterTitle().trim(),first.chapterPosition(),list.stream().map(p->byId.get(p.cardId())).toList()));
        });
        out.sort(Comparator.comparingInt(Chapter::position));return out;
    }
    private static ResponseStatusException invalid(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST,message); }

    /**
     * Gom thẻ yếu thành chương theo groupBy (cùng khoá với nhóm ở GET /api/insights/weaknesses — {@link InsightService#groupKey}):
     * nhóm đông trước, hoà theo khoá, "Khác" luôn là chương cuối (nhóm "còn lại" học sau các nhóm có chủ đề, dù đông hơn); quá 12
     * nhóm thì giữ 11 nhóm đông nhất và gộp phần còn lại vào "Khác". Thứ tự thẻ trong mỗi nhóm = thứ tự điểm yếu (thẻ yếu nhất
     * học trước).
     */
    static Map<String, List<WeakCard>> groups(List<WeakCard> cards, String groupBy) {
        Map<String, List<WeakCard>> by = new LinkedHashMap<>();
        for (WeakCard c : cards) by.computeIfAbsent(InsightService.groupKey(c, groupBy), k -> new ArrayList<>()).add(c);
        List<String> keys = new ArrayList<>(by.keySet());
        keys.sort(Comparator.comparingInt((String k) -> InsightService.OTHER.equals(k) || "other".equals(k) ? 1 : 0)
                .thenComparingInt(k -> "level".equals(groupBy) ? List.of("N5","N4","N3","N2","N1").indexOf(k) < 0 ? 5 : List.of("N5","N4","N3","N2","N1").indexOf(k) : 0)
                .thenComparing(Comparator.comparingInt((String k) -> by.get(k).size()).reversed())
                .thenComparing(Comparator.naturalOrder()));
        Map<String, List<WeakCard>> out = new LinkedHashMap<>();
        if (keys.size() <= MAX_GROUPS) {
            for (String k : keys) out.put(k, by.get(k));
            return out;
        }
        Set<String> restIds = new HashSet<>();
        for (String k : keys) {
            if (out.size() < MAX_GROUPS - 1 && !InsightService.OTHER.equals(k)) out.put(k, by.get(k));
            else by.get(k).forEach(c -> restIds.add(c.cardId()));
        }
        out.put(InsightService.OTHER, cards.stream().filter(c -> restIds.contains(c.cardId())).toList());
        return out;
    }

    /** Tên chương của một nhóm: cấp ("N5"), loại ("Từ vựng" / "Ngữ pháp"), "Chữ 水", tên bộ thẻ gốc; nhóm gộp là "Khác". */
    static String chapterTitle(String key, String groupBy, List<WeakCard> group) {
        if (InsightService.OTHER.equals(key)) return InsightService.OTHER;
        return switch (groupBy) {
            case "kind" -> WeaknessMetadata.typeLabel(key);
            case "kanji" -> "Chữ " + key;
            case "deck" -> {
                String t = group.isEmpty() ? null : ExtractionWorker.cut(group.get(0).deckTitle(), MAX_TITLE);
                yield t != null ? t : key;
            }
            default -> key;
        };
    }

    /** Chủ đề bộ thẻ của chương: gom theo chữ Hán → kanji; toàn ngữ pháp → bunpou; còn lại goi. */
    static String category(List<WeakCard> group, String groupBy) {
        if ("kanji".equals(groupBy)) return "kanji";
        boolean allGrammar = !group.isEmpty() && group.stream().allMatch(c -> Flashcard.KIND_GRAMMAR.equals(c.kind()));
        return allGrammar ? "bunpou" : "goi";
    }

    /** Cấp JLPT xuất hiện nhiều nhất trong nhóm thẻ (hoà: cấp thấp hơn, N5 trước); không thẻ nào có cấp → trình độ người học, mặc định N5. */
    static String dominantLevel(List<WeakCard> cards, User user) {
        Map<String, Integer> count = new HashMap<>();
        for (WeakCard c : cards) if (c.level() != null) count.merge(c.level(), 1, Integer::sum);
        return count.entrySet().stream()
                .max(Map.Entry.<String, Integer>comparingByValue().thenComparing(Map.Entry.comparingByKey()))
                .map(Map.Entry::getKey)
                .orElseGet(() -> user.getJlptLevel() != null && user.getJlptLevel().matches("N[1-5]") ? user.getJlptLevel() : "N5");
    }
}
