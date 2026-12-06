package com.pbl6.flashcard.service;

import com.pbl6.flashcard.dto.insights.WeaknessResponse.PendingPath;
import com.pbl6.flashcard.dto.deck.DeckResponse;
import com.pbl6.flashcard.model.Flashcard;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;

@Service
public class RemedialTracking {
    private final JdbcTemplate jdbc;
    public RemedialTracking(JdbcTemplate jdbc) { this.jdbc=jdbc; }
    public record Assignment(String root, String card, UUID pathId, String title, Instant at, LocalDate end, int transferred) {}
    public record Evidence(int again, Instant lastBad, Instant recoveredAt, Double ease, Integer interval,
                           Double median, int samples, Instant lastAt, String latestCard) {}

    public void lockUser(Long uid) {
        jdbc.queryForObject("SELECT id FROM users WHERE id=? FOR UPDATE",Long.class,uid);
    }
    public Map<String,String> families(Long uid) {
        Map<String,String> roots=new HashMap<>();
        jdbc.query("SELECT l.card_id,l.root_card_id FROM remedial_card_links l JOIN learning_paths p ON p.id=l.path_id WHERE p.user_id=?",
                r -> { roots.put(r.getString(1),r.getString(2)); },uid);
        return roots;
    }
    public Map<String,Assignment> assignments(Long uid) {
        Map<String,Assignment> out=new LinkedHashMap<>();
        jdbc.query("""
                SELECT l.*,p.title,p.start_date,p.total_days,p.study_days,
                  (SELECT count(*) FROM remedial_card_links t WHERE t.path_id=p.id AND t.transferred_at IS NOT NULL) AS transferred
                FROM remedial_card_links l JOIN learning_paths p ON p.id=l.path_id
                JOIN learning_path_cards c ON c.path_id=l.path_id AND c.card_id=l.card_id
                WHERE p.user_id=? AND p.status='ACTIVE' AND p.completed_at IS NULL AND l.transferred_at IS NULL
                ORDER BY l.assigned_at
                """, r -> {
            String root=r.getString("root_card_id");
            out.put(root,new Assignment(root,r.getString("card_id"),r.getObject("path_id",UUID.class),r.getString("title"),
                    r.getTimestamp("assigned_at").toInstant(),LearningPathScheduler.dateForDay(r.getDate("start_date").toLocalDate(),r.getInt("total_days"),r.getString("study_days")),r.getInt("transferred")));
        },uid);
        return out;
    }

    /** All grades remain separate attempts; family identities combine originals and every linked remedial copy. */
    public Map<String,Evidence> evidence(Long uid,Instant since,Instant activitySince,String zone) {
        Map<String,Evidence> out=new HashMap<>();
        jdbc.query("""
                WITH logs AS (
                  SELECT l.*,COALESCE(m.root_card_id,l.card_id) AS root,
                    row_number() OVER(PARTITION BY COALESCE(m.root_card_id,l.card_id) ORDER BY l.reviewed_at DESC,l.id DESC) AS newest
                  FROM review_logs l LEFT JOIN remedial_card_links m ON m.card_id=l.card_id
                  WHERE l.user_id=? AND l.source <> 'cram'
                ), windows AS (
                  SELECT *,count(*) FILTER(WHERE grade IN ('good','easy')) OVER w AS successes,
                    min((reviewed_at AT TIME ZONE ?)::date) OVER w AS first_day,
                    max((reviewed_at AT TIME ZONE ?)::date) OVER w AS last_day,
                    count(*) OVER w AS window_size
                  FROM logs WINDOW w AS (PARTITION BY root ORDER BY reviewed_at,id ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)
                ), agg AS (
                  SELECT root,count(*) FILTER(WHERE grade='again' AND reviewed_at>=?) AS again,
                    max(reviewed_at) FILTER(WHERE grade='again') AS bad,
                    max(reviewed_at) FILTER(WHERE successes=3 AND window_size=3 AND last_day>first_day) AS recovered,
                    max(reviewed_at) AS last_at,
                    percentile_cont(0.5) WITHIN GROUP(ORDER BY reaction_ms) FILTER(WHERE newest<=5 AND reaction_ms IS NOT NULL AND reviewed_at>=?) AS median,
                    count(*) FILTER(WHERE newest<=5 AND reaction_ms IS NOT NULL AND reviewed_at>=?) AS samples
                  FROM windows GROUP BY root
                )
                SELECT a.*,r.ease,r.interval_days,latest.card_id AS latest_card FROM agg a
                LEFT JOIN logs latest ON latest.root=a.root AND latest.newest=1
                LEFT JOIN reviews r ON r.user_id=? AND r.card_id=latest.card_id
                """, r -> {
            Timestamp bad=r.getTimestamp("bad"), recovered=r.getTimestamp("recovered");
            out.put(r.getString("root"),new Evidence(r.getInt("again"), bad==null?null:bad.toInstant(),recovered==null?null:recovered.toInstant(),
                    (Double)r.getObject("ease"),(Integer)r.getObject("interval_days"),r.getObject("median")==null?null:r.getDouble("median"),r.getInt("samples"),r.getTimestamp("last_at").toInstant(),r.getString("latest_card")));
        },uid,zone,zone,OffsetDateTime.ofInstant(since,ZoneOffset.UTC),OffsetDateTime.ofInstant(activitySince,ZoneOffset.UTC),OffsetDateTime.ofInstant(activitySince,ZoneOffset.UTC),uid);
        return out;
    }
    public static boolean recovered(Evidence e) { return e!=null && e.recoveredAt()!=null && (e.lastBad()==null || !e.lastBad().isAfter(e.recoveredAt())); }
    public static boolean repeated(Evidence e,Assignment a) {
        return e!=null && e.lastBad()!=null && ((a!=null && e.lastBad().isAfter(a.at())) || (e.recoveredAt()!=null && e.lastBad().isAfter(e.recoveredAt())));
    }
    public List<PendingPath> pendingPaths(Map<String,Assignment> assignments,Map<String,Evidence> evidence,LocalDate today) {
        Map<UUID,List<Assignment>> by=new LinkedHashMap<>();
        assignments.values().forEach(a -> by.computeIfAbsent(a.pathId(),k->new ArrayList<>()).add(a));
        return by.values().stream().map(list -> { var a=list.get(0);return new PendingPath(a.pathId().toString(),a.title(),list.size(),a.end().isBefore(today),a.transferred()); }).toList();
    }
    public void link(Long uid,UUID pathId,DeckResponse deck,List<Flashcard> sources) {
        Map<String,String> roots=families(uid);
        for(var card:deck.cards()) {
            int pos=card.position()==null?0:card.position(); if(pos<1 || pos>sources.size()) continue;
            String source=sources.get(pos-1).getId(); String root=roots.getOrDefault(source,source);
            jdbc.update("INSERT INTO remedial_card_links(card_id,root_card_id,path_id) VALUES (?,?,?)",card.id(),root,pathId);
        }
    }
    /** Explicitly selected leftovers stop being scheduled on the old path, but their cards/logs remain as history. */
    public void transfer(Long uid,Set<String> roots,Set<UUID> allowedPaths) {
        for(UUID id:new TreeSet<>(allowedPaths)) {
            var found=jdbc.queryForList("SELECT id FROM learning_paths WHERE id=? AND user_id=? AND source_type='remedial' FOR UPDATE",UUID.class,id,uid);
            if(found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Không tìm thấy lộ trình bổ khuyết cần gộp.");
        }
        var active=assignments(uid);
        for(String root:roots) {
            Assignment a=active.get(root); if(a==null) continue;
            if(!allowedPaths.contains(a.pathId())) throw new ResponseStatusException(HttpStatus.CONFLICT,"Có từ đã nằm trong lộ trình khác. Hãy chọn gộp lộ trình đó để chuyển, tránh tạo trùng.");
            jdbc.update("UPDATE remedial_card_links SET transferred_at=now() WHERE card_id=?",a.card());
            jdbc.update("DELETE FROM learning_path_cards WHERE path_id=? AND card_id=?",a.pathId(),a.card());
            jdbc.update("""
                UPDATE learning_path_chapters c SET card_count=(SELECT count(*) FROM learning_path_cards x WHERE x.chapter_id=c.id),
                  day_from=(SELECT min(scheduled_day) FROM learning_path_cards x WHERE x.chapter_id=c.id),
                  day_to=(SELECT max(scheduled_day) FROM learning_path_cards x WHERE x.chapter_id=c.id) WHERE c.path_id=?
                """,a.pathId());
            jdbc.update("UPDATE learning_paths SET completed_at=now() WHERE id=? AND NOT EXISTS(SELECT 1 FROM learning_path_cards WHERE path_id=?)",a.pathId(),a.pathId());
        }
    }
}
