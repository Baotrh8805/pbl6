package com.pbl6.flashcard.service;

import com.pbl6.flashcard.dto.insights.WeaknessResponse.WeakCard;
import com.pbl6.flashcard.dto.learningpath.LearningPathRequests;
import com.pbl6.flashcard.dto.learningpath.LearningPathRequests.RemedialPlacement;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Pure grouping and validation, shared by preview and final creation. */
final class RemedialPlan {
    record Chapter(String key, String title, int position, List<WeakCard> cards) {}
    static List<Chapter> chapters(List<WeakCard> cards, LearningPathRequests.Remedial req) {
        if (req.placements() == null) {
            var groups=LearningPathService.remedialGroups(cards,req.groupBy());
            List<Chapter> out=new ArrayList<>();
            groups.forEach((key,words)->out.add(new Chapter(UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString(),
                    LearningPathService.remedialChapterTitle(key,req.groupBy(),words),out.size()+1,words)));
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
}
