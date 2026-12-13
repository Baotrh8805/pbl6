package com.pbl6.flashcard.repository;

import com.pbl6.flashcard.model.CustomQuiz;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CustomQuizRepository extends JpaRepository<CustomQuiz, UUID> {

    List<CustomQuiz> findByOwnerIdOrderByUpdatedAtDesc(Long ownerId);

    Optional<CustomQuiz> findByShareToken(String shareToken);

    @Query("SELECT cq FROM CustomQuiz cq, CustomQuizShare s "
            + "WHERE s.quizId = cq.id AND s.userId = :uid ORDER BY s.createdAt DESC, cq.updatedAt DESC")
    List<CustomQuiz> findSharedWith(@Param("uid") Long uid);
}
