package com.pbl6.flashcard.model;

import jakarta.persistence.*;

import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

/** Bộ thẻ nguồn gắn với một bài kiểm tra riêng. */
@Entity
@Table(name = "custom_quiz_decks", indexes = {
        @Index(name = "idx_custom_quiz_decks_deck", columnList = "deck_id")
})
@IdClass(CustomQuizDeck.CustomQuizDeckId.class)
public class CustomQuizDeck {

    @Id
    @Column(name = "quiz_id", nullable = false)
    private UUID quizId;

    @Id
    @Column(name = "deck_id", nullable = false, length = 255)
    private String deckId;

    @Column(nullable = false)
    private int position = 1;

    public CustomQuizDeck() {}

    public CustomQuizDeck(UUID quizId, String deckId, int position) {
        this.quizId = quizId;
        this.deckId = deckId;
        this.position = position;
    }

    public UUID getQuizId() { return quizId; }
    public void setQuizId(UUID quizId) { this.quizId = quizId; }

    public String getDeckId() { return deckId; }
    public void setDeckId(String deckId) { this.deckId = deckId; }

    public int getPosition() { return position; }
    public void setPosition(int position) { this.position = position; }

    public static class CustomQuizDeckId implements Serializable {
        private UUID quizId;
        private String deckId;

        public CustomQuizDeckId() {}

        public CustomQuizDeckId(UUID quizId, String deckId) {
            this.quizId = quizId;
            this.deckId = deckId;
        }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof CustomQuizDeckId that)) return false;
            return Objects.equals(quizId, that.quizId) && Objects.equals(deckId, that.deckId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(quizId, deckId);
        }
    }
}
