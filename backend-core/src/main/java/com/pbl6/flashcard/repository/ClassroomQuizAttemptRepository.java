package com.pbl6.flashcard.repository;

import com.pbl6.flashcard.model.ClassroomQuizAttempt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ClassroomQuizAttemptRepository extends JpaRepository<ClassroomQuizAttempt, UUID> {
    Optional<ClassroomQuizAttempt> findFirstByQuizIdAndUserIdAndExpiresAtAfter(Long quizId, Long userId, Instant now);

    /**
     * Một câu DELETE, không nạp từng entity rồi xoá: hai lượt "bắt đầu" cùng lúc (bấm hai lần, hai tab, StrictMode khi dev)
     * với kiểu nạp-rồi-xoá làm lượt sau xoá trúng dòng lượt trước vừa ghi -> StaleObjectStateException -> 500.
     */
    @Modifying
    @Query("DELETE FROM ClassroomQuizAttempt a WHERE a.quizId = :quizId AND a.userId = :userId")
    void deleteByQuizIdAndUserId(@Param("quizId") Long quizId, @Param("userId") Long userId);

    void deleteByExpiresAtBefore(Instant now);
}
