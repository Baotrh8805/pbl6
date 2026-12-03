package com.pbl6.flashcard.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.pbl6.flashcard.repository.DeckCardRefRepository;
import com.pbl6.flashcard.repository.FlashcardRepository;
import com.pbl6.flashcard.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class DeckMergeReferenceIT extends IntegrationTest {

    @Autowired
    private FlashcardRepository flashcardRepository;

    @Autowired
    private DeckCardRefRepository deckCardRefRepository;

    @Test
    void duplicate_preview_and_selection_work_for_copy_and_reference() throws Exception {
        String token = newUser();
        JsonNode first = read(call(post("/api/decks"), token, Map.of(
                "title", "Bộ A", "level", "N5", "cards", List.of(Map.of("term", " ｶﾀｶﾅ ", "meaning", "Nghĩa A"))
        )).andExpect(status().isCreated()));
        JsonNode second = read(call(post("/api/decks"), token, Map.of(
                "title", "Bộ B", "level", "N5", "cards", List.of(Map.of("term", "カタカナ", "meaning", "Nghĩa B"))
        )).andExpect(status().isCreated()));
        String firstDeck = first.path("id").asText();
        String secondDeck = second.path("id").asText();
        String firstCard = first.path("cards").get(0).path("id").asText();
        String secondCard = second.path("cards").get(0).path("id").asText();
        call(post("/api/reviews"), token, Map.of("cardId", secondCard, "grade", "good")).andExpect(status().isOk());

        JsonNode groups = read(call(get("/api/decks/merge/duplicates")
                .param("sourceDeckIds", firstDeck, secondDeck).param("mergeMode", "REFERENCE"), token, null)
                .andExpect(status().isOk()));
        assertEquals(1, groups.size());
        JsonNode group = groups.get(0);
        assertEquals("カタカナ", group.path("term").asText());
        assertEquals(2, group.path("cards").size());
        assertEquals(secondCard, group.path("defaultSource").path("cardId").asText());
        assertEquals("Nghĩa A", group.path("cards").get(0).path("meaning").asText());
        assertEquals("Bộ B", group.path("cards").get(1).path("sourceDeckTitle").asText());

        var cardA = Map.of("sourceDeckId", firstDeck, "cardId", firstCard);
        var cardB = Map.of("sourceDeckId", secondDeck, "cardId", secondCard);
        JsonNode ref = read(call(post("/api/decks/merge"), token, Map.of(
                "sourceDeckIds", List.of(firstDeck, secondDeck), "newDeckTitle", "Tham chiếu A",
                "mergeMode", "REFERENCE", "duplicateChoices", Map.of("カタカナ", List.of(cardA))
        )).andExpect(status().isOk()));
        assertEquals(1, ref.path("cards").size());
        assertEquals(firstCard, ref.path("cards").get(0).path("id").asText());

        JsonNode allRef = read(call(post("/api/decks/merge"), token, Map.of(
                "sourceDeckIds", List.of(firstDeck, secondDeck), "newDeckTitle", "Tham chiếu cả hai",
                "mergeMode", "REFERENCE", "duplicateChoices", Map.of("カタカナ", List.of(cardA, cardB))
        )).andExpect(status().isOk()));
        assertEquals(2, allRef.path("cards").size());
        assertEquals(secondCard, allRef.path("cards").get(1).path("id").asText());

        JsonNode copy = read(call(post("/api/decks/merge"), token, Map.of(
                "sourceDeckIds", List.of(firstDeck, secondDeck), "newDeckTitle", "Bản sao B",
                "mergeMode", "COPY", "duplicateChoices", Map.of("カタカナ", List.of(cardB))
        )).andExpect(status().isOk()));
        assertEquals(1, copy.path("cards").size());
        assertEquals("Nghĩa B", copy.path("cards").get(0).path("meaning").asText());
        String copiedCard = copy.path("cards").get(0).path("id").asText();
        assertNotEquals(secondCard, copiedCard);
        JsonNode reviews = read(call(get("/api/reviews"), token, null).andExpect(status().isOk()));
        assertTrue(java.util.stream.StreamSupport.stream(reviews.spliterator(), false)
                .anyMatch(r -> copiedCard.equals(r.path("cardId").asText()) && r.path("reps").asInt() == 1));

        call(post("/api/decks/merge"), token, Map.of(
                "sourceDeckIds", List.of(firstDeck, secondDeck), "newDeckTitle", "Không hợp lệ",
                "duplicateChoices", Map.of("カタカナ", List.of(Map.of("sourceDeckId", firstDeck, "cardId", secondCard)))
        )).andExpect(status().isConflict());
    }

    @Test
    void reference_merge_reuses_cards_and_srs_without_duplicating_flashcards_or_deleting_reviews() throws Exception {
        String token = newUser();
        String otherEmail = newEmail();
        String otherToken = newUser(otherEmail);

        // Bộ 1: 勉強 (chưa học), 水 (chưa học)
        JsonNode deck1 = read(call(post("/api/decks"), token, Map.of(
                "title", "N5 A", "level", "N5",
                "cards", List.of(
                        Map.of("term", "勉強", "reading", "べんきょう", "meaning", "học tập"),
                        Map.of("term", "水", "reading", "みず", "meaning", "nước")
                ))).andExpect(status().isCreated()));
        String d1Id = deck1.get("id").asText();
        String d1StudyCard = deck1.get("cards").get(0).get("id").asText();
        String d1WaterCard = deck1.get("cards").get(1).get("id").asText();

        // Bộ 2: 勉強 (đã học 2 lượt), 山 (chưa học), 花 (chưa học)
        JsonNode deck2 = read(call(post("/api/decks"), token, Map.of(
                "title", "N5 B", "level", "N5",
                "cards", List.of(
                        Map.of("term", "勉強", "reading", "べんきょう", "meaning", "học hành"),
                        Map.of("term", "山", "reading", "やま", "meaning", "núi"),
                        Map.of("term", "花", "reading", "はな", "meaning", "hoa")
                ))).andExpect(status().isCreated()));
        String d2Id = deck2.get("id").asText();
        String d2StudyCard = deck2.get("cards").get(0).get("id").asText();
        String d2MountainCard = deck2.get("cards").get(1).get("id").asText();

        // Tạo tiến độ SRS cao hơn cho 勉強 ở Bộ 2
        call(post("/api/reviews"), token, Map.of("cardId", d2StudyCard, "grade", "good")).andExpect(status().isOk());
        call(post("/api/reviews"), token, Map.of("cardId", d2StudyCard, "grade", "easy")).andExpect(status().isOk());

        // Cấm deleteSourceDecks = true khi tạo bộ tham chiếu
        call(post("/api/decks/merge"), token, Map.of(
                "sourceDeckIds", List.of(d1Id, d2Id),
                "newDeckTitle", "Bộ ghép lỗi",
                "mergeMode", "REFERENCE",
                "deleteSourceDecks", true
        )).andExpect(status().isBadRequest());

        long cardCountBefore = flashcardRepository.count();

        // Tạo bộ tham chiếu với lọc trùng lặp
        JsonNode refDeck = read(call(post("/api/decks/merge"), token, Map.of(
                "sourceDeckIds", List.of(d1Id, d2Id),
                "newDeckTitle", "Tổng hợp Tham chiếu",
                "newDeckLevel", "N5",
                "skipDuplicates", true,
                "mergeMode", "REFERENCE"
        )).andExpect(status().isOk()));

        String refId = refDeck.get("id").asText();
        assertEquals("reference", refDeck.get("deckType").asText());
        assertEquals("private", refDeck.get("visibility").asText());
        assertEquals(4, refDeck.get("cards").size(), "4 từ duy nhất sau khi lọc trùng 勉強");

        // Không sinh thêm bất kỳ dòng flashcards nào; bảng deck_card_refs lưu 4 tham chiếu
        assertEquals(cardCountBefore, flashcardRepository.count());
        assertTrue(flashcardRepository.findByDeck_IdOrderByPositionAsc(refId).isEmpty());
        assertEquals(4, deckCardRefRepository.findByDeckIdOrderByPositionAsc(refId).size());

        // Từ trùng 勉強 phải chọn cardId của Bộ 2 (vì có SRS tốt hơn) và khác cardId của Bộ 1
        String pickedStudyCardId = refDeck.get("cards").get(0).get("id").asText();
        assertEquals(d2StudyCard, pickedStudyCardId);
        assertNotEquals(d1StudyCard, pickedStudyCardId);
        assertEquals(d2Id, refDeck.get("cards").get(0).get("sourceDeckId").asText());
        assertEquals("N5 B", refDeck.get("cards").get(0).get("sourceDeckTitle").asText());

        // Học thẻ 水 từ bộ tham chiếu -> cập nhật thẳng vào reviews của thẻ 水 ở Bộ 1
        call(post("/api/reviews"), token, Map.of("cardId", d1WaterCard, "grade", "good")).andExpect(status().isOk());
        JsonNode reviews = read(call(get("/api/reviews"), token, null).andExpect(status().isOk()));
        assertEquals(2, reviews.size(), "Chỉ có 2 dòng reviews gốc (勉強 ở Bộ 2 và 水 ở Bộ 1)");

        // Sửa nội dung thẻ 山 ở Bộ 2 -> bộ tham chiếu thấy nội dung mới ngay
        call(put("/api/decks/" + d2Id + "/cards/" + d2MountainCard), token,
                Map.of("term", "山", "reading", "やま", "meaning", "ngọn núi cao"))
                .andExpect(status().isOk());
        JsonNode refreshedRef = read(call(get("/api/decks/" + refId), token, null).andExpect(status().isOk()));
        String updatedMeaning = "";
        for (JsonNode c : refreshedRef.get("cards")) {
            if (d2MountainCard.equals(c.get("id").asText())) {
                updatedMeaning = c.get("meaning").asText();
            }
        }
        assertEquals("ngọn núi cao", updatedMeaning);

        // Quiz & Export CSV hoạt động trên bộ tham chiếu
        JsonNode caps = read(call(get("/api/decks/" + refId + "/quiz-capabilities"), token, null)
                .andExpect(status().isOk()));
        assertEquals(4, caps.get("meaning").asInt());

        JsonNode quizAttempt = read(call(post("/api/quiz-attempts"), token,
                Map.of("deckId", refId, "size", 4, "mode", "practice")).andExpect(status().isOk()));
        assertEquals(4, quizAttempt.get("questions").size());

        String csv = call(get("/api/decks/" + refId + "/export?format=csv"), token, null)
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertTrue(csv.contains("勉強") && csv.contains("水") && csv.contains("ngọn núi cao"));

        // Quy tắc bảo vệ: không cho công khai, chia sẻ, tạo share-link, thêm thẻ hoặc sửa thẻ trực tiếp
        call(put("/api/decks/" + refId), token, Map.of(
                "title", "Tổng hợp Tham chiếu", "level", "N5", "visibility", "public"
        )).andExpect(status().isBadRequest());
        call(put("/api/decks/" + refId + "/shares"), token, Map.of(
                "email", otherEmail, "permission", "VIEWER"
        )).andExpect(status().isBadRequest());
        call(post("/api/decks/" + refId + "/share-link"), token, Map.of())
                .andExpect(status().isBadRequest());
        call(post("/api/decks/" + refId + "/cards"), token, Map.of(
                "term", "火", "meaning", "lửa"
        )).andExpect(status().isBadRequest());
        call(put("/api/decks/" + refId + "/cards/" + d2MountainCard), token, Map.of(
                "term", "山", "meaning", "sửa lậu"
        )).andExpect(status().isBadRequest());

        // Gỡ 1 thẻ khỏi bộ tham chiếu: thẻ gốc & reviews gốc vẫn còn nguyên
        call(delete("/api/decks/" + refId + "/cards/" + d2StudyCard), token, null)
                .andExpect(status().isNoContent());
        JsonNode afterUnlink = read(call(get("/api/decks/" + refId), token, null).andExpect(status().isOk()));
        assertEquals(3, afterUnlink.get("cards").size());
        assertEquals(2, read(call(get("/api/reviews"), token, null).andExpect(status().isOk())).size());
        assertTrue(flashcardRepository.findById(d2StudyCard).isPresent());

        // Ghép thêm với bộ công khai của người khác -> khi họ khóa về private thì thẻ đó tự ẩn
        JsonNode bobPublic = read(call(post("/api/decks"), otherToken, Map.of(
                "title", "Bob Public", "level", "N5", "visibility", "public",
                "cards", List.of(Map.of("term", "川", "reading", "かわ", "meaning", "sông"))
        )).andExpect(status().isCreated()));
        String bobDeckId = bobPublic.get("id").asText();

        JsonNode mixedRef = read(call(post("/api/decks/merge"), token, Map.of(
                "sourceDeckIds", List.of(d1Id, bobDeckId),
                "newDeckTitle", "Ghép với cộng đồng",
                "mergeMode", "REFERENCE"
        )).andExpect(status().isOk()));
        assertEquals(3, mixedRef.get("cards").size());

        // Bob chuyển bộ thành private
        call(put("/api/decks/" + bobDeckId), otherToken, Map.of(
                "title", "Bob Public", "level", "N5", "visibility", "private"
        )).andExpect(status().isOk());

        JsonNode mixedAfterRevoke = read(call(get("/api/decks/" + mixedRef.get("id").asText()), token, null)
                .andExpect(status().isOk()));
        assertEquals(2, mixedAfterRevoke.get("cards").size(), "Thẻ từ bộ đã chuyển private tự động bị ẩn");

        // Xoá bộ tham chiếu -> không làm mất flashcards hay reviews gốc
        call(delete("/api/decks/" + refId), token, null).andExpect(status().isNoContent());
        call(get("/api/decks/" + refId), token, null).andExpect(status().isNotFound());
        assertEquals(2, read(call(get("/api/reviews"), token, null).andExpect(status().isOk())).size(),
                "Xoá bộ tham chiếu không xoá reviews gốc");
        assertEquals(2, read(call(get("/api/decks/" + d1Id), token, null).andExpect(status().isOk())).get("cards").size());
        assertEquals(3, read(call(get("/api/decks/" + d2Id), token, null).andExpect(status().isOk())).get("cards").size());
    }
}
