package com.pbl6.flashcard.service;

import com.pbl6.flashcard.config.CodedStatusException;
import com.pbl6.flashcard.dto.deck.CustomQuizDtos.*;
import com.pbl6.flashcard.dto.deck.QuizCapabilitiesResponse;
import com.pbl6.flashcard.dto.deck.QuizResultResponse;
import com.pbl6.flashcard.dto.deck.ShareMemberResponse;
import com.pbl6.flashcard.model.CustomQuiz;
import com.pbl6.flashcard.model.CustomQuizDeck;
import com.pbl6.flashcard.model.CustomQuizShare;
import com.pbl6.flashcard.model.Deck;
import com.pbl6.flashcard.model.Flashcard;
import com.pbl6.flashcard.model.QuizResult;
import com.pbl6.flashcard.model.User;
import com.pbl6.flashcard.repository.CustomQuizDeckRepository;
import com.pbl6.flashcard.repository.CustomQuizRepository;
import com.pbl6.flashcard.repository.CustomQuizShareRepository;
import com.pbl6.flashcard.repository.DeckRepository;
import com.pbl6.flashcard.repository.QuizResultRepository;
import com.pbl6.flashcard.repository.UserRepository;
import com.pbl6.flashcard.security.AttemptLimiter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.text.Normalizer;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Nghiệp vụ Bài kiểm tra riêng (CustomQuiz):
 * <ul>
 *   <li>Gom 1 hoặc nhiều bộ thẻ nguồn, khử trùng thuật ngữ và phân bổ câu hỏi xoay vòng đều (Round-robin) giữa các bộ.</li>
 *   <li>Hỗ trợ 2 chế độ: DYNAMIC (mỗi lần bốc đề mới từ nguồn thẻ) và FIXED (chốt cố định bộ câu hỏi, cho phép xem trước & sửa).</li>
 *   <li>Chia sẻ qua liên kết /q/:token (có mật khẩu tuỳ chọn) và mời qua email.</li>
 *   <li>Thống kê lịch sử thi theo từng đề cho cá nhân và bảng điểm người tham gia cho chủ đề.</li>
 * </ul>
 */
@Service
public class CustomQuizService {

    private static final Logger log = LoggerFactory.getLogger(CustomQuizService.class);
    private static final Pattern TOKEN_PATTERN = Pattern.compile("^[A-Za-z0-9_-]{43}$");
    private static final String QUIZ_NOT_FOUND = "Không tìm thấy bài kiểm tra.";

    public record BalancedCardPool(List<Flashcard> candidateOrder, List<Flashcard> distractorPool) {}

    private final CustomQuizRepository quizRepo;
    private final CustomQuizDeckRepository quizDeckRepo;
    private final CustomQuizShareRepository shareRepo;
    private final DeckRepository deckRepo;
    private final DeckService deckService;
    private final UserRepository userRepo;
    private final QuizResultRepository resultRepo;
    private final PasswordEncoder passwordEncoder;
    private final QuizAiClient quizAi;
    private final TransactionTemplate readTx;
    private final AttemptLimiter wrongPassword = new AttemptLimiter(
            DeckShareLinkService.WRONG_MAX, DeckShareLinkService.WRONG_WINDOW);
    private final Random random = new Random();

    public CustomQuizService(CustomQuizRepository quizRepo,
                             CustomQuizDeckRepository quizDeckRepo,
                             CustomQuizShareRepository shareRepo,
                             DeckRepository deckRepo,
                             DeckService deckService,
                             UserRepository userRepo,
                             QuizResultRepository resultRepo,
                             PasswordEncoder passwordEncoder,
                             QuizAiClient quizAi,
                             PlatformTransactionManager txManager) {
        this.quizRepo = quizRepo;
        this.quizDeckRepo = quizDeckRepo;
        this.shareRepo = shareRepo;
        this.deckRepo = deckRepo;
        this.deckService = deckService;
        this.userRepo = userRepo;
        this.resultRepo = resultRepo;
        this.passwordEncoder = passwordEncoder;
        this.quizAi = quizAi;
        this.readTx = new TransactionTemplate(txManager);
        this.readTx.setReadOnly(true);
    }

    // ---------- quyền truy cập ----------

    public CustomQuiz readableQuiz(Long uid, UUID quizId) {
        CustomQuiz quiz = quizRepo.findById(quizId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, QUIZ_NOT_FOUND));
        if (!canAccess(uid, quiz)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, QUIZ_NOT_FOUND);
        }
        return quiz;
    }

    public boolean canAccess(Long uid, CustomQuiz quiz) {
        if (uid == null || quiz == null) return false;
        if (uid.equals(quiz.getOwnerId())) return true;
        return shareRepo.existsByQuizIdAndUserId(quiz.getId(), uid);
    }

    private CustomQuiz ownedQuiz(Long uid, UUID quizId) {
        CustomQuiz quiz = quizRepo.findById(quizId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, QUIZ_NOT_FOUND));
        if (!uid.equals(quiz.getOwnerId())) {
            if (!canAccess(uid, quiz)) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, QUIZ_NOT_FOUND);
            }
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chỉ chủ bài kiểm tra mới có quyền thực hiện thao tác này.");
        }
        return quiz;
    }

    // ---------- danh sách & chi tiết ----------

    @Transactional(readOnly = true)
    public List<CustomQuizResponse> list(Long uid) {
        List<CustomQuiz> owned = quizRepo.findByOwnerIdOrderByUpdatedAtDesc(uid);
        List<CustomQuiz> shared = quizRepo.findSharedWith(uid);
        Map<UUID, CustomQuiz> merged = new LinkedHashMap<>();
        for (CustomQuiz q : owned) merged.put(q.getId(), q);
        for (CustomQuiz q : shared) merged.putIfAbsent(q.getId(), q);
        if (merged.isEmpty()) return List.of();
        return toResponses(uid, new ArrayList<>(merged.values()), false);
    }

    @Transactional(readOnly = true)
    public CustomQuizResponse get(Long uid, UUID quizId) {
        CustomQuiz quiz = readableQuiz(uid, quizId);
        return toResponses(uid, List.of(quiz), true).get(0);
    }

    private List<CustomQuizResponse> toResponses(Long uid, List<CustomQuiz> quizzes, boolean includeFixedForOwner) {
        List<UUID> quizIds = quizzes.stream().map(CustomQuiz::getId).toList();

        // 1. Nạp các bộ thẻ nguồn của tất cả bài kiểm tra
        List<CustomQuizDeck> links = quizDeckRepo.findByQuizIdInOrderByPositionAsc(quizIds);
        Set<String> deckIds = links.stream().map(CustomQuizDeck::getDeckId).collect(Collectors.toCollection(LinkedHashSet::new));
        Map<String, Deck> deckById = deckIds.isEmpty() ? Map.of()
                : deckRepo.findAllById(deckIds).stream().collect(Collectors.toMap(Deck::getId, d -> d));

        // Tính số thẻ từng bộ nguồn (hỗ trợ cả bộ thẻ tham chiếu)
        Map<UUID, Long> ownerByQuizId = quizzes.stream().collect(Collectors.toMap(CustomQuiz::getId, CustomQuiz::getOwnerId));
        Map<String, Integer> cardCountCache = new HashMap<>();
        Map<UUID, List<SourceDeckInfo>> sourceDecksByQuiz = new HashMap<>();
        for (CustomQuizDeck link : links) {
            Deck d = deckById.get(link.getDeckId());
            if (d == null) continue;
            Long quizOwnerId = ownerByQuizId.get(link.getQuizId());
            int count = cardCountCache.computeIfAbsent(quizOwnerId + ":" + d.getId(), k -> {
                if (!deckService.canView(quizOwnerId, d)) return 0;
                return deckService.resolveCards(quizOwnerId, d).size();
            });
            sourceDecksByQuiz.computeIfAbsent(link.getQuizId(), k -> new ArrayList<>())
                    .add(new SourceDeckInfo(d.getId(), d.getTitle(), d.getLevel(), count));
        }

        // 2. Tên chủ sở hữu
        Set<Long> ownerIds = quizzes.stream().map(CustomQuiz::getOwnerId).collect(Collectors.toSet());
        Map<Long, String> ownerNames = userRepo.findAllById(ownerIds).stream()
                .collect(Collectors.toMap(User::getId, CustomQuizService::displayName));

        // 3. Số lượng người đang được chia sẻ
        Map<UUID, Integer> shareCounts = shareRepo.countByQuizIds(quizIds).stream()
                .collect(Collectors.toMap(CustomQuizShareRepository.QuizShareCount::getQuizId, c -> (int) c.getCount()));

        // 4. Lịch sử thi của chính người gọi trên các đề này
        List<QuizResult> myResults = resultRepo.findByUserIdAndCustomQuizIdInOrderByCreatedAtDesc(uid, quizIds);
        Map<UUID, List<QuizResult>> resultsByQuiz = new HashMap<>();
        for (QuizResult r : myResults) {
            if (r.getCustomQuizId() != null) {
                resultsByQuiz.computeIfAbsent(r.getCustomQuizId(), k -> new ArrayList<>()).add(r);
            }
        }

        List<CustomQuizResponse> out = new ArrayList<>(quizzes.size());
        for (CustomQuiz q : quizzes) {
            boolean isOwner = uid.equals(q.getOwnerId());
            List<SourceDeckInfo> srcDecks = sourceDecksByQuiz.getOrDefault(q.getId(), List.of());
            int totalSourceCards = srcDecks.stream().mapToInt(SourceDeckInfo::cardCount).sum();
            if (q.isFixed() && totalSourceCards == 0 && q.getFixedQuestions() != null) {
                totalSourceCards = q.getFixedQuestions().size();
            }

            List<QuizResult> qResults = resultsByQuiz.getOrDefault(q.getId(), List.of());
            int attemptCount = qResults.size();
            Integer bestScore = null;
            Integer bestTotal = null;
            Integer bestPct = null;
            Integer lastScore = null;
            Integer lastTotal = null;
            java.time.Instant lastAt = null;
            if (!qResults.isEmpty()) {
                QuizResult latest = qResults.get(0);
                lastScore = latest.getScore();
                lastTotal = latest.getTotal();
                lastAt = latest.getCreatedAt();
                for (QuizResult r : qResults) {
                    int pct = r.getTotal() > 0 ? (int) Math.round((r.getScore() * 100.0) / r.getTotal()) : 0;
                    if (bestPct == null || pct > bestPct || (pct == bestPct && r.getScore() > (bestScore != null ? bestScore : 0))) {
                        bestPct = pct;
                        bestScore = r.getScore();
                        bestTotal = r.getTotal();
                    }
                }
            }

            // Bảo mật: chỉ trả nội dung fixedQuestions (có đáp án đúng) cho chủ sở hữu khi xem chi tiết / chỉnh sửa
            List<FixedQuestionDto> fixedDtos = (isOwner && includeFixedForOwner) ? parseFixedQuestions(q.getFixedQuestions()) : null;
            int effectiveQuestionCount = q.isFixed() && q.getFixedQuestions() != null && !q.getFixedQuestions().isEmpty()
                    ? q.getFixedQuestions().size()
                    : q.getQuestionCount();

            out.add(new CustomQuizResponse(
                    q.getId(),
                    q.getTitle(),
                    q.getDescription(),
                    q.getLevel(),
                    effectiveQuestionCount,
                    q.getTimeLimitSeconds(),
                    QuizService.normalizeTypes(q.getQuestionTypes()),
                    q.getGenerationMode(),
                    fixedDtos,
                    q.isShuffleQuestions(),
                    q.isShuffleOptions(),
                    isOwner,
                    q.getOwnerId(),
                    ownerNames.getOrDefault(q.getOwnerId(), "Người học"),
                    srcDecks,
                    totalSourceCards,
                    shareCounts.getOrDefault(q.getId(), 0),
                    q.getShareToken() != null && !q.getShareToken().isBlank(),
                    attemptCount,
                    bestScore,
                    bestTotal,
                    bestPct,
                    lastScore,
                    lastTotal,
                    lastAt,
                    q.getCreatedAt(),
                    q.getUpdatedAt()
            ));
        }
        return out;
    }

    // ---------- tạo, cập nhật, xoá / bỏ lưu ----------

    @Transactional
    public CustomQuizResponse create(Long uid, UpsertRequest req) {
        ValidatedUpsert v = validateUpsert(uid, req);
        CustomQuiz quiz = new CustomQuiz(
                uid,
                v.title(),
                v.description(),
                v.level(),
                v.questionCount(),
                v.timeLimitSeconds(),
                v.questionTypes(),
                v.generationMode(),
                v.fixedMaps(),
                v.shuffleQuestions(),
                v.shuffleOptions()
        );
        quizRepo.saveAndFlush(quiz);
        saveDeckLinks(quiz.getId(), v.deckIds());
        return toResponses(uid, List.of(quiz), true).get(0);
    }

    @Transactional
    public CustomQuizResponse update(Long uid, UUID quizId, UpsertRequest req) {
        CustomQuiz quiz = ownedQuiz(uid, quizId);
        ValidatedUpsert v = validateUpsert(uid, req);
        quiz.setTitle(v.title());
        quiz.setDescription(v.description());
        quiz.setLevel(v.level());
        quiz.setQuestionCount(v.questionCount());
        quiz.setTimeLimitSeconds(v.timeLimitSeconds());
        quiz.setQuestionTypes(new ArrayList<>(v.questionTypes()));
        quiz.setGenerationMode(v.generationMode());
        quiz.setFixedQuestions(v.fixedMaps());
        quiz.setShuffleQuestions(v.shuffleQuestions());
        quiz.setShuffleOptions(v.shuffleOptions());
        quiz.touch();
        quizRepo.saveAndFlush(quiz);

        quizDeckRepo.deleteByQuizId(quizId);
        quizDeckRepo.flush();
        saveDeckLinks(quizId, v.deckIds());
        return toResponses(uid, List.of(quiz), true).get(0);
    }

    @Transactional
    public void deleteOrLeave(Long uid, UUID quizId) {
        CustomQuiz quiz = quizRepo.findById(quizId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, QUIZ_NOT_FOUND));
        if (uid.equals(quiz.getOwnerId())) {
            quizRepo.delete(quiz);
            return;
        }
        if (shareRepo.existsByQuizIdAndUserId(quizId, uid)) {
            shareRepo.deleteByQuizIdAndUserId(quizId, uid);
            return;
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, QUIZ_NOT_FOUND);
    }

    private record ValidatedUpsert(
            String title,
            String description,
            String level,
            List<String> deckIds,
            int questionCount,
            Integer timeLimitSeconds,
            List<String> questionTypes,
            String generationMode,
            List<Map<String, Object>> fixedMaps,
            boolean shuffleQuestions,
            boolean shuffleOptions
    ) {}

    private ValidatedUpsert validateUpsert(Long uid, UpsertRequest req) {
        String title = req.title() == null ? "" : req.title().strip();
        if (title.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tên bài kiểm tra không được để trống.");
        }
        String desc = req.description() == null || req.description().isBlank() ? null : req.description().strip();
        String level = req.level() == null || req.level().isBlank() ? "N5" : req.level().strip();
        String genMode = CustomQuiz.MODE_FIXED.equals(req.generationMode()) ? CustomQuiz.MODE_FIXED : CustomQuiz.MODE_DYNAMIC;
        List<String> types = QuizService.normalizeTypes(req.questionTypes());
        boolean shuffleQ = req.shuffleQuestions() == null || req.shuffleQuestions();
        boolean shuffleO = req.shuffleOptions() == null || req.shuffleOptions();

        List<String> deckIds = new ArrayList<>();
        if (req.sourceDeckIds() != null) {
            Set<String> seen = new LinkedHashSet<>();
            for (String rawId : req.sourceDeckIds()) {
                if (rawId != null && !rawId.isBlank() && seen.add(rawId.strip())) {
                    deckIds.add(rawId.strip());
                }
            }
        }

        // Kiểm tra quyền đọc trên mọi bộ thẻ nguồn được gắn
        List<Deck> decks = new ArrayList<>(deckIds.size());
        for (String deckId : deckIds) {
            decks.add(deckService.readable(uid, deckId));
        }

        if (CustomQuiz.MODE_DYNAMIC.equals(genMode)) {
            if (deckIds.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chế độ Đề động cần chọn ít nhất 1 bộ thẻ nguồn.");
            }
            BalancedCardPool pool = buildBalancedPool(uid, decks);
            if (pool.distractorPool().isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Các bộ thẻ đã chọn chưa có thẻ từ vựng nào.");
            }
            QuizCapabilitiesResponse caps = QuizCapabilities.count(pool.candidateOrder());
            boolean anySupported = types.stream().anyMatch(t -> switch (t) {
                case QuizService.MEANING -> QuizCapabilities.meaningQuestions(
                        pool.distractorPool().stream().map(Flashcard::getMeaning).toList()) > 0;
                case QuizService.KANJI_LOOKALIKE -> caps.kanjiLookalike() > 0;
                case QuizService.HOMOPHONE -> caps.homophone() > 0;
                case QuizService.READING -> caps.reading() > 0;
                case QuizService.CONJUGATION -> caps.conjugation() > 0;
                default -> false;
            });
            if (!anySupported) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Các bộ thẻ đã chọn chưa đủ dữ liệu để tạo dạng câu hỏi bạn chọn (cần ít nhất 2 thẻ khác nghĩa hoặc dữ liệu tương ứng).");
            }
            return new ValidatedUpsert(title, desc, level, deckIds, req.questionCount(), req.timeLimitSeconds(),
                    types, genMode, null, shuffleQ, shuffleO);
        }

        // Chế độ FIXED: kiểm tra danh sách câu hỏi cố định
        if (req.fixedQuestions() == null || req.fixedQuestions().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chế độ Đề cố định cần có ít nhất 1 câu hỏi.");
        }
        List<Map<String, Object>> fixedMaps = new ArrayList<>(req.fixedQuestions().size());
        int idx = 0;
        for (FixedQuestionDto fq : req.fixedQuestions()) {
            idx++;
            String prompt = fq.prompt() == null ? "" : fq.prompt().strip();
            if (prompt.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Câu hỏi số " + idx + " chưa có nội dung.");
            }
            List<String> opts = fq.options() == null ? List.of()
                    : fq.options().stream().map(o -> o == null ? "" : o.strip()).filter(o -> !o.isEmpty()).toList();
            if (opts.size() < 2) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Câu hỏi số " + idx + " cần ít nhất 2 phương án trả lời.");
            }
            if (new LinkedHashSet<>(opts).size() != opts.size()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Câu hỏi số " + idx + " có các phương án bị trùng nhau.");
            }
            if (fq.correctIndex() < 0 || fq.correctIndex() >= opts.size()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Đáp án đúng của câu hỏi số " + idx + " không hợp lệ.");
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", fq.id() != null && !fq.id().isBlank() ? sanitizeId(fq.id()) : "fq_" + idx + "_" + UUID.randomUUID().toString().substring(0, 8));
            if (fq.cardId() != null && !fq.cardId().isBlank()) m.put("cardId", sanitizeId(fq.cardId()));
            m.put("prompt", prompt);
            if (fq.reading() != null && !fq.reading().isBlank()) m.put("reading", fq.reading().strip());
            m.put("options", opts);
            m.put("correctIndex", fq.correctIndex());
            if (fq.explanation() != null && !fq.explanation().isBlank()) m.put("explanation", fq.explanation().strip());
            m.put("type", fq.type() != null && QuizService.TYPES.contains(fq.type()) ? fq.type() : QuizService.MEANING);
            fixedMaps.add(m);
        }

        return new ValidatedUpsert(title, desc, level, deckIds, fixedMaps.size(), req.timeLimitSeconds(),
                types, genMode, fixedMaps, shuffleQ, shuffleO);
    }

    private void saveDeckLinks(UUID quizId, List<String> deckIds) {
        if (deckIds == null || deckIds.isEmpty()) return;
        List<CustomQuizDeck> rows = new ArrayList<>(deckIds.size());
        int pos = 1;
        for (String deckId : deckIds) {
            rows.add(new CustomQuizDeck(quizId, deckId, pos++));
        }
        quizDeckRepo.saveAll(rows);
    }

    // ---------- năng lực câu hỏi & sinh câu xem trước ----------

    @Transactional(readOnly = true)
    public MultiDeckCapabilitiesResponse capabilities(Long uid, List<String> sourceDeckIds) {
        if (sourceDeckIds == null || sourceDeckIds.isEmpty()) {
            return new MultiDeckCapabilitiesResponse(0, 0, new QuizCapabilitiesResponse(0, 0, 0, 0, 0));
        }
        Set<String> uniqueIds = new LinkedHashSet<>();
        for (String id : sourceDeckIds) {
            if (id != null && !id.isBlank()) uniqueIds.add(id.strip());
        }
        List<Deck> decks = new ArrayList<>();
        for (String id : uniqueIds) {
            decks.add(deckService.readable(uid, id));
        }
        int totalRaw = 0;
        for (Deck d : decks) {
            totalRaw += deckService.resolveCards(uid, d).size();
        }
        BalancedCardPool pool = buildBalancedPool(uid, decks);
        QuizCapabilitiesResponse baseCaps = QuizCapabilities.count(pool.candidateOrder());
        int meaningCount = QuizCapabilities.meaningQuestions(
                pool.distractorPool().stream().map(Flashcard::getMeaning).toList()) > 0
                ? (int) pool.candidateOrder().stream().filter(c -> !QuizService.headline(c.getMeaning()).isEmpty()).count()
                : 0;
        QuizCapabilitiesResponse mergedCaps = new QuizCapabilitiesResponse(
                meaningCount,
                baseCaps.kanjiLookalike(),
                baseCaps.homophone(),
                baseCaps.reading(),
                baseCaps.conjugation()
        );
        return new MultiDeckCapabilitiesResponse(totalRaw, pool.candidateOrder().size(), mergedCaps);
    }

    /**
     * Sinh bộ câu hỏi nháp từ nhiều bộ thẻ (phân bổ đều Round-robin) để người tạo xem trước và tùy chỉnh ở chế độ Đề cố định.
     * Gọi ai-service ngoài transaction nếu có chọn dạng chia động từ.
     */
    public List<FixedQuestionDto> previewQuestions(Long uid, PreviewQuestionsRequest req) {
        List<String> types = QuizService.normalizeTypes(req.questionTypes());
        BalancedCardPool pool = readTx.execute(status -> {
            Set<String> seen = new LinkedHashSet<>();
            List<Deck> decks = new ArrayList<>();
            for (String id : req.sourceDeckIds()) {
                if (id != null && !id.isBlank() && seen.add(id.strip())) {
                    decks.add(deckService.readable(uid, id.strip()));
                }
            }
            return buildBalancedPool(uid, decks);
        });
        if (pool == null || pool.candidateOrder().isEmpty()) return List.of();

        Map<String, List<QuizAiClient.ConjugationItem>> conjugations = types.contains(QuizService.CONJUGATION)
                ? fetchConjugations(pool.candidateOrder()) : Map.of();

        List<QuizService.Built> built = QuizService.buildBalanced(
                pool.candidateOrder(), pool.distractorPool(), req.questionCount(), random, types,
                new QuizService.Sources(conjugations, Map.of()));

        // Kho cách đọc dự phòng để nếu có câu gõ reading thì chuyển thành câu trắc nghiệm 4 lựa chọn cho trình sửa đề cố định
        List<String> allReadings = pool.distractorPool().stream()
                .map(c -> c.getReading() != null && !c.getReading().isBlank() ? c.getReading().strip() : null)
                .filter(Objects::nonNull)
                .distinct()
                .toList();

        List<FixedQuestionDto> out = new ArrayList<>(built.size());
        int index = 0;
        for (QuizService.Built b : built) {
            QuizService.Item item = b.item();
            index++;
            List<String> options;
            String prompt;
            String reading;
            String type = item.typeOrMeaning();
            if (item.typingInput()) {
                // Chuyển câu gõ cách đọc sang câu trắc nghiệm cách đọc cho trình soạn Đề cố định
                List<String> others = new ArrayList<>(allReadings);
                others.remove(item.correct());
                Collections.shuffle(others, random);
                options = new ArrayList<>();
                options.add(item.correct());
                options.addAll(others.subList(0, Math.min(3, others.size())));
                if (options.size() < 2) continue;
                Collections.shuffle(options, random);
                prompt = item.prompt() != null ? item.prompt() : "Cách đọc của 「" + item.term() + "」 là gì?";
                reading = null;
                type = QuizService.CONJUGATION; // dùng kiểu hiển thị prompt làm tiêu đề, ẩn furigana
            } else {
                options = new ArrayList<>(item.options());
                if (options.size() < 2) continue;
                if (item.prompt() != null && !item.prompt().isBlank()) {
                    prompt = item.prompt();
                    reading = QuizService.readingIsAnswer(type) ? null : item.reading();
                } else {
                    prompt = item.term();
                    reading = item.reading();
                }
            }
            int correctIdx = Math.max(0, options.indexOf(item.correct()));
            out.add(new FixedQuestionDto(
                    "fq_" + index + "_" + UUID.randomUUID().toString().substring(0, 6),
                    item.cardId(),
                    prompt,
                    reading,
                    options,
                    correctIdx,
                    item.explanation(),
                    type
            ));
        }
        return out;
    }

    /** Xem vài câu mẫu của một bài kiểm tra (không mở lượt làm, không lộ đáp án đúng). */
    @Transactional(readOnly = true)
    public List<QuizService.Question> samplePreview(Long uid, UUID quizId, int size) {
        CustomQuiz quiz = readableQuiz(uid, quizId);
        if (quiz.isFixed()) {
            List<QuizService.Item> items = buildFixedItems(quiz);
            return items.subList(0, Math.min(size, items.size())).stream()
                    .map(QuizService.Item::toQuestion)
                    .toList();
        }
        BalancedCardPool pool = loadPoolForQuiz(quiz);
        List<String> previewTypes = quiz.getQuestionTypes().stream()
                .filter(t -> !QuizService.CONJUGATION.equals(t))
                .toList();
        List<QuizService.Built> built = QuizService.buildBalanced(
                pool.candidateOrder(), pool.distractorPool(), size, random, previewTypes, QuizService.Sources.NONE);
        return built.stream().map(b -> b.item().toQuestion()).toList();
    }

    // ---------- gom thẻ Round-robin & dựng đề FIXED cho QuizAttemptService ----------

    /**
     * Nạp thẻ nguồn của CustomQuiz dưới quyền của chủ đề thi, phân bổ xoay vòng đều (Round-robin) giữa các bộ thẻ nguồn.
     * Nhờ đó người được chia sẻ đề thi vẫn làm bài được ngay cả khi bộ thẻ gốc của chủ đề đang để riêng tư.
     */
    @Transactional(readOnly = true)
    public BalancedCardPool loadPoolForQuiz(CustomQuiz quiz) {
        List<CustomQuizDeck> links = quizDeckRepo.findByQuizIdOrderByPositionAsc(quiz.getId());
        if (links.isEmpty()) return new BalancedCardPool(List.of(), List.of());
        List<String> deckIds = links.stream().map(CustomQuizDeck::getDeckId).toList();
        Map<String, Deck> deckById = deckRepo.findAllById(deckIds).stream()
                .collect(Collectors.toMap(Deck::getId, d -> d));
        List<Deck> orderedDecks = new ArrayList<>();
        for (String id : deckIds) {
            Deck d = deckById.get(id);
            if (d != null && deckService.canView(quiz.getOwnerId(), d)) {
                orderedDecks.add(d);
            }
        }
        return buildBalancedPool(quiz.getOwnerId(), orderedDecks);
    }

    private BalancedCardPool buildBalancedPool(Long ownerUid, List<Deck> decks) {
        if (decks.isEmpty()) return new BalancedCardPool(List.of(), List.of());
        List<List<Flashcard>> perDeck = new ArrayList<>(decks.size());
        List<Flashcard> allPool = new ArrayList<>();
        Set<String> seenCardIds = new LinkedHashSet<>();

        for (Deck d : decks) {
            List<Flashcard> resolved = new ArrayList<>(deckService.resolveCards(ownerUid, d));
            for (Flashcard c : resolved) {
                if (seenCardIds.add(c.getId())) allPool.add(c);
            }
            Collections.shuffle(resolved, random);
            if (!resolved.isEmpty()) perDeck.add(resolved);
        }

        // Rút thẻ xoay vòng đều (Round-robin) giữa từng bộ thẻ và khử trùng thuật ngữ
        List<Flashcard> balanced = new ArrayList<>();
        Set<String> seenTerms = new LinkedHashSet<>();
        int maxLen = perDeck.stream().mapToInt(List::size).max().orElse(0);
        for (int round = 0; round < maxLen; round++) {
            for (List<Flashcard> list : perDeck) {
                if (round >= list.size()) continue;
                Flashcard c = list.get(round);
                String norm = normalizeTerm(c.getTerm());
                String dedupeKey = norm.isEmpty() ? "id:" + c.getId() : norm;
                if (seenTerms.add(dedupeKey)) {
                    balanced.add(c);
                }
            }
        }
        return new BalancedCardPool(balanced, allPool);
    }

    /** Dựng danh sách Item cho một lượt thi từ cấu hình Đề cố định (FIXED). */
    public List<QuizService.Item> buildFixedItems(CustomQuiz quiz) {
        List<FixedQuestionDto> fixed = parseFixedQuestions(quiz.getFixedQuestions());
        if (fixed.isEmpty()) return List.of();
        List<FixedQuestionDto> ordered = new ArrayList<>(fixed);
        if (quiz.isShuffleQuestions()) {
            Collections.shuffle(ordered, random);
        }

        Set<String> usedCardIds = new LinkedHashSet<>();
        List<QuizService.Item> items = new ArrayList<>(ordered.size());
        int index = 0;
        for (FixedQuestionDto fq : ordered) {
            index++;
            if (fq.options() == null || fq.options().size() < 2) continue;
            int cIdx = fq.correctIndex();
            if (cIdx < 0 || cIdx >= fq.options().size()) cIdx = 0;
            String correct = fq.options().get(cIdx);

            List<String> options = new ArrayList<>(fq.options());
            if (quiz.isShuffleOptions()) {
                Collections.shuffle(options, random);
            }

            // QuizAttempt định danh câu hỏi trong 1 lượt theo cardId -> đảm bảo duy nhất trong 1 đề
            String candidateId = fq.cardId() != null && !fq.cardId().isBlank() ? sanitizeId(fq.cardId())
                    : (fq.id() != null && !fq.id().isBlank() ? "fixed_" + sanitizeId(fq.id()) : "fixed_" + index);
            if (!usedCardIds.add(candidateId)) {
                candidateId = candidateId + "_" + index;
                usedCardIds.add(candidateId);
            }

            String type = fq.type() != null && QuizService.TYPES.contains(fq.type()) ? fq.type() : QuizService.MEANING;
            String term;
            String shownPrompt;
            if (QuizService.MEANING.equals(type)) {
                term = fq.prompt();
                shownPrompt = null;
            } else {
                term = correct;
                shownPrompt = fq.prompt();
            }

            items.add(new QuizService.Item(
                    candidateId,
                    term,
                    fq.reading(),
                    List.copyOf(options),
                    correct,
                    fq.explanation(),
                    type,
                    shownPrompt,
                    QuizService.CHOICE,
                    null,
                    null
            ));
        }
        return items;
    }

    public Map<String, List<QuizAiClient.ConjugationItem>> fetchConjugations(List<Flashcard> candidates) {
        List<Flashcard> verbs = new ArrayList<>();
        for (Flashcard c : candidates) {
            if (QuizCapabilities.isVerbCandidate(c)) verbs.add(c);
        }
        if (verbs.isEmpty()) return Map.of();
        if (verbs.size() > QuizAttemptService.MAX_CONJUGATION_VERBS) {
            verbs = new ArrayList<>(verbs.subList(0, QuizAttemptService.MAX_CONJUGATION_VERBS));
        }
        QuizAiClient.ConjugationQuiz quiz;
        try {
            quiz = quizAi.conjugationQuiz(
                    verbs.stream().map(v -> new QuizAiClient.Verb(v.getTerm(), v.getReading())).toList(),
                    null, 1, random.nextLong());
        } catch (RuntimeException e) {
            log.warn("Bỏ câu chia động từ khi sinh đề kiểm tra riêng: {}", e.getMessage());
            return Map.of();
        }
        if (quiz == null || quiz.items() == null) return Map.of();
        Map<String, Deque<String>> idsByTerm = new HashMap<>();
        for (Flashcard v : verbs) {
            idsByTerm.computeIfAbsent(v.getTerm().strip(), k -> new ArrayDeque<>()).add(v.getId());
        }
        Map<String, List<QuizAiClient.ConjugationItem>> out = new HashMap<>();
        for (QuizAiClient.ConjugationItem item : quiz.items()) {
            if (item == null || item.term() == null) continue;
            Deque<String> ids = idsByTerm.get(item.term().strip());
            if (ids != null && !ids.isEmpty()) {
                out.computeIfAbsent(ids.peekFirst(), k -> new ArrayList<>()).add(item);
            }
        }
        return out;
    }

    // ---------- chia sẻ qua link /q/:token & email ----------

    @Transactional(readOnly = true)
    public ShareLinkResponse getShareLink(Long uid, UUID quizId) {
        CustomQuiz quiz = ownedQuiz(uid, quizId);
        if (quiz.getShareToken() == null || quiz.getShareToken().isBlank()) {
            return new ShareLinkResponse(null, false);
        }
        return new ShareLinkResponse(quiz.getShareToken(), quiz.getSharePasswordHash() != null);
    }

    @Transactional
    public ShareLinkResponse rotateShareLink(Long uid, UUID quizId, String password) {
        CustomQuiz quiz = ownedQuiz(uid, quizId);
        String pw = password == null ? "" : password.strip();
        if (!pw.isEmpty() && (pw.length() < DeckShareLinkService.PASSWORD_MIN || pw.length() > DeckShareLinkService.PASSWORD_MAX)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Mật khẩu liên kết phải từ " + DeckShareLinkService.PASSWORD_MIN + " đến " + DeckShareLinkService.PASSWORD_MAX + " ký tự.");
        }
        String token = DeckShareLinkService.newToken();
        quiz.setShareToken(token);
        quiz.setSharePasswordHash(pw.isEmpty() ? null : passwordEncoder.encode(pw));
        quiz.touch();
        quizRepo.save(quiz);
        return new ShareLinkResponse(token, !pw.isEmpty());
    }

    @Transactional
    public void revokeShareLink(Long uid, UUID quizId) {
        CustomQuiz quiz = ownedQuiz(uid, quizId);
        quiz.setShareToken(null);
        quiz.setSharePasswordHash(null);
        quiz.touch();
        quizRepo.save(quiz);
    }

    @Transactional
    public AcceptShareLinkResponse acceptShareLink(Long uid, String token, String password) {
        if (token == null || !TOKEN_PATTERN.matcher(token).matches()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, DeckShareLinkService.NOT_FOUND);
        }
        CustomQuiz quiz = quizRepo.findByShareToken(token)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, DeckShareLinkService.NOT_FOUND));
        if (uid.equals(quiz.getOwnerId())) {
            return new AcceptShareLinkResponse(quiz.getId(), quiz.getTitle(), "owner");
        }
        if (shareRepo.existsByQuizIdAndUserId(quiz.getId(), uid)) {
            return new AcceptShareLinkResponse(quiz.getId(), quiz.getTitle(), "viewer");
        }
        String hash = quiz.getSharePasswordHash();
        if (hash != null) {
            String key = "cq:" + uid;
            if (wrongPassword.isBlocked(key)) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Bạn nhập sai mật khẩu quá nhiều lần, vui lòng thử lại sau 15 phút.");
            }
            if (password == null || password.isBlank()) {
                throw new CodedStatusException(HttpStatus.FORBIDDEN,
                        DeckShareLinkService.PASSWORD_REQUIRED, "Liên kết bài kiểm tra này cần mật khẩu để mở.");
            }
            if (!passwordEncoder.matches(password.strip(), hash)) {
                wrongPassword.record(key);
                throw new CodedStatusException(HttpStatus.FORBIDDEN,
                        DeckShareLinkService.PASSWORD_WRONG, "Mật khẩu liên kết không đúng.");
            }
            wrongPassword.reset(key);
        }
        shareRepo.save(new CustomQuizShare(quiz.getId(), uid));
        return new AcceptShareLinkResponse(quiz.getId(), quiz.getTitle(), "viewer");
    }

    @Transactional(readOnly = true)
    public List<ShareMemberResponse> listShares(Long uid, UUID quizId) {
        ownedQuiz(uid, quizId);
        return shareRepo.findMembers(quizId);
    }

    @Transactional
    public List<ShareMemberResponse> shareByEmail(Long uid, UUID quizId, ShareQuizEmailRequest req) {
        CustomQuiz quiz = ownedQuiz(uid, quizId);
        User target = userRepo.findByEmail(User.normalizeEmail(req.email()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Không tìm thấy người dùng với email này."));
        if (uid.equals(target.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bạn đã là chủ bài kiểm tra này.");
        }
        if (!shareRepo.existsByQuizIdAndUserId(quiz.getId(), target.getId())) {
            shareRepo.save(new CustomQuizShare(quiz.getId(), target.getId()));
        }
        return shareRepo.findMembers(quizId);
    }

    @Transactional
    public void unshareUser(Long uid, UUID quizId, Long targetUserId) {
        ownedQuiz(uid, quizId);
        shareRepo.deleteByQuizIdAndUserId(quizId, targetUserId);
    }

    // ---------- lịch sử theo bài kiểm tra ----------

    @Transactional(readOnly = true)
    public QuizHistoryResponse results(Long uid, UUID quizId) {
        CustomQuiz quiz = readableQuiz(uid, quizId);
        boolean isOwner = uid.equals(quiz.getOwnerId());

        List<QuizResultResponse> myResults = resultRepo.findByCustomQuizIdAndUserIdOrderByCreatedAtDesc(quizId, uid)
                .stream()
                .map(r -> new QuizResultResponse(
                        null,
                        quiz.getTitle(),
                        r.getScore(),
                        r.getTotal(),
                        r.getMode(),
                        r.getCreatedAt(),
                        r.getAttemptId(),
                        quiz.getId(),
                        "custom",
                        r.getDurationSeconds()
                ))
                .toList();

        List<ParticipantResultDto> participantResults = List.of();
        if (isOwner) {
            participantResults = resultRepo.findParticipantResults(quizId).stream()
                    .map(row -> new ParticipantResultDto(
                            row.getUserId(),
                            row.getFullName() != null && !row.getFullName().isBlank() ? row.getFullName() : row.getEmail(),
                            row.getEmail(),
                            row.getScore(),
                            row.getTotal(),
                            row.getMode(),
                            row.getAttemptId(),
                            row.getDurationSeconds(),
                            row.getCreatedAt()
                    ))
                    .toList();
        }

        return new QuizHistoryResponse(quiz.getId(), quiz.getTitle(), isOwner, myResults, participantResults);
    }

    // ---------- tiện ích ----------

    private static String normalizeTerm(String term) {
        if (term == null) return "";
        return Normalizer.normalize(term.strip(), Normalizer.Form.NFKC);
    }

    private static String sanitizeId(String raw) {
        return raw.replace('\n', '_').replace('\r', '_').strip();
    }

    private static String displayName(User u) {
        if (u.getFullName() != null && !u.getFullName().isBlank()) return u.getFullName().strip();
        return u.getEmail();
    }

    @SuppressWarnings("unchecked")
    private static List<FixedQuestionDto> parseFixedQuestions(List<Map<String, Object>> rawList) {
        if (rawList == null || rawList.isEmpty()) return List.of();
        List<FixedQuestionDto> out = new ArrayList<>(rawList.size());
        for (Map<String, Object> m : rawList) {
            if (m == null) continue;
            String id = m.get("id") instanceof String s ? s : null;
            String cardId = m.get("cardId") instanceof String s ? s : null;
            String prompt = m.get("prompt") instanceof String s ? s : "";
            String reading = m.get("reading") instanceof String s ? s : null;
            List<String> opts = new ArrayList<>();
            if (m.get("options") instanceof List<?> list) {
                for (Object o : list) if (o instanceof String s) opts.add(s);
            }
            int correctIdx = m.get("correctIndex") instanceof Number n ? n.intValue() : 0;
            String explanation = m.get("explanation") instanceof String s ? s : null;
            String type = m.get("type") instanceof String s ? s : QuizService.MEANING;
            if (!prompt.isEmpty() && opts.size() >= 2) {
                out.add(new FixedQuestionDto(id, cardId, prompt, reading, opts, correctIdx, explanation, type));
            }
        }
        return out;
    }
}
