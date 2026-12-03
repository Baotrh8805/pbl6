package com.pbl6.flashcard.model;

import jakarta.persistence.*;

import java.io.Serializable;
import java.util.Objects;

/**
 * Liên kết tham chiếu từ một bộ thẻ ghép dạng REFERENCE tới thẻ gốc trong bảng flashcards.
 * Không nhân bản thẻ và dùng chung trực tiếp bản ghi SRS (reviews) của card_id gốc.
 */
@Entity
@Table(name = "deck_card_refs", indexes = {
        @Index(name = "idx_deck_card_refs_deck_pos", columnList = "deck_id, position"),
        @Index(name = "idx_deck_card_refs_card", columnList = "card_id")
})
@IdClass(DeckCardRef.DeckCardRefId.class)
public class DeckCardRef {

    @Id
    @Column(name = "deck_id", nullable = false, length = 255)
    private String deckId;

    @Id
    @Column(name = "card_id", nullable = false, length = 255)
    private String cardId;

    @Column(name = "source_deck_id", length = 255)
    private String sourceDeckId;

    @Column(nullable = false)
    private Integer position;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "card_id", insertable = false, updatable = false)
    private Flashcard card;

    public DeckCardRef() {}

    public DeckCardRef(String deckId, String cardId, String sourceDeckId, Integer position) {
        this.deckId = deckId;
        this.cardId = cardId;
        this.sourceDeckId = sourceDeckId;
        this.position = position;
    }

    public String getDeckId() { return deckId; }
    public void setDeckId(String deckId) { this.deckId = deckId; }

    public String getCardId() { return cardId; }
    public void setCardId(String cardId) { this.cardId = cardId; }

    public String getSourceDeckId() { return sourceDeckId; }
    public void setSourceDeckId(String sourceDeckId) { this.sourceDeckId = sourceDeckId; }

    public Integer getPosition() { return position; }
    public void setPosition(Integer position) { this.position = position; }

    public Flashcard getCard() { return card; }

    public static class DeckCardRefId implements Serializable {
        private String deckId;
        private String cardId;

        public DeckCardRefId() {}

        public DeckCardRefId(String deckId, String cardId) {
            this.deckId = deckId;
            this.cardId = cardId;
        }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof DeckCardRefId that)) return false;
            return Objects.equals(deckId, that.deckId) && Objects.equals(cardId, that.cardId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(deckId, cardId);
        }
    }
}
