package com.pbl6.flashcard.repository;

import com.pbl6.flashcard.model.DeckCardRef;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface DeckCardRefRepository extends JpaRepository<DeckCardRef, DeckCardRef.DeckCardRefId> {

    /** Tải toàn bộ liên kết kèm thẻ gốc và bộ thẻ gốc (fetch join để kiểm tra quyền xem và render tên bộ nguồn). */
    @Query("SELECT r FROM DeckCardRef r JOIN FETCH r.card c JOIN FETCH c.deck WHERE r.deckId = :deckId ORDER BY r.position ASC")
    List<DeckCardRef> findWithCardAndDeckByDeckId(@Param("deckId") String deckId);

    /** Batch load cho danh sách nhiều bộ thẻ (tránh N+1 khi liệt kê Bộ thẻ của tôi / Thư mục). */
    @Query("SELECT r FROM DeckCardRef r JOIN FETCH r.card c JOIN FETCH c.deck WHERE r.deckId IN :deckIds ORDER BY r.deckId ASC, r.position ASC")
    List<DeckCardRef> findWithCardAndDeckByDeckIdIn(@Param("deckIds") Collection<String> deckIds);

    List<DeckCardRef> findByDeckIdOrderByPositionAsc(String deckId);

    Optional<DeckCardRef> findByDeckIdAndCardId(String deckId, String cardId);

    @Modifying
    @Query("DELETE FROM DeckCardRef r WHERE r.deckId = :deckId AND r.cardId = :cardId")
    int deleteByDeckIdAndCardId(@Param("deckId") String deckId, @Param("cardId") String cardId);

    @Modifying
    @Query("DELETE FROM DeckCardRef r WHERE r.deckId = :deckId")
    int deleteAllByDeckId(@Param("deckId") String deckId);
}
