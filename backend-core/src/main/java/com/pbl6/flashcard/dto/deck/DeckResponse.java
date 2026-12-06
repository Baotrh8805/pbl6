package com.pbl6.flashcard.dto.deck;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pbl6.flashcard.model.Deck;
import com.pbl6.flashcard.model.Flashcard;

import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Dữ liệu trả về cho client: không lộ entity (lazy proxy, quan hệ ngược) ra ngoài transaction.
 * access: quyền của người gọi -> owner | editor | viewer (client dựa vào đây để hiện nút sửa/xoá).
 * deckType: standard | reference (bộ tham chiếu trỏ tới thẻ và tiến độ SRS gốc).
 */
public record DeckResponse(String id, String title, String level, String description, Long ownerId,
                           UUID folderId, String access, String visibility, String category,
                           List<CardResponse> cards, java.time.Instant createdAt, java.time.Instant updatedAt,
                           String deckType) {

    /** Giữ chữ ký 12 tham số cho unit test cũ (mặc định deckType = "standard"). */
    public DeckResponse(String id, String title, String level, String description, Long ownerId,
                        UUID folderId, String access, String visibility, String category,
                        List<CardResponse> cards, java.time.Instant createdAt, java.time.Instant updatedAt) {
        this(id, title, level, description, ownerId, folderId, access, visibility, category,
                cards, createdAt, updatedAt, "standard");
    }

    /**
     * pos (V22) bỏ hẳn khỏi JSON khi null: thẻ tay không có từ loại, và các trường cũ vẫn giữ "null" như trước để client hiện tại
     * không đổi hành vi. distractors không trả ở đây (chỉ server dùng để sinh câu hỏi, client xem số liệu qua quiz-capabilities).
     * sourceDeckId / sourceDeckTitle chỉ có khi thẻ được nạp trong bộ thẻ tham chiếu (REFERENCE).
     */
    public record CardResponse(String id, String term, String reading, String meaning,
                               Integer position, String level, String kind,
                               List<Map<String, String>> readingSegments, String hanViet,
                               @JsonInclude(JsonInclude.Include.NON_NULL) String pos,
                               @JsonInclude(JsonInclude.Include.NON_NULL) java.time.Instant createdAt,
                               @JsonInclude(JsonInclude.Include.NON_NULL) String sourceDeckId,
                               @JsonInclude(JsonInclude.Include.NON_NULL) String sourceDeckTitle) {

        public CardResponse(String id, String term, String reading, String meaning,
                            Integer position, String level, String kind,
                            List<Map<String, String>> readingSegments, String hanViet,
                            String pos, java.time.Instant createdAt) {
            this(id, term, reading, meaning, position, level, kind, readingSegments, hanViet,
                    pos, createdAt, null, null);
        }

        public static CardResponse of(Flashcard c) {
            return new CardResponse(c.getId(), c.getTerm(), c.getReading(), c.getMeaning(),
                    c.getPosition(), c.getLevel(), c.getKind(), c.getReadingSegments(), c.getHanViet(), c.getPos(),
                    c.getCreatedAt(), null, null);
        }

        public static CardResponse ofRef(Flashcard c, Integer refPosition, String sourceDeckId, String sourceDeckTitle) {
            return new CardResponse(c.getId(), c.getTerm(), c.getReading(), c.getMeaning(),
                    refPosition, c.getLevel(), c.getKind(), c.getReadingSegments(), c.getHanViet(), c.getPos(),
                    c.getCreatedAt(), sourceDeckId, sourceDeckTitle);
        }
    }

    public static DeckResponse of(Deck d, String access) {
        return of(d, access, false, null);
    }

    public static DeckResponse of(Deck d, String access, boolean showFolder) {
        return of(d, access, showFolder, null);
    }

    /**
     * showFolder: chỉ bật khi liệt kê bộ thẻ của một thư mục được chia sẻ. Người xem đã thấy các id thư mục con
     * qua /api/folders nên cần folderId để đếm / xếp bộ thẻ vào đúng thư mục con.
     * resolvedCards: danh sách thẻ đã giải tham chiếu (nếu null sẽ đọc d.getCards()).
     */
    public static DeckResponse of(Deck d, String access, boolean showFolder, List<CardResponse> resolvedCards) {
        List<CardResponse> cardList = resolvedCards != null
                ? resolvedCards
                : d.getCards().stream()
                        // fetch-join có thể không áp @OrderBy -> tự sắp theo position
                        .sorted(Comparator.comparing(Flashcard::getPosition, Comparator.nullsLast(Comparator.naturalOrder())))
                        .map(CardResponse::of)
                        .toList();
        String type = d.getDeckType() != null ? d.getDeckType().toLowerCase(Locale.ROOT) : "standard";
        return new DeckResponse(d.getId(), d.getTitle(), d.getLevel(), d.getDescription(), d.getOwnerId(),
                // Thư mục là cách chủ bộ thẻ sắp xếp -> người khác không thấy (trừ khi đang xem thư mục được chia sẻ)
                "owner".equals(access) || showFolder ? d.getFolderId() : null,
                access, d.getVisibility(), d.getCategory(), cardList, d.getCreatedAt(), d.getUpdatedAt(), type);
    }
}
