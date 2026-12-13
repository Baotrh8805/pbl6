package com.pbl6.flashcard.repository;

import com.pbl6.flashcard.dto.deck.QuizResultResponse;
import com.pbl6.flashcard.model.QuizResult;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface QuizResultRepository extends JpaRepository<QuizResult, Long> {

    interface ParticipantResultRow {
        Long getId();
        Long getUserId();
        String getFullName();
        String getEmail();
        int getScore();
        int getTotal();
        String getMode();
        UUID getAttemptId();
        Integer getDurationSeconds();
        Instant getCreatedAt();
    }

    @Query("SELECT new com.pbl6.flashcard.dto.deck.QuizResultResponse("
            + "q.deckId, COALESCE(d.title, cq.title, 'Bài kiểm tra đã xoá'), q.score, q.total, q.mode, q.createdAt, "
            + "q.attemptId, q.customQuizId, CASE WHEN q.customQuizId IS NOT NULL THEN 'custom' ELSE 'deck' END, q.durationSeconds) "
            + "FROM QuizResult q "
            + "LEFT JOIN Deck d ON d.id = q.deckId "
            + "LEFT JOIN CustomQuiz cq ON cq.id = q.customQuizId "
            + "WHERE q.userId = :uid ORDER BY q.createdAt DESC, q.id DESC")
    List<QuizResultResponse> findRecent(@Param("uid") Long uid, Pageable page);

    @Query(value = "SELECT new com.pbl6.flashcard.dto.deck.QuizResultResponse("
            + "q.deckId, COALESCE(d.title, cq.title, 'Bài kiểm tra đã xoá'), q.score, q.total, q.mode, q.createdAt, "
            + "q.attemptId, q.customQuizId, CASE WHEN q.customQuizId IS NOT NULL THEN 'custom' ELSE 'deck' END, q.durationSeconds) "
            + "FROM QuizResult q "
            + "LEFT JOIN Deck d ON d.id = q.deckId "
            + "LEFT JOIN CustomQuiz cq ON cq.id = q.customQuizId "
            + "WHERE q.userId = :uid "
            + "AND (:targetType = 'all' "
            + "     OR (:targetType = 'custom' AND q.customQuizId IS NOT NULL) "
            + "     OR (:targetType = 'deck' AND q.deckId IS NOT NULL)) "
            + "AND (:mode = 'all' OR q.mode = :mode) "
            + "ORDER BY q.createdAt DESC, q.id DESC",
            countQuery = "SELECT count(q) FROM QuizResult q "
                    + "WHERE q.userId = :uid "
                    + "AND (:targetType = 'all' "
                    + "     OR (:targetType = 'custom' AND q.customQuizId IS NOT NULL) "
                    + "     OR (:targetType = 'deck' AND q.deckId IS NOT NULL)) "
                    + "AND (:mode = 'all' OR q.mode = :mode)")
    Page<QuizResultResponse> findFiltered(@Param("uid") Long uid,
                                          @Param("targetType") String targetType,
                                          @Param("mode") String mode,
                                          Pageable pageable);

    List<QuizResult> findByUserIdAndCustomQuizIdInOrderByCreatedAtDesc(Long userId, Collection<UUID> customQuizIds);

    List<QuizResult> findByCustomQuizIdAndUserIdOrderByCreatedAtDesc(UUID customQuizId, Long userId);

    @Query("SELECT q.id AS id, q.userId AS userId, u.fullName AS fullName, u.email AS email, "
            + "q.score AS score, q.total AS total, q.mode AS mode, q.attemptId AS attemptId, "
            + "q.durationSeconds AS durationSeconds, q.createdAt AS createdAt "
            + "FROM QuizResult q, User u "
            + "WHERE u.id = q.userId AND q.customQuizId = :quizId "
            + "ORDER BY q.createdAt DESC, q.id DESC")
    List<ParticipantResultRow> findParticipantResults(@Param("quizId") UUID quizId);

    long countByUserId(Long userId);
}
