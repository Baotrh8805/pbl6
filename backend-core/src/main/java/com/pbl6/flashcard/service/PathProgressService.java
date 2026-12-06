package com.pbl6.flashcard.service;

import com.pbl6.flashcard.repository.LearningPathRepository;
import com.pbl6.flashcard.repository.LearningPathCardRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;

/** Actual account activity for the cards currently in this path, including study outside path sessions. */
@Service
public class PathProgressService {
    private final LearningPathRepository paths;
    private final LearningPathCardRepository cards;
    private final JdbcTemplate jdbc;
    private final String zone;
    public PathProgressService(LearningPathRepository paths, LearningPathCardRepository cards, JdbcTemplate jdbc,
            @Value("${app.learning-path.zone:Asia/Ho_Chi_Minh}") String zone) {
        this.paths = paths; this.cards = cards; this.jdbc = jdbc; this.zone = zone;
    }
    public record Day(LocalDate date, int plannedNew, int learnedNew, long reviews, int reviewedCards, long again,
                      int cumulativePlanned, int cumulativeLearned, boolean reviewOnly, int reviewDue) {}
    public record History(LocalDate asOf, int total, int learned, int plannedByToday, int behind, int due,
                          int remainingStudyDays, int newPerDayNeeded, int catchupPerDay, List<Day> days) {}

    @Transactional(readOnly = true)
    public History history(Long uid, UUID id, LocalDate asOf) {
        var path = paths.findByIdAndUserId(id, uid).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy lộ trình."));
        var rows = cards.findRowsWithLearned(id, uid);
        TreeMap<LocalDate, Integer> planned = new TreeMap<>();
        Map<LocalDate, Integer> reviewSchedule = new HashMap<>();
        int learned = 0, behind = 0, plannedByToday = 0, due = 0;
        var endOfToday = asOf.plusDays(1).atStartOfDay(ZoneId.of(zone)).toInstant();
        for (var row : rows) {
            LocalDate date = LearningPathScheduler.dateForDay(path.getStartDate(), row.getScheduledDay(), path.getStudyDays());
            planned.merge(date, 1, Integer::sum);
            if (row.getLearned()) learned++;
            if (!date.isAfter(asOf)) plannedByToday++;
            if (date.isBefore(asOf) && !row.getLearned()) behind++;
            if (row.getDueAt() != null && row.getDueAt().isBefore(endOfToday)) due++;
            if (row.getLearned() && row.getDueAt() != null) {
                LocalDate next = row.getDueAt().atZone(ZoneId.of(zone)).toLocalDate();
                reviewSchedule.merge(next.isBefore(asOf) ? asOf : next, 1, Integer::sum);
            }
        }
        // Distinct cards are separate from attempts: pressing Again repeatedly does not inflate learnedNew.
        Map<LocalDate, long[]> activity = new HashMap<>();
        jdbc.query("""
                SELECT (l.reviewed_at AT TIME ZONE ?)::date AS d, count(*) AS n,
                       count(DISTINCT l.card_id) AS cards, count(*) FILTER (WHERE l.grade='again') AS again
                FROM review_logs l JOIN learning_path_cards c ON c.card_id=l.card_id AND c.path_id=?
                WHERE l.user_id=? AND l.source <> 'cram'
                  AND l.reviewed_at >= ? AND l.reviewed_at < ?
                GROUP BY d
                """, rs -> { activity.put(rs.getDate("d").toLocalDate(), new long[]{rs.getLong("n"), rs.getLong("cards"), rs.getLong("again")}); },
                zone, id, uid, path.getStartDate().atStartOfDay(ZoneId.of(zone)).toOffsetDateTime(), asOf.plusDays(1).atStartOfDay(ZoneId.of(zone)).toOffsetDateTime());
        Map<LocalDate, Integer> firsts = new TreeMap<>();
        jdbc.query("""
                SELECT (first_at AT TIME ZONE ?)::date AS d, count(*) AS n FROM (
                    SELECT min(l.reviewed_at) AS first_at
                    FROM review_logs l JOIN learning_path_cards c ON c.card_id=l.card_id AND c.path_id=?
                    WHERE l.user_id=? AND l.source <> 'cram' GROUP BY l.card_id
                ) f GROUP BY d
                """, rs -> { firsts.put(rs.getDate("d").toLocalDate(), rs.getInt("n")); }, zone, id, uid);
        Set<LocalDate> dates = new TreeSet<>(planned.keySet());
        // Keep days without new words in the calendar: they are reserved for review, not missing lessons.
        for (int i=1; i<=path.getTotalDays(); i++) dates.add(LearningPathScheduler.dateForDay(path.getStartDate(),i,path.getStudyDays()));
        dates.add(asOf);
        dates.addAll(activity.keySet());
        int cumulativePlanned = 0;
        int cumulativeLearned = firsts.entrySet().stream().filter(e -> e.getKey().isBefore(path.getStartDate())).mapToInt(Map.Entry::getValue).sum();
        List<Day> days = new ArrayList<>();
        for (LocalDate date : dates) {
            int p = planned.getOrDefault(date, 0);
            int n = !date.isAfter(asOf) ? firsts.getOrDefault(date, 0) : 0;
            cumulativePlanned += p; cumulativeLearned += n;
            long[] a = activity.getOrDefault(date, new long[3]);
            days.add(new Day(date, p, n, a[0], (int)a[1], a[2], cumulativePlanned, cumulativeLearned, p==0, reviewSchedule.getOrDefault(date,0)));
        }
        int remainingDays = 0;
        for (int i = 1; i <= path.getTotalDays(); i++) {
            if (!LearningPathScheduler.dateForDay(path.getStartDate(), i, path.getStudyDays()).isBefore(asOf)) remainingDays++;
        }
        int divisor = Math.max(1, remainingDays);
        return new History(asOf, rows.size(), learned, plannedByToday, behind, due, remainingDays,
                (int)Math.ceil((rows.size()-learned)/(double)divisor), (int)Math.ceil(behind/(double)divisor), days);
    }
}
