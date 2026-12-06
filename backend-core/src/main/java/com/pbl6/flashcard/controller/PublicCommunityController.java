package com.pbl6.flashcard.controller;

import com.pbl6.flashcard.model.Deck;
import com.pbl6.flashcard.model.Role;
import com.pbl6.flashcard.repository.DeckRepository;
import com.pbl6.flashcard.repository.FlashcardRepository;
import com.pbl6.flashcard.repository.UserRepository;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;

@RestController
public class PublicCommunityController {

    private final UserRepository users;
    private final DeckRepository decks;
    private final FlashcardRepository cards;

    public PublicCommunityController(UserRepository users, DeckRepository decks, FlashcardRepository cards) {
        this.users = users;
        this.decks = decks;
        this.cards = cards;
    }

    @GetMapping("/api/public/community-stats")
    public ResponseEntity<CommunityStats> stats() {
        var stats = new CommunityStats(
                users.countByRole(Role.USER),
                decks.countLibrary("", "", "", "community"),
                cards.countByDeck_Visibility(Deck.PUBLIC));
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(1)).cachePublic())
                .body(stats);
    }

    public record CommunityStats(long learnerCount, long communityDeckCount, long publicCardCount) {}
}
