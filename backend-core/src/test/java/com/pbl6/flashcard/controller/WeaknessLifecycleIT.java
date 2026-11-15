package com.pbl6.flashcard.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.pbl6.flashcard.service.dictionary.DictionaryAiClient;
import com.pbl6.flashcard.service.hlr.RecallService;
import com.pbl6.flashcard.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class WeaknessLifecycleIT extends IntegrationTest {
    @Autowired JdbcTemplate jdbc;
    @MockitoBean DictionaryAiClient dictionary;
    @MockitoBean RecallService recall;
    @BeforeEach void metadata() {
        when(recall.lowRecall(anyLong())).thenReturn(Map.of());
        when(dictionary.classifications(anyList())).thenAnswer(inv -> {
            var out=json.createObjectNode();var items=out.putArray("items");
            for(var m:inv.<List<Map<String,Object>>>getArgument(0)) {
                var n=items.addObject();n.put("ref",String.valueOf(m.get("ref")));n.put("level","N2");n.putArray("pos").add("adv").add("on-mim");
            }
            return out;
        });
    }
    private JsonNode weak(String token)throws Exception { return read(call(get("/api/insights/weaknesses"),token,null).andExpect(status().isOk())); }
    private List<String> cards(String token,int n)throws Exception {
        List<Map<String,Object>> entries=new ArrayList<>();
        for(int i=0;i<n;i++) entries.add(Map.of("term","語彙"+i,"reading","よみ","meaning","nghĩa "+i));
        JsonNode deck=read(call(post("/api/decks"),token,Map.of("title","Điểm yếu thử nghiệm","level","N5","cards",entries)).andExpect(status().isCreated()));
        List<String> ids=new ArrayList<>();
        for(JsonNode c:deck.get("cards")) {String id=c.get("id").asText();ids.add(id);for(int i=0;i<3;i++) grade(token,id,"again");}
        return ids;
    }
    private void grade(String token,String id,String grade)throws Exception {
        call(post("/api/reviews"),token,Map.of("cardId",id,"grade",grade)).andExpect(status().isOk());
    }
    private JsonNode create(String token,List<String> ids,List<String> merge)throws Exception {
        return read(call(post("/api/learning-paths/remedial"),token,Map.of("days",3,"groupBy","deck","cardIds",ids,"mergePathIds",merge)).andExpect(status().isCreated()));
    }
    private List<Integer> persistedCounts() {
        return List.of("learning_paths","folders","decks","flashcards","learning_path_cards","remedial_card_links")
                .stream().map(t->jdbc.queryForObject("SELECT count(*) FROM "+t,Integer.class)).toList();
    }
    private Map<String,Object> place(String id,String chapter,String title,int chapterPosition,int day,int position) {
        return Map.of("cardId",id,"chapterKey",chapter,"chapterTitle",title,"chapterPosition",chapterPosition,"day",day,"position",position);
    }
    @Test void preview_does_not_persist_and_confirm_keeps_manual_chapters_days_and_order()throws Exception {
        String token=newUser();var roots=cards(token,5);var chosen=roots.subList(0,4);
        String sourceDeck=jdbc.queryForObject("SELECT deck_id FROM flashcards WHERE id=?",String.class,roots.get(0));
        var sourceBefore=jdbc.queryForList("SELECT f.id,f.term,f.meaning,f.position,d.title FROM flashcards f JOIN decks d ON d.id=f.deck_id WHERE f.deck_id=? ORDER BY f.position",sourceDeck);
        var before=persistedCounts();
        var dto=Map.of("days",3,"groupBy","deck","cardIds",chosen);
        for(int i=0;i<2;i++) {
            JsonNode preview=read(call(post("/api/learning-paths/remedial/preview"),token,dto).andExpect(status().isOk()));
            assertEquals(3,preview.path("days").asInt());
            assertEquals(4,preview.at("/chapters/0/cards").size());
            assertEquals(chosen.get(0),preview.at("/chapters/0/cards/0/source/cardId").asText());
            assertEquals(before,persistedCounts(),"Preview / cancellation must not create any path, folder, deck or copy");
        }
        var placements=List.of(place(chosen.get(0),"a","Chương sau",2,3,2),place(chosen.get(1),"b","Chương đầu",1,1,1),
                place(chosen.get(2),"a","Chương sau",2,2,1),place(chosen.get(3),"b","Chương đầu",1,3,2));
        JsonNode path=read(call(post("/api/learning-paths/remedial"),token,Map.of("days",3,"groupBy","deck","cardIds",chosen,"placements",placements)).andExpect(status().isCreated()));
        UUID pid=UUID.fromString(path.path("id").asText());
        assertEquals("Chương đầu",path.at("/chapters/0/title").asText());
        var rows=jdbc.queryForList("SELECT r.root_card_id,c.scheduled_day,ch.title,ch.position AS chapter_position,f.position AS card_position FROM remedial_card_links r JOIN learning_path_cards c ON c.card_id=r.card_id AND c.path_id=r.path_id JOIN learning_path_chapters ch ON ch.id=c.chapter_id JOIN flashcards f ON f.id=r.card_id WHERE r.path_id=? ORDER BY ch.position,f.position",pid);
        assertEquals(List.of(chosen.get(1),chosen.get(3),chosen.get(2),chosen.get(0)),rows.stream().map(r->r.get("root_card_id")).toList());
        assertEquals(List.of(1,3,2,3),rows.stream().map(r->((Number)r.get("scheduled_day")).intValue()).toList());
        assertEquals(1,weak(token).path("total").asInt());
        assertEquals(3,jdbc.queryForObject("SELECT count(*) FROM review_logs WHERE card_id=?",Integer.class,chosen.get(0)));
        assertEquals(sourceBefore,jdbc.queryForList("SELECT f.id,f.term,f.meaning,f.position,d.title FROM flashcards f JOIN decks d ON d.id=f.deck_id WHERE f.deck_id=? ORDER BY f.position",sourceDeck),"Editing the new schedule never renames, reorders or moves original source cards");
    }
    @Test void new_daily_lessons_can_span_more_than_twelve_days_without_modifying_source_deck()throws Exception {
        String token=newUser();var roots=cards(token,13);var placements=new ArrayList<Map<String,Object>>();
        for(int i=0;i<roots.size();i++) placements.add(place(roots.get(i),"new-lesson-"+i,"Bài "+(i+1),i+1,i+1,1));
        JsonNode path=read(call(post("/api/learning-paths/remedial"),token,Map.of("days",13,"groupBy","deck","cardIds",roots,"placements",placements)).andExpect(status().isCreated()));
        assertEquals(13,path.path("chapters").size());
        UUID pid=UUID.fromString(path.path("id").asText());
        assertEquals(13,jdbc.queryForObject("SELECT count(DISTINCT scheduled_day) FROM learning_path_cards WHERE path_id=?",Integer.class,pid));
        assertEquals(13,jdbc.queryForObject("SELECT count(*) FROM flashcards WHERE deck_id=(SELECT deck_id FROM flashcards WHERE id=?)",Integer.class,roots.get(0)));
    }
    @Test void premium_grouping_checked_on_preview_and_confirm_including_expiry()throws Exception {
        String email=newEmail();String token=newUser(email);var roots=cards(token,1);var before=persistedCounts();
        for(String grouping:List.of("level","kind","kanji")) {
            var dto=Map.of("days",3,"groupBy",grouping,"cardIds",roots);
            call(post("/api/learning-paths/remedial/preview"),token,dto).andExpect(status().isForbidden());
            call(post("/api/learning-paths/remedial"),token,dto).andExpect(status().isForbidden());
        }
        assertEquals(before,persistedCounts());
        var user=userRepository.findByEmail(email).orElseThrow();user.setIsPremium(true);user.setPremiumUntil(Instant.now().plusSeconds(3600));userRepository.save(user);
        for(String grouping:List.of("level","kind","kanji")) call(post("/api/learning-paths/remedial/preview"),token,Map.of("days",3,"groupBy",grouping,"cardIds",roots)).andExpect(status().isOk());
        assertEquals(before,persistedCounts());
        user=userRepository.findByEmail(email).orElseThrow();user.setPremiumUntil(Instant.now().minusSeconds(1));userRepository.save(user);
        var dto=Map.of("days",3,"groupBy","level","cardIds",roots);
        call(post("/api/learning-paths/remedial/preview"),token,dto).andExpect(status().isForbidden());
        call(post("/api/learning-paths/remedial"),token,dto).andExpect(status().isForbidden());
        call(post("/api/learning-paths/remedial/preview"),token,Map.of("days",3,"groupBy","deck","cardIds",roots)).andExpect(status().isOk());
        assertEquals(before,persistedCounts());
    }
    @Test void invalid_preview_layout_rejected_and_pending_preview_never_transfers_old_schedule()throws Exception {
        String token=newUser();var roots=cards(token,4);JsonNode old=create(token,roots,List.of());String oldId=old.path("id").asText();
        var before=persistedCounts();
        var dto=Map.of("days",3,"groupBy","deck","cardIds",roots.subList(0,1),"mergePathIds",List.of(oldId));
        call(post("/api/learning-paths/remedial/preview"),token,dto).andExpect(status().isOk());
        assertEquals(before,persistedCounts());
        assertEquals(4,jdbc.queryForObject("SELECT count(*) FROM learning_path_cards WHERE path_id=?",Integer.class,UUID.fromString(oldId)));
        for(var placements:List.of(
                List.of(place(roots.get(0),"a","Một",1,4,1)),
                List.of(place(roots.get(0),"a","Một",1,1,1),place(roots.get(0),"a","Một",1,2,2)),
                List.of(place(roots.get(1),"a","Một",1,1,1)))) {
            var bad=new HashMap<String,Object>(dto);bad.put("placements",placements);
            call(post("/api/learning-paths/remedial"),token,bad).andExpect(status().isBadRequest());
        }
        assertEquals(before,persistedCounts());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM remedial_card_links WHERE path_id=? AND transferred_at IS NOT NULL",Integer.class,UUID.fromString(oldId)));
        var good=new HashMap<String,Object>(dto);good.put("placements",List.of(place(roots.get(0),"a","Đã sắp xếp",1,3,1)));
        call(post("/api/learning-paths/remedial"),token,good).andExpect(status().isCreated());
        assertEquals(3,jdbc.queryForObject("SELECT count(*) FROM learning_path_cards WHERE path_id=?",Integer.class,UUID.fromString(oldId)));
    }
    @Test void creates_exactly_one_or_four_selected_words_without_padding()throws Exception {
        for(int size:List.of(1,4)) {
            String token=newUser();var roots=cards(token,size+1);
            assertTrue(weak(token).path("canRemedial").asBoolean());
            call(post("/api/learning-paths/remedial"),token,Map.of("days",3,"groupBy","deck","cardIds",List.of())).andExpect(status().isConflict());
            JsonNode path=create(token,roots.subList(0,size),List.of());
            UUID pid=UUID.fromString(path.path("id").asText());
            assertEquals(size,jdbc.queryForObject("SELECT count(*) FROM learning_path_cards WHERE path_id=?",Integer.class,pid));
            assertEquals(size,jdbc.queryForObject("SELECT count(*) FROM remedial_card_links WHERE path_id=?",Integer.class,pid));
            assertEquals(size,path.at("/chapters/0/cardCount").asInt());
            assertEquals(1,weak(token).path("total").asInt(),"Unselected source word stays available");
            assertTrue(weak(token).path("canRemedial").asBoolean(),"Even a single remaining weak word can create a path");
        }
    }
    @Test void review_only_days_remain_in_calendar_and_due_counts_follow_real_review_schedule()throws Exception {
        String token=newUser();var roots=cards(token,1);
        LocalDate start=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        JsonNode path=read(call(post("/api/learning-paths/remedial").param("date",start.toString()),token,Map.of("days",10,"groupBy","deck","cardIds",roots,"placements",List.of(place(roots.get(0),"lesson","Bài 1",1,1,1)))).andExpect(status().isCreated()));
        String id=path.path("id").asText();
        JsonNode initial=read(call(get("/api/learning-paths/"+id+"/progress-history").param("date",start.toString()),token,null).andExpect(status().isOk()));
        assertEquals(10,initial.path("days").size());
        assertFalse(initial.at("/days/0/reviewOnly").asBoolean());
        for(int i=1;i<10;i++) {assertTrue(initial.at("/days/"+i+"/reviewOnly").asBoolean());assertEquals(0,initial.at("/days/"+i+"/reviewDue").asInt());}
        String copy=jdbc.queryForObject("SELECT card_id FROM remedial_card_links WHERE path_id=?",String.class,UUID.fromString(id));
        grade(token,copy,"good");
        jdbc.update("UPDATE reviews SET due_at=? WHERE card_id=?",start.plusDays(1).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toOffsetDateTime(),copy);
        JsonNode scheduled=read(call(get("/api/learning-paths/"+id+"/progress-history").param("date",start.toString()),token,null).andExpect(status().isOk()));
        assertEquals(1,scheduled.at("/days/1/reviewDue").asInt());
        grade(token,copy,"again");
        jdbc.update("UPDATE reviews SET due_at=? WHERE card_id=?",start.plusDays(2).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toOffsetDateTime(),copy);
        JsonNode changed=read(call(get("/api/learning-paths/"+id+"/progress-history").param("date",start.toString()),token,null).andExpect(status().isOk()));
        assertEquals(0,changed.at("/days/1/reviewDue").asInt());assertEquals(1,changed.at("/days/2/reviewDue").asInt());
        jdbc.update("UPDATE reviews SET due_at=? WHERE card_id=?",start.minusDays(1).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toOffsetDateTime(),copy);
        JsonNode overdue=read(call(get("/api/learning-paths/"+id+"/progress-history").param("date",start.toString()),token,null).andExpect(status().isOk()));
        assertEquals(1,overdue.at("/days/0/reviewDue").asInt());assertEquals(1,overdue.path("due").asInt());
        assertEquals(1,overdue.path("learned").asInt());
    }
    @Test void pending_words_hidden_repeat_creation_rejected_and_partial_merge_preserves_history()throws Exception {
        String token=newUser();var roots=cards(token,16);
        JsonNode initial=weak(token);
        assertEquals(16,initial.path("total").asInt());
        assertEquals("N2",initial.at("/cards/0/level").asText());
        assertTrue(initial.at("/cards/0/types").toString().contains("adverb"));
        JsonNode old=create(token,roots,List.of());String oldId=old.path("id").asText();
        JsonNode assigned=weak(token);
        assertEquals(0,assigned.path("total").asInt());
        assertEquals(16,assigned.path("pendingCards").size());
        assertEquals(1,assigned.path("pendingPaths").size());
        call(post("/api/learning-paths/remedial"),token,Map.of("days",3,"groupBy","deck","cardIds",roots)).andExpect(status().isConflict());
        int logs=jdbc.queryForObject("SELECT count(*) FROM review_logs WHERE card_id=?",Integer.class,roots.get(0));
        JsonNode merged=create(token,roots.subList(0,8),List.of(oldId));
        assertNotEquals(oldId,merged.path("id").asText());
        assertEquals(8,jdbc.queryForObject("SELECT count(*) FROM learning_path_cards WHERE path_id=?",Integer.class,UUID.fromString(oldId)));
        assertEquals(8,jdbc.queryForObject("SELECT count(*) FROM remedial_card_links WHERE path_id=? AND transferred_at IS NOT NULL",Integer.class,UUID.fromString(oldId)));
        assertEquals(logs,jdbc.queryForObject("SELECT count(*) FROM review_logs WHERE card_id=?",Integer.class,roots.get(0)));
        assertEquals(16,jdbc.queryForObject("SELECT count(*) FROM remedial_card_links WHERE transferred_at IS NULL AND path_id IN (?,?)",Integer.class,UUID.fromString(oldId),UUID.fromString(merged.path("id").asText())));
        assertEquals(2,weak(token).path("pendingPaths").size());
    }
    @Test void real_failure_reappears_as_very_forgetful_then_recovers_across_days_and_can_relapse()throws Exception {
        String token=newUser();var roots=cards(token,8);String root=roots.get(0);
        jdbc.update("UPDATE review_logs SET reviewed_at=? WHERE card_id=?",OffsetDateTime.now().minusDays(5),root);
        JsonNode path=create(token,roots,List.of());UUID pid=UUID.fromString(path.path("id").asText());
        String copy=jdbc.queryForObject("SELECT card_id FROM remedial_card_links WHERE path_id=? AND root_card_id=?",String.class,pid,root);
        grade(token,copy,"again");
        JsonNode failed=weak(token);assertEquals(1,failed.path("total").asInt());
        assertEquals(root,failed.at("/cards/0/cardId").asText());
        assertTrue(failed.at("/cards/0/reasons").toString().contains("very_lapses"));
        jdbc.update("UPDATE review_logs SET reviewed_at=? WHERE card_id=?",OffsetDateTime.now().minusDays(3),copy);
        for(int i=0;i<3;i++) {
            grade(token,copy,"good");
            jdbc.update("UPDATE review_logs SET reviewed_at=? WHERE id=(SELECT max(id) FROM review_logs WHERE card_id=?)",OffsetDateTime.now().minusDays(2-i).minusSeconds(2),copy);
        }
        assertEquals(0,weak(token).path("total").asInt());
        grade(token,root,"again");
        assertTrue(weak(token).at("/cards/0/reasons").toString().contains("very_lapses"));
        String other=newUser();assertEquals(0,weak(other).path("total").asInt());assertEquals(0,weak(other).path("pendingPaths").size());
    }
}
