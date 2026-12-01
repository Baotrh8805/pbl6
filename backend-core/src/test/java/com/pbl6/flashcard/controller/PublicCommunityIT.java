package com.pbl6.flashcard.controller;

import com.pbl6.flashcard.model.Deck;
import com.pbl6.flashcard.support.IntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PublicCommunityIT extends IntegrationTest {

    @Test
    void anonymous_stats_count_learners_and_public_content() throws Exception {
        String url = "/api/public/community-stats";
        var before = read(call(get(url), null, null).andExpect(status().isOk()));
        String token = newUser();
        createDeck(token, Deck.PUBLIC);
        createDeck(token, Deck.PRIVATE);

        call(get(url), null, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.learnerCount").value(before.get("learnerCount").asInt() + 1))
                .andExpect(jsonPath("$.communityDeckCount").value(before.get("communityDeckCount").asInt() + 1))
                .andExpect(jsonPath("$.publicCardCount").value(before.get("publicCardCount").asInt() + 1));
    }

    private void createDeck(String token, String visibility) throws Exception {
        call(post("/api/decks"), token, Map.of(
                "title", visibility + " stats fixture",
                "level", "N5",
                "visibility", visibility,
                "cards", List.of(Map.of("term", "犬", "meaning", "chó"))))
                .andExpect(status().isCreated());
    }
}
