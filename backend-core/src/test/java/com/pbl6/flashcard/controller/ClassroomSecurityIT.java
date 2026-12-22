package com.pbl6.flashcard.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.pbl6.flashcard.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phân quyền lớp học: id trong URL / body của lớp khác, bộ thẻ riêng tư của người khác, nộp quiz quá giờ
 * đều bị chặn. Id lớp / quiz / thông báo tăng dần nên thiếu kiểm tra là dò được dữ liệu lớp khác.
 */
class ClassroomSecurityIT extends IntegrationTest {

    @Autowired
    JdbcTemplate jdbc;

    @Test
    void outsiders_cannot_read_members_or_touch_other_classrooms() throws Exception {
        String teacherA = premiumUser();
        String teacherB = premiumUser();
        JsonNode classA = createClassroom(teacherA, "Lớp A");
        JsonNode classB = createClassroom(teacherB, "Lớp B");
        long a = classA.get("id").asLong();
        long b = classB.get("id").asLong();
        String student = newUser();
        join(student, classA);

        // Danh sách thành viên (kèm email) chỉ cho chủ lớp + thành viên đã duyệt
        call(get("/api/classrooms/" + a + "/members"), newUser(), null).andExpect(status().isForbidden());
        call(get("/api/classrooms/" + a + "/members"), student, null).andExpect(status().isOk());

        // Chủ lớp A không xoá được bình luận ở lớp B qua URL của lớp A
        long annB = read(call(post("/api/classrooms/" + b + "/announcements"), teacherB, Map.of("content", "Thông báo B"))
                .andExpect(status().is2xxSuccessful())).get("id").asLong();
        long commentB = read(call(post("/api/classrooms/" + b + "/announcements/" + annB + "/comments"), teacherB,
                Map.of("content", "Bình luận B")).andExpect(status().is2xxSuccessful())).get("id").asLong();
        call(delete("/api/classrooms/" + a + "/announcements/" + annB + "/comments/" + commentB), teacherA, null)
                .andExpect(status().isBadRequest());

        // Không xem được bài nộp quiz của lớp B
        long quizB = manualQuiz(teacherB, b).get("id").asLong();
        call(get("/api/classrooms/" + a + "/quizzes/" + quizB + "/submissions"), teacherA, null).andExpect(status().isBadRequest());

        // Không sửa được buổi học của lớp B bằng cách gửi id của nó khi cập nhật lớp A
        long lessonB = classB.get("lessons").get(0).get("id").asLong();
        call(put("/api/classrooms/" + a), teacherA, Map.of("name", "Lớp A",
                "lessons", List.of(Map.of("id", lessonB, "title", "Đã bị sửa")))).andExpect(status().isBadRequest());
        assertEquals("Buổi 1", read(call(get("/api/classrooms/" + b), teacherB, null)).get("lessons").get(0).get("title").asText());
    }

    @Test
    void lessons_and_quizzes_only_accept_decks_the_teacher_can_read() throws Exception {
        String teacher = premiumUser();
        long a = createClassroom(teacher, "Lớp thẻ").get("id").asLong();
        String victim = newUser();
        String privateDeck = deck(victim, "private");
        String ownDeck = deck(teacher, "private");

        call(post("/api/classrooms/" + a + "/lessons"), teacher, Map.of("title", "Lấy thẻ", "deckIds", List.of(privateDeck)))
                .andExpect(status().isNotFound());
        call(post("/api/classrooms/" + a + "/quizzes/preview-generation"), teacher, Map.of("deckIds", List.of(privateDeck)))
                .andExpect(status().isNotFound());
        call(get("/api/decks/" + privateDeck), teacher, null).andExpect(status().isNotFound());

        call(post("/api/classrooms/" + a + "/lessons"), teacher, Map.of("title", "Thẻ của tôi", "deckIds", List.of(ownDeck)))
                .andExpect(status().isCreated());
    }

    @Test
    void late_quiz_submissions_are_rejected_and_time_spent_is_measured_by_the_server() throws Exception {
        String teacher = premiumUser();
        JsonNode classroom = createClassroom(teacher, "Lớp quiz");
        long a = classroom.get("id").asLong();
        String student = newUser();
        join(student, classroom);
        long quizId = manualQuiz(teacher, a).get("id").asLong();
        String base = "/api/classrooms/" + a + "/quizzes/" + quizId;

        String onTime = read(call(post(base + "/start"), student, null).andExpect(status().isOk())).get("attemptId").asText();
        JsonNode result = read(call(post(base + "/submit"), student,
                Map.of("attemptId", onTime, "timeSpentSeconds", 999_999, "answers", Map.of()))
                .andExpect(status().isOk()));
        assertTrue(result.get("timeSpentSeconds").asInt() <= 5 * 60, "không tin số giây client gửi lên");

        String late = read(call(post(base + "/start"), student, null).andExpect(status().isOk())).get("attemptId").asText();
        jdbc.update("UPDATE classroom_quiz_attempts SET expires_at = now() - interval '1 minute' WHERE id = ?", UUID.fromString(late));
        call(post(base + "/submit"), student, Map.of("attemptId", late, "answers", Map.of())).andExpect(status().isConflict());
    }

    @Test
    void students_do_not_get_the_answer_key_and_double_start_does_not_fail() throws Exception {
        String teacher = premiumUser();
        JsonNode classroom = createClassroom(teacher, "Lớp đáp án");
        long a = classroom.get("id").asLong();
        String student = newUser();
        join(student, classroom);
        long quizId = manualQuiz(teacher, a).get("id").asLong();

        JsonNode asTeacher = read(call(get("/api/classrooms/" + a + "/quizzes"), teacher, null).andExpect(status().isOk()));
        assertEquals(0, asTeacher.get(0).get("questions").get(0).get("correctIndex").asInt(), "chủ lớp vẫn xem được đề để sửa");
        JsonNode asStudent = read(call(get("/api/classrooms/" + a + "/quizzes"), student, null).andExpect(status().isOk()));
        assertTrue(asStudent.get(0).get("questions").isNull(), "học viên không được thấy correctIndex trước khi làm");

        // Bấm hai lần / hai tab / StrictMode: hai lượt bắt đầu cùng lúc đều phải thành công
        String start = "/api/classrooms/" + a + "/quizzes/" + quizId + "/start";
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 3; round++) {
                java.util.concurrent.CountDownLatch go = new java.util.concurrent.CountDownLatch(1);
                java.util.concurrent.Callable<Integer> task = () -> {
                    go.await();
                    return call(post(start), student, null).andReturn().getResponse().getStatus();
                };
                var first = pool.submit(task);
                var second = pool.submit(task);
                go.countDown();
                assertEquals(List.of(200, 200), List.of(first.get(), second.get()));
            }
        } finally {
            pool.shutdownNow();
        }
    }

    private String premiumUser() throws Exception {
        String email = newEmail();
        String token = newUser(email);
        makePremium(email); // chỉ Premium được tạo lớp
        return token;
    }

    private JsonNode createClassroom(String token, String name) throws Exception {
        return read(call(post("/api/classrooms"), token, Map.of(
                "name", name, "privacy", "PUBLIC",
                "lessons", List.of(Map.of("orderIndex", 1, "title", "Buổi 1"))))
                .andExpect(status().isCreated()));
    }

    private void join(String token, JsonNode classroom) throws Exception {
        call(post("/api/classrooms/join"), token, Map.of("code", classroom.get("code").asText())).andExpect(status().isOk());
    }

    private JsonNode manualQuiz(String token, long classroomId) throws Exception {
        return read(call(post("/api/classrooms/" + classroomId + "/quizzes"), token, Map.of(
                "title", "Quiz tự soạn", "sourceType", "MANUAL", "durationMinutes", 5,
                "questions", List.of(Map.of("prompt", "猫", "options", List.of("mèo", "chó"), "correctIndex", 0))))
                .andExpect(status().isCreated()));
    }

    private String deck(String token, String visibility) throws Exception {
        return read(call(post("/api/decks"), token, Map.of("title", "Bộ " + visibility, "level", "N5", "visibility", visibility,
                "cards", List.of(Map.of("term", "猫", "meaning", "mèo"))))).get("id").asText();
    }
}
