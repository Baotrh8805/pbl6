package com.pbl6.flashcard.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.pbl6.flashcard.support.IntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CustomQuizIT extends IntegrationTest {

    @Test
    void multi_deck_dynamic_quiz_balances_sources_records_duration_and_supports_password_protected_share_link() throws Exception {
        String alice = newUser();
        String bobEmail = newEmail();
        String bob = newUser(bobEmail);

        // Alice tạo 2 bộ thẻ riêng tư: 1 bộ nhỏ (2 thẻ) và 1 bộ lớn (8 thẻ)
        JsonNode smallDeck = read(call(post("/api/decks"), alice, Map.of(
                "title", "Bộ nhỏ N5",
                "level", "N5",
                "visibility", "private",
                "cards", List.of(
                        Map.of("term", "水", "reading", "みず", "meaning", "nước"),
                        Map.of("term", "火", "reading", "ひ", "meaning", "lửa")
                )
        )).andExpect(status().isCreated()));

        JsonNode largeDeck = read(call(post("/api/decks"), alice, Map.of(
                "title", "Bộ lớn N5",
                "level", "N5",
                "visibility", "private",
                "cards", List.of(
                        Map.of("term", "木", "reading", "き", "meaning", "cây"),
                        Map.of("term", "山", "reading", "やま", "meaning", "núi"),
                        Map.of("term", "川", "reading", "かわ", "meaning", "sông"),
                        Map.of("term", "海", "reading", "うみ", "meaning", "biển"),
                        Map.of("term", "空", "reading", "そら", "meaning", "bầu trời"),
                        Map.of("term", "雨", "reading", "あめ", "meaning", "mưa"),
                        Map.of("term", "雪", "reading", "ゆき", "meaning", "tuyết"),
                        Map.of("term", "風", "reading", "かぜ", "meaning", "gió")
                )
        )).andExpect(status().isCreated()));

        String smallId = smallDeck.path("id").asText();
        String largeId = largeDeck.path("id").asText();
        Set<String> smallCardIds = new HashSet<>();
        smallDeck.path("cards").forEach(c -> smallCardIds.add(c.path("id").asText()));
        Set<String> largeCardIds = new HashSet<>();
        largeDeck.path("cards").forEach(c -> largeCardIds.add(c.path("id").asText()));

        // Kiểm tra năng lực gộp nhiều bộ thẻ
        JsonNode caps = read(call(post("/api/custom-quizzes/capabilities"), alice, Map.of(
                "sourceDeckIds", List.of(smallId, largeId)
        )).andExpect(status().isOk()));
        assertEquals(10, caps.path("totalCards").asInt());
        assertEquals(10, caps.path("distinctTerms").asInt());
        assertEquals(10, caps.path("capabilities").path("meaning").asInt());

        // Tạo bài kiểm tra riêng chế độ DYNAMIC (4 câu, giới hạn 10 phút = 600s)
        JsonNode created = read(call(post("/api/custom-quizzes"), alice, Map.of(
                "title", "Đề tổng hợp Thiên nhiên N5",
                "description", "Gộp bộ nhỏ và bộ lớn",
                "level", "N5",
                "sourceDeckIds", List.of(smallId, largeId),
                "questionCount", 4,
                "timeLimitSeconds", 600,
                "questionTypes", List.of("meaning"),
                "generationMode", "DYNAMIC"
        )).andExpect(status().isCreated()));
        String quizId = created.path("id").asText();
        assertTrue(created.path("isOwner").asBoolean());
        assertEquals(2, created.path("sourceDecks").size());
        assertEquals(10, created.path("totalSourceCards").asInt());

        // Mở lượt thi exam trên đề tự tạo: nhờ Round-robin, cả Bộ nhỏ lẫn Bộ lớn đều có câu hỏi trong đề 4 câu
        JsonNode attempt = read(call(post("/api/quiz-attempts"), alice, Map.of(
                "customQuizId", quizId,
                "mode", "exam"
        )).andExpect(status().isOk()));
        String attemptId = attempt.path("attemptId").asText();
        assertEquals(600, attempt.path("timeLimitSeconds").asInt());
        assertEquals(quizId, attempt.path("customQuizId").asText());
        assertEquals("Đề tổng hợp Thiên nhiên N5", attempt.path("quizTitle").asText());
        assertEquals(4, attempt.path("questions").size());

        boolean hasFromSmall = false;
        boolean hasFromLarge = false;
        for (JsonNode q : attempt.path("questions")) {
            String cid = q.path("cardId").asText();
            if (smallCardIds.contains(cid)) hasFromSmall = true;
            if (largeCardIds.contains(cid)) hasFromLarge = true;
        }
        assertTrue(hasFromSmall, "Đề 4 câu phải có câu hỏi đại diện từ Bộ nhỏ");
        assertTrue(hasFromLarge, "Đề 4 câu phải có câu hỏi đại diện từ Bộ lớn");

        // Lưu đáp án cho câu đầu tiên rồi nộp bài
        JsonNode q0 = attempt.path("questions").get(0);
        String chosen0 = q0.path("options").get(0).asText();
        call(put("/api/quiz-attempts/" + attemptId + "/answers/" + q0.path("cardId").asText()),
                alice, Map.of("option", chosen0)).andExpect(status().isOk());
        call(post("/api/quiz-attempts/" + attemptId + "/submit"), alice, Map.of())
                .andExpect(status().isOk());

        // Lịch sử chung và lịch sử phân trang trả đủ attemptId, customQuizId, targetType = custom, durationSeconds
        JsonNode recent = read(call(get("/api/quiz-results"), alice, null).andExpect(status().isOk()));
        assertEquals(1, recent.size());
        assertEquals("custom", recent.get(0).path("targetType").asText());
        assertEquals(quizId, recent.get(0).path("customQuizId").asText());
        assertEquals(attemptId, recent.get(0).path("attemptId").asText());
        assertEquals("Đề tổng hợp Thiên nhiên N5", recent.get(0).path("deckTitle").asText());
        assertTrue(recent.get(0).hasNonNull("durationSeconds"));

        JsonNode historyPage = read(call(get("/api/quiz-results/history")
                .param("type", "custom").param("mode", "exam"), alice, null).andExpect(status().isOk()));
        assertEquals(1, historyPage.path("totalElements").asInt());

        // Xem lại chi tiết bài làm qua attemptId
        JsonNode reviewState = read(call(get("/api/quiz-attempts/" + attemptId), alice, null).andExpect(status().isOk()));
        assertTrue(reviewState.path("finished").asBoolean());
        assertFalse(reviewState.path("questions").get(0).path("feedback").isNull());

        // Chia sẻ qua liên kết /q/:token có mật khẩu
        JsonNode shareLink = read(call(post("/api/custom-quizzes/" + quizId + "/share-link"),
                alice, Map.of("password", "nihon2026")).andExpect(status().isOk()));
        String shareToken = shareLink.path("token").asText();
        assertTrue(shareLink.path("hasPassword").asBoolean());

        // Bob không có mật khẩu hoặc sai mật khẩu -> 403
        call(post("/api/custom-quizzes/share-link/" + shareToken + "/accept"), bob, Map.of())
                .andExpect(status().isForbidden());
        call(post("/api/custom-quizzes/share-link/" + shareToken + "/accept"), bob, Map.of("password", "sai-mat-khau"))
                .andExpect(status().isForbidden());

        // Bob nhập đúng mật khẩu -> nhận quyền làm đề dù 2 bộ thẻ nguồn của Alice vẫn là private
        JsonNode accepted = read(call(post("/api/custom-quizzes/share-link/" + shareToken + "/accept"),
                bob, Map.of("password", "nihon2026")).andExpect(status().isOk()));
        assertEquals(quizId, accepted.path("quizId").asText());

        // Bộ thẻ gốc của Alice vẫn không bị lộ cho Bob tải trực tiếp
        call(get("/api/decks/" + smallId), bob, null).andExpect(status().isNotFound());

        // Nhưng Bob làm được bài kiểm tra được chia sẻ
        JsonNode bobList = read(call(get("/api/custom-quizzes"), bob, null).andExpect(status().isOk()));
        assertEquals(1, bobList.size());
        assertFalse(bobList.get(0).path("isOwner").asBoolean());

        JsonNode bobAttempt = read(call(post("/api/quiz-attempts"), bob, Map.of(
                "customQuizId", quizId,
                "mode", "exam"
        )).andExpect(status().isOk()));
        assertEquals(4, bobAttempt.path("questions").size());
        call(post("/api/quiz-attempts/" + bobAttempt.path("attemptId").asText() + "/submit"), bob, Map.of())
                .andExpect(status().isOk());

        // Alice xem bảng lịch sử của đề thấy cả lượt làm của Bob trong participantResults
        JsonNode quizResults = read(call(get("/api/custom-quizzes/" + quizId + "/results"), alice, null)
                .andExpect(status().isOk()));
        assertEquals(1, quizResults.path("myResults").size());
        assertEquals(2, quizResults.path("participantResults").size());

        // Bob bấm bỏ lưu đề được chia sẻ -> không ảnh hưởng đề gốc của Alice
        call(delete("/api/custom-quizzes/" + quizId), bob, null).andExpect(status().isNoContent());
        assertEquals(0, read(call(get("/api/custom-quizzes"), bob, null).andExpect(status().isOk())).size());
        assertEquals(1, read(call(get("/api/custom-quizzes"), alice, null).andExpect(status().isOk())).size());

        // Alice xoá đề -> 2 bộ thẻ gốc vẫn an toàn
        call(delete("/api/custom-quizzes/" + quizId), alice, null).andExpect(status().isNoContent());
        call(get("/api/decks/" + smallId), alice, null).andExpect(status().isOk());
        call(get("/api/decks/" + largeId), alice, null).andExpect(status().isOk());
    }

    @Test
    void fixed_mode_supports_preview_customization_and_hides_answers_from_shared_recipients() throws Exception {
        String alice = newUser();
        String bobEmail = newEmail();
        String bob = newUser(bobEmail);

        JsonNode deck = read(call(post("/api/decks"), alice, Map.of(
                "title", "Từ vựng N4",
                "level", "N4",
                "cards", List.of(
                        Map.of("term", "約束", "reading", "やくそく", "meaning", "lời hứa"),
                        Map.of("term", "準備", "reading", "じゅんび", "meaning", "chuẩn bị"),
                        Map.of("term", "連絡", "reading", "れんらく", "meaning", "liên lạc")
                )
        )).andExpect(status().isCreated()));
        String deckId = deck.path("id").asText();

        // Sinh câu hỏi nháp để xem trước và tùy chỉnh
        JsonNode draft = read(call(post("/api/custom-quizzes/preview-questions"), alice, Map.of(
                "sourceDeckIds", List.of(deckId),
                "questionCount", 2,
                "questionTypes", List.of("meaning")
        )).andExpect(status().isOk()));
        assertEquals(2, draft.size());

        // Lưu đề cố định FIXED gồm 1 câu sửa từ nháp + 1 câu tự soạn hoàn toàn (không gắn thẻ)
        List<Map<String, Object>> fixedQuestions = List.of(
                Map.of(
                        "id", "q1",
                        "prompt", "約束",
                        "reading", "やくそく",
                        "options", List.of("lời hứa (đã chỉnh sửa)", "chuẩn bị", "liên lạc"),
                        "correctIndex", 0,
                        "explanation", "Yakusoku = lời hứa, cuộc hẹn"
                ),
                Map.of(
                        "id", "q2",
                        "prompt", "Trợ từ đúng: 友達（　）約束しました。",
                        "options", List.of("を", "と", "が"),
                        "correctIndex", 1,
                        "explanation", "Đi với と khi hứa với ai đó"
                )
        );

        JsonNode fixedQuiz = read(call(post("/api/custom-quizzes"), alice, Map.of(
                "title", "Đề kiểm tra cố định N4",
                "level", "N4",
                "sourceDeckIds", List.of(deckId),
                "questionCount", 2,
                "generationMode", "FIXED",
                "fixedQuestions", fixedQuestions,
                "shuffleQuestions", false,
                "shuffleOptions", false
        )).andExpect(status().isCreated()));
        String quizId = fixedQuiz.path("id").asText();
        assertEquals(2, fixedQuiz.path("fixedQuestions").size(), "Chủ đề được xem lại cấu hình fixedQuestions để chỉnh sửa");

        // Chia sẻ đề trực tiếp qua Email cho Bob
        JsonNode members = read(call(put("/api/custom-quizzes/" + quizId + "/shares"),
                alice, Map.of("email", bobEmail)).andExpect(status().isOk()));
        assertEquals(1, members.size());

        // Bob xem chi tiết đề: fixedQuestions phải ẩn (null) để không lộ correctIndex
        JsonNode bobDetail = read(call(get("/api/custom-quizzes/" + quizId), bob, null).andExpect(status().isOk()));
        assertTrue(bobDetail.path("fixedQuestions").isMissingNode() || bobDetail.path("fixedQuestions").isNull());

        // Bob vào làm bài và chọn đúng cả 2 câu cố định
        JsonNode bobPaper = read(call(post("/api/quiz-attempts"), bob, Map.of(
                "customQuizId", quizId,
                "mode", "exam"
        )).andExpect(status().isOk()));
        assertEquals(2, bobPaper.path("questions").size());
        assertEquals("約束", bobPaper.path("questions").get(0).path("term").asText());
        assertEquals("Trợ từ đúng: 友達（　）約束しました。", bobPaper.path("questions").get(1).path("term").asText());

        Map<String, String> answers = new HashMap<>();
        answers.put(bobPaper.path("questions").get(0).path("cardId").asText(), "lời hứa (đã chỉnh sửa)");
        answers.put(bobPaper.path("questions").get(1).path("cardId").asText(), "と");

        JsonNode outcome = read(call(post("/api/quiz-attempts/" + bobPaper.path("attemptId").asText() + "/submit"),
                bob, Map.of("answers", answers)).andExpect(status().isOk()));
        assertEquals(2, outcome.path("score").asInt());
        assertEquals(2, outcome.path("total").asInt());
    }
}
