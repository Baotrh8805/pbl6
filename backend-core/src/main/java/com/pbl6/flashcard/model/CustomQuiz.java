package com.pbl6.flashcard.model;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Định nghĩa một bài kiểm tra riêng do người dùng tạo (gom từ 1 hoặc nhiều bộ thẻ, hoặc chốt bộ câu hỏi cố định).
 * Hỗ trợ tái sử dụng nhiều lần và chia sẻ qua link /q/:token hoặc email.
 */
@Entity
@Table(name = "custom_quizzes", indexes = {
        @Index(name = "idx_custom_quizzes_owner", columnList = "owner_id, updated_at")
})
public class CustomQuiz {

    public static final String MODE_DYNAMIC = "DYNAMIC";
    public static final String MODE_FIXED = "FIXED";

    @Id
    private UUID id;

    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(length = 1000)
    private String description;

    @Column(nullable = false, length = 10)
    private String level = "N5";

    @Column(name = "question_count", nullable = false)
    private int questionCount = 20;

    /** Giới hạn thời gian (giây) ở chế độ thi; null = tự động tính 30s × số câu thực tế. */
    @Column(name = "time_limit_seconds")
    private Integer timeLimitSeconds;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "question_types", nullable = false, columnDefinition = "jsonb")
    private List<String> questionTypes = new ArrayList<>(List.of("meaning"));

    @Column(name = "generation_mode", nullable = false, length = 16)
    private String generationMode = MODE_DYNAMIC;

    /** Danh sách câu hỏi đã chốt khi generationMode = FIXED. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "fixed_questions", columnDefinition = "jsonb")
    private List<Map<String, Object>> fixedQuestions;

    @Column(name = "shuffle_questions", nullable = false)
    private boolean shuffleQuestions = true;

    @Column(name = "shuffle_options", nullable = false)
    private boolean shuffleOptions = true;

    @Column(name = "share_token", unique = true, length = 64)
    private String shareToken;

    @Column(name = "share_password_hash", length = 255)
    private String sharePasswordHash;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public CustomQuiz() {}

    public CustomQuiz(Long ownerId, String title, String description, String level, int questionCount,
                      Integer timeLimitSeconds, List<String> questionTypes, String generationMode,
                      List<Map<String, Object>> fixedQuestions, boolean shuffleQuestions, boolean shuffleOptions) {
        Instant now = Instant.now();
        this.id = UUID.randomUUID();
        this.ownerId = ownerId;
        this.title = title;
        this.description = description;
        this.level = level != null && !level.isBlank() ? level : "N5";
        this.questionCount = questionCount;
        this.timeLimitSeconds = timeLimitSeconds;
        this.questionTypes = questionTypes != null && !questionTypes.isEmpty()
                ? new ArrayList<>(questionTypes) : new ArrayList<>(List.of("meaning"));
        this.generationMode = MODE_FIXED.equals(generationMode) ? MODE_FIXED : MODE_DYNAMIC;
        this.fixedQuestions = fixedQuestions;
        this.shuffleQuestions = shuffleQuestions;
        this.shuffleOptions = shuffleOptions;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public boolean isFixed() {
        return MODE_FIXED.equals(generationMode);
    }

    public void touch() {
        this.updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public Long getOwnerId() { return ownerId; }
    public void setOwnerId(Long ownerId) { this.ownerId = ownerId; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getLevel() { return level; }
    public void setLevel(String level) { this.level = level; }

    public int getQuestionCount() { return questionCount; }
    public void setQuestionCount(int questionCount) { this.questionCount = questionCount; }

    public Integer getTimeLimitSeconds() { return timeLimitSeconds; }
    public void setTimeLimitSeconds(Integer timeLimitSeconds) { this.timeLimitSeconds = timeLimitSeconds; }

    public List<String> getQuestionTypes() { return questionTypes; }
    public void setQuestionTypes(List<String> questionTypes) { this.questionTypes = questionTypes; }

    public String getGenerationMode() { return generationMode; }
    public void setGenerationMode(String generationMode) { this.generationMode = generationMode; }

    public List<Map<String, Object>> getFixedQuestions() { return fixedQuestions; }
    public void setFixedQuestions(List<Map<String, Object>> fixedQuestions) { this.fixedQuestions = fixedQuestions; }

    public boolean isShuffleQuestions() { return shuffleQuestions; }
    public void setShuffleQuestions(boolean shuffleQuestions) { this.shuffleQuestions = shuffleQuestions; }

    public boolean isShuffleOptions() { return shuffleOptions; }
    public void setShuffleOptions(boolean shuffleOptions) { this.shuffleOptions = shuffleOptions; }

    public String getShareToken() { return shareToken; }
    public void setShareToken(String shareToken) { this.shareToken = shareToken; }

    public String getSharePasswordHash() { return sharePasswordHash; }
    public void setSharePasswordHash(String sharePasswordHash) { this.sharePasswordHash = sharePasswordHash; }

    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
