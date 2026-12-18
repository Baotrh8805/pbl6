package com.pbl6.flashcard.repository;

import com.pbl6.flashcard.model.Deck;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface DeckRepository extends JpaRepository<Deck, String> {
    /** Rà soát 30/10 A5: tab Phổ biến cần điểm TB ≥ 4,5 VÀ ít nhất chừng này lượt đánh giá (một đánh giá 5 sao không đủ). */
    int POPULAR_MIN_RATINGS = 3;

    /** Người dùng đã lưu bản sao của bộ này chưa (chặn lưu trùng, A4). */
    boolean existsBySourceDeckIdAndOwnerId(String sourceDeckId, Long ownerId);

    // "Bộ thẻ của tôi": bộ thẻ mình sở hữu (gồm bản đã lưu từ Cộng đồng) + bộ được chia sẻ qua email.
    // Bộ thẻ public của người khác chỉ nằm ở Thư viện cộng đồng (LibraryService), không nằm ở đây.
    // EntityGraph: lấy luôn thẻ trong cùng query, tránh N+1 (1 query thẻ cho mỗi deck).
    @EntityGraph(attributePaths = "cards")
    @Query("SELECT DISTINCT d FROM Deck d WHERE d.ownerId = :uid "
            + "OR EXISTS (SELECT 1 FROM DeckShare s WHERE s.deckId = d.id AND s.userId = :uid) ORDER BY d.title ASC")
    List<Deck> findPersonalWithCards(@Param("uid") Long uid);

    /** Bộ thẻ trong 1 thư mục (chính nó, không gồm thư mục con); mọi bộ thẻ trong thư mục đều thuộc chủ thư mục (DeckService.ownedFolder). */
    @EntityGraph(attributePaths = "cards")
    @Query("SELECT DISTINCT d FROM Deck d WHERE d.folder.id = :folderId ORDER BY d.title ASC")
    List<Deck> findInFolderWithCards(@Param("folderId") UUID folderId);

    /** Bộ thẻ trong nhiều thư mục cùng lúc (cả cây con của một thư mục), cùng chủ. */
    @EntityGraph(attributePaths = "cards")
    @Query("SELECT DISTINCT d FROM Deck d WHERE d.folder.id IN :folderIds ORDER BY d.title ASC")
    List<Deck> findInFoldersWithCards(@Param("folderIds") java.util.Collection<UUID> folderIds);

    /** Khoá dòng deck khi ghi: 2 request thêm thẻ song song không lấy trùng position. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT d FROM Deck d WHERE d.id = :id")
    Optional<Deck> findByIdForUpdate(@Param("id") String id);

    long countByVisibility(String visibility);

    long countByOwnerId(Long ownerId);

    /** Tự xoá tài khoản: bộ thẻ riêng tư của người đó. */
    List<Deck> findByOwnerIdAndVisibility(Long ownerId, String visibility);

    long countByOfficialTrue();

    /** Bộ thẻ gốc mà người dùng đã lưu bản sao ("Học gì tiếp" không gợi ý lại bộ Thư viện đã có trong Bộ thẻ của tôi). */
    @Query("SELECT d.sourceDeckId FROM Deck d WHERE d.ownerId = :uid AND d.sourceDeckId IS NOT NULL")
    List<String> findClonedSourceIds(@Param("uid") Long uid);

    /** Bỏ cờ nổi bật hiện có (chỉ một bộ thẻ được featured). */
    @org.springframework.data.jpa.repository.Modifying
    @Query("UPDATE Deck d SET d.featured = false WHERE d.featured = true")
    int clearFeatured();

    /** Số bộ thẻ của từng chủ trong một trang người dùng (Admin Panel). */
    @Query("SELECT d.ownerId AS ownerId, count(d) AS n FROM Deck d WHERE d.ownerId IN :ids GROUP BY d.ownerId")
    List<OwnerCount> countByOwnerIds(@Param("ids") java.util.Collection<Long> ids);

    interface OwnerCount {
        Long getOwnerId();
        long getN();
    }

    /** Một dòng bộ thẻ trong Admin Panel. */
    interface AdminDeckRow {
        String getId();
        String getTitle();
        String getLevel();
        String getCategory();
        Long getOwnerId();
        String getOwnerEmail();
        String getVisibility();
        Boolean getOfficial();
        Boolean getFeatured();
        long getCardCount();
        Double getAvgStars();
        long getDownloads();
        long getOpenReports();
    }

    /** Admin: mọi bộ thẻ; q đã lower + escape (rỗng = không lọc); visibility rỗng, official/featured/ownerId null = không lọc. */
    @Query(value = """
            SELECT d.id AS "id", d.title AS "title", d.level AS "level", d.category AS "category",
                   d.owner_id AS "ownerId", u.email AS "ownerEmail", d.visibility AS "visibility",
                   d.is_official AS "official", d.is_featured AS "featured",
                   (CASE WHEN d.deck_type = 'REFERENCE'
                         THEN (SELECT count(*) FROM deck_card_refs r WHERE r.deck_id = d.id)
                         ELSE (SELECT count(*) FROM flashcards f WHERE f.deck_id = d.id) END) AS "cardCount",
                   (SELECT CAST(avg(r.stars) AS double precision) FROM deck_ratings r WHERE r.deck_id = d.id) AS "avgStars",
                   (SELECT count(DISTINCT c.owner_id) FROM decks c WHERE c.source_deck_id = d.id) AS "downloads",
                   (SELECT count(*) FROM content_reports cr WHERE cr.deck_id = d.id AND cr.status = 'OPEN') AS "openReports"
            FROM decks d JOIN users u ON u.id = d.owner_id
            WHERE (:q = '' OR lower(d.title) LIKE :q ESCAPE '!')
              AND (:visibility = '' OR d.visibility = :visibility)
              AND (CAST(:official AS boolean) IS NULL OR d.is_official = :official)
              AND (CAST(:featured AS boolean) IS NULL OR d.is_featured = :featured)
              AND (CAST(:ownerId AS bigint) IS NULL OR d.owner_id = :ownerId)
            ORDER BY lower(d.title) ASC, d.id ASC
            """,
            countQuery = """
            SELECT count(*) FROM decks d
            WHERE (:q = '' OR lower(d.title) LIKE :q ESCAPE '!')
              AND (:visibility = '' OR d.visibility = :visibility)
              AND (CAST(:official AS boolean) IS NULL OR d.is_official = :official)
              AND (CAST(:featured AS boolean) IS NULL OR d.is_featured = :featured)
              AND (CAST(:ownerId AS bigint) IS NULL OR d.owner_id = :ownerId)
            """, nativeQuery = true)
    org.springframework.data.domain.Page<AdminDeckRow> searchAdmin(@Param("q") String q, @Param("visibility") String visibility,
            @Param("official") Boolean official, @Param("featured") Boolean featured, @Param("ownerId") Long ownerId,
            org.springframework.data.domain.Pageable pageable);

    @Query(value = """
            SELECT d.id AS "id", d.title AS "title", d.level AS "level", d.category AS "category",
                   d.owner_id AS "ownerId", u.email AS "ownerEmail", d.visibility AS "visibility",
                   d.is_official AS "official", d.is_featured AS "featured",
                   (CASE WHEN d.deck_type = 'REFERENCE'
                         THEN (SELECT count(*) FROM deck_card_refs r WHERE r.deck_id = d.id)
                         ELSE (SELECT count(*) FROM flashcards f WHERE f.deck_id = d.id) END) AS "cardCount",
                   (SELECT CAST(avg(r.stars) AS double precision) FROM deck_ratings r WHERE r.deck_id = d.id) AS "avgStars",
                   (SELECT count(DISTINCT c.owner_id) FROM decks c WHERE c.source_deck_id = d.id) AS "downloads",
                   (SELECT count(*) FROM content_reports cr WHERE cr.deck_id = d.id AND cr.status = 'OPEN') AS "openReports"
            FROM decks d JOIN users u ON u.id = d.owner_id
            WHERE d.id = :id
            """, nativeQuery = true)
    Optional<AdminDeckRow> findAdminRow(@Param("id") String id);

    /** Một dòng Thư viện: số liệu tính từ dữ liệu thật. */
    interface LibraryRow {
        String getId();
        String getTitle();
        String getLevel();
        String getDescription();
        String getCategory();
        Boolean getOfficial();
        Boolean getFeatured();
        Long getOwnerId();
        String getAuthorName();
        Long getCardsCount();
        Long getDownloadsCount();
        Long getQuizCount();
        Double getRating();
        Long getRatingsCount();
        Integer getMyRating();
        /** Bản sao mới nhất của người xem (null = chưa lưu) — nút "Đã lưu · Mở" ở Thư viện. */
        String getSavedDeckId();
    }

    /**
     * Tìm (q đã lower-case, rỗng = bỏ qua), lọc, sắp xếp và phân trang ở DB. Tham số rỗng = không lọc.
     * tab: all | popular (điểm TB >= 4.5 và >= POPULAR_MIN_RATINGS lượt) | official | community | featured.
     * Lượt tải = số NGƯỜI đã lưu (count DISTINCT owner): bản trùng cũ trước khi chặn lưu trùng không đếm hai lần.
     * sort: newest | downloads | rating | cards; hoà thì theo lượt tải rồi tiêu đề (thứ tự ổn định giữa các trang).
     */
    @Query(value = """
            SELECT * FROM (
                SELECT d.id AS "id", d.title AS "title", d.level AS "level", d.description AS "description",
                       d.category AS "category", d.is_official AS "official", d.is_featured AS "featured",
                       d.owner_id AS "ownerId", coalesce(u.full_name, u.email) AS "authorName", d.created_at AS "createdAt",
                       (SELECT count(*) FROM flashcards f WHERE f.deck_id = d.id) AS "cardsCount",
                       (SELECT count(DISTINCT c.owner_id) FROM decks c WHERE c.source_deck_id = d.id) AS "downloadsCount",
                       (SELECT count(*) FROM quiz_results q WHERE q.deck_id = d.id) AS "quizCount",
                       (SELECT CAST(avg(r.stars) AS double precision) FROM deck_ratings r WHERE r.deck_id = d.id) AS "rating",
                       (SELECT count(*) FROM deck_ratings r WHERE r.deck_id = d.id) AS "ratingsCount",
                       (SELECT CAST(r.stars AS integer) FROM deck_ratings r WHERE r.deck_id = d.id AND r.user_id = :uid) AS "myRating",
                       (SELECT c.id FROM decks c WHERE c.source_deck_id = d.id AND c.owner_id = :uid
                        ORDER BY c.created_at DESC LIMIT 1) AS "savedDeckId"
                FROM decks d JOIN users u ON u.id = d.owner_id
                WHERE d.visibility = 'public'
                  AND (:q = '' OR strpos(lower(d.title), :q) > 0 OR strpos(lower(coalesce(d.description, '')), :q) > 0
                       OR strpos(lower(coalesce(u.full_name, '')), :q) > 0)
                  AND (:level = '' OR d.level = :level)
                  AND (:category = '' OR d.category = :category)
            ) x
            WHERE (:tab <> 'official' OR x."official")
              AND (:tab <> 'community' OR NOT x."official")
              AND (:tab <> 'featured' OR x."featured")
              AND (:tab <> 'popular' OR (x."rating" >= 4.5 AND x."ratingsCount" >= 3))
            ORDER BY CASE WHEN :sort = 'newest' THEN x."createdAt" END DESC NULLS LAST,
                     CASE WHEN :sort = 'rating' THEN x."rating" END DESC NULLS LAST,
                     CASE WHEN :sort = 'cards' THEN x."cardsCount" END DESC,
                     x."downloadsCount" DESC, x."title" ASC, x."id" ASC
            LIMIT :limit OFFSET :offset
            """, nativeQuery = true)
    List<LibraryRow> findLibraryPage(@Param("uid") Long uid, @Param("q") String q, @Param("level") String level,
                                     @Param("category") String category, @Param("tab") String tab,
                                     @Param("sort") String sort, @Param("limit") int limit, @Param("offset") int offset);

    @Query(value = """
            SELECT count(*) FROM (
                SELECT d.is_official AS official,
                       (SELECT avg(r.stars) FROM deck_ratings r WHERE r.deck_id = d.id) AS rating, d.is_featured AS featured,
                       (SELECT count(*) FROM deck_ratings r WHERE r.deck_id = d.id) AS ratings_count
                FROM decks d JOIN users u ON u.id = d.owner_id
                WHERE d.visibility = 'public'
                  AND (:q = '' OR strpos(lower(d.title), :q) > 0 OR strpos(lower(coalesce(d.description, '')), :q) > 0
                       OR strpos(lower(coalesce(u.full_name, '')), :q) > 0)
                  AND (:level = '' OR d.level = :level)
                  AND (:category = '' OR d.category = :category)
            ) x
            WHERE (:tab <> 'official' OR x.official)
              AND (:tab <> 'community' OR NOT x.official)
              AND (:tab <> 'featured' OR x.featured)
              AND (:tab <> 'popular' OR (x.rating >= 4.5 AND x.ratings_count >= 3))
            """, nativeQuery = true)
    long countLibrary(@Param("q") String q, @Param("level") String level, @Param("category") String category,
                      @Param("tab") String tab);
}
