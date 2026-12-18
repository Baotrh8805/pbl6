package com.pbl6.flashcard.repository;

import com.pbl6.flashcard.dto.deck.ShareMemberResponse;
import com.pbl6.flashcard.model.CustomQuizShare;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CustomQuizShareRepository extends JpaRepository<CustomQuizShare, CustomQuizShare.CustomQuizShareId> {

    interface QuizShareCount {
        UUID getQuizId();
        long getCount();
    }

    Optional<CustomQuizShare> findByQuizIdAndUserId(UUID quizId, Long userId);

    boolean existsByQuizIdAndUserId(UUID quizId, Long userId);

    void deleteByQuizIdAndUserId(UUID quizId, Long userId);

    @Query("SELECT new com.pbl6.flashcard.dto.deck.ShareMemberResponse(s.userId, u.email, u.fullName, 'VIEWER') "
            + "FROM CustomQuizShare s, User u WHERE u.id = s.userId AND s.quizId = :quizId ORDER BY u.email")
    List<ShareMemberResponse> findMembers(@Param("quizId") UUID quizId);

    @Query("SELECT s.quizId AS quizId, count(s) AS count FROM CustomQuizShare s WHERE s.quizId IN :quizIds GROUP BY s.quizId")
    List<QuizShareCount> countByQuizIds(@Param("quizIds") Collection<UUID> quizIds);
}
