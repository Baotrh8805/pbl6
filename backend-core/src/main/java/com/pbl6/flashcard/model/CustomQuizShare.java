package com.pbl6.flashcard.model;

import jakarta.persistence.*;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** Quyền truy cập của người học được chia sẻ một bài kiểm tra riêng. */
@Entity
@Table(name = "custom_quiz_shares", indexes = {
        @Index(name = "idx_custom_quiz_shares_user", columnList = "user_id, created_at")
})
@IdClass(CustomQuizShare.CustomQuizShareId.class)
public class CustomQuizShare {

    @Id
    @Column(name = "quiz_id", nullable = false)
    private UUID quizId;

    @Id
    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public CustomQuizShare() {}

    public CustomQuizShare(UUID quizId, Long userId) {
        this.quizId = quizId;
        this.userId = userId;
        this.createdAt = Instant.now();
    }

    public UUID getQuizId() { return quizId; }
    public void setQuizId(UUID quizId) { this.quizId = quizId; }

    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }

    public Instant getCreatedAt() { return createdAt; }

    public static class CustomQuizShareId implements Serializable {
        private UUID quizId;
        private Long userId;

        public CustomQuizShareId() {}

        public CustomQuizShareId(UUID quizId, Long userId) {
            this.quizId = quizId;
            this.userId = userId;
        }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof CustomQuizShareId that)) return false;
            return Objects.equals(quizId, that.quizId) && Objects.equals(userId, that.userId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(quizId, userId);
        }
    }
}
