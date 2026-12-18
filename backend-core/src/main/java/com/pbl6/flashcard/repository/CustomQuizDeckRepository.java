package com.pbl6.flashcard.repository;

import com.pbl6.flashcard.model.CustomQuizDeck;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface CustomQuizDeckRepository extends JpaRepository<CustomQuizDeck, CustomQuizDeck.CustomQuizDeckId> {

    List<CustomQuizDeck> findByQuizIdOrderByPositionAsc(UUID quizId);

    List<CustomQuizDeck> findByQuizIdInOrderByPositionAsc(Collection<UUID> quizIds);

    void deleteByQuizId(UUID quizId);
}
