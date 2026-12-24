package com.pbl6.flashcard.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.pbl6.flashcard.support.IntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Danh sách lớp & bài nộp đếm/tra theo lô (GROUP BY / IN): số liệu phải khớp từng lớp, từng học viên. */
class ClassroomListIT extends IntegrationTest {

    @Test
    void teaching_enrolled_and_submission_lists_report_per_classroom_counts() throws Exception {
        String teacherEmail = newEmail();
        String teacher = newUser(teacherEmail);
        var teacherUser = userRepository.findByEmail(teacherEmail).orElseThrow();
        teacherUser.setIsPremium(true); // chỉ Premium được tạo lớp
        userRepository.save(teacherUser);
        JsonNode open = createClassroom(teacher, "Lớp mở", "PUBLIC");
        JsonNode closed = createClassroom(teacher, "Lớp kín", "PRIVATE");
        long openId = open.get("id").asLong();
        long closedId = closed.get("id").asLong();

        String s1 = newUser();
        String s2 = newUser();
        String s3 = newUser();
        join(s1, open);
        join(s2, open);
        join(s3, closed);

        Map<Long, JsonNode> teaching = byId(read(call(get("/api/classrooms/my-teaching"), teacher, null).andExpect(status().isOk())));
        assertEquals(3, teaching.get(openId).get("memberCount").asLong(), "giáo viên + 2 học viên");
        assertEquals(0, teaching.get(openId).get("pendingCount").asLong());
        assertEquals(1, teaching.get(closedId).get("memberCount").asLong());
        assertEquals(1, teaching.get(closedId).get("pendingCount").asLong());

        JsonNode enrolled = read(call(get("/api/classrooms/my-enrolled"), s1, null).andExpect(status().isOk()));
        assertEquals(1, enrolled.size());
        assertEquals(openId, enrolled.get(0).get("id").asLong());
        assertEquals("IT", enrolled.get(0).get("ownerName").asText());
        assertEquals(3, enrolled.get(0).get("memberCount").asLong());
        assertTrue(read(call(get("/api/classrooms/my-enrolled"), s3, null)).isEmpty(), "đang chờ duyệt thì chưa vào danh sách");

        long lessonId = open.get("lessons").get(0).get("id").asLong();
        String lessonUrl = "/api/classrooms/" + openId + "/lessons/" + lessonId;
        call(post(lessonUrl + "/complete"), s1, null).andExpect(status().isNoContent());

        JsonNode subs = read(call(get(lessonUrl + "/submissions"), teacher, null).andExpect(status().isOk()));
        assertEquals(2, subs.size(), "không tính giáo viên");
        long s1Id = read(call(get("/api/auth/me"), s1, null)).get("id").asLong();
        for (JsonNode sub : subs) {
            assertEquals(sub.get("userId").asLong() == s1Id, sub.get("isCompleted").asBoolean());
        }
    }

    private JsonNode createClassroom(String token, String name, String privacy) throws Exception {
        return read(call(post("/api/classrooms"), token, Map.of(
                "name", name, "privacy", privacy,
                "lessons", List.of(Map.of("orderIndex", 1, "title", "Buổi 1"))))
                .andExpect(status().isCreated()));
    }

    private void join(String token, JsonNode classroom) throws Exception {
        call(post("/api/classrooms/join"), token, Map.of("code", classroom.get("code").asText())).andExpect(status().isOk());
    }

    private static Map<Long, JsonNode> byId(JsonNode list) {
        Map<Long, JsonNode> out = new HashMap<>();
        list.forEach(n -> out.put(n.get("id").asLong(), n));
        return out;
    }
}
