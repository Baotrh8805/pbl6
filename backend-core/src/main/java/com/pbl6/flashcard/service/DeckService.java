package com.pbl6.flashcard.service;

import com.pbl6.flashcard.config.CodedStatusException;
import com.pbl6.flashcard.dto.deck.DeckRequest;
import com.pbl6.flashcard.dto.deck.DeckResponse;
import com.pbl6.flashcard.dto.deck.DeckResponse.CardResponse;
import com.pbl6.flashcard.dto.deck.DistractorsResponse;
import com.pbl6.flashcard.dto.deck.MergeDecksRequest;
import com.pbl6.flashcard.dto.deck.MergeDecksRequest.DuplicateCard;
import com.pbl6.flashcard.dto.deck.MergeDecksRequest.DuplicateGroup;
import com.pbl6.flashcard.dto.deck.MergeDecksRequest.SourceCard;
import com.pbl6.flashcard.dto.deck.QuizCapabilitiesResponse;
import com.pbl6.flashcard.dto.deck.ShareRequest;
import com.pbl6.flashcard.dto.deck.SuggestLevelResponse;
import com.pbl6.flashcard.model.Deck;
import com.pbl6.flashcard.model.DeckCardRef;
import com.pbl6.flashcard.model.DeckShare;
import com.pbl6.flashcard.model.Flashcard;
import com.pbl6.flashcard.model.Folder;
import com.pbl6.flashcard.model.Review;
import com.pbl6.flashcard.model.User;
import com.pbl6.flashcard.dto.deck.ShareMemberResponse;
import com.pbl6.flashcard.repository.ClassroomMemberRepository;
import com.pbl6.flashcard.repository.DeckCardRefRepository;
import com.pbl6.flashcard.repository.DeckRepository;
import com.pbl6.flashcard.repository.DeckShareRepository;
import com.pbl6.flashcard.repository.FolderRepository;
import com.pbl6.flashcard.repository.ReviewRepository;
import com.pbl6.flashcard.repository.UserRepository;
import com.pbl6.flashcard.service.dictionary.DictionaryStore;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Comparator;
import java.text.Normalizer;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Nghiệp vụ bộ thẻ / thẻ / chia sẻ (ôn tập: {@link ReviewService}, quiz: {@link QuizAttemptService}). Mỗi thao tác một transaction và trả DTO, nên controller không
 * chạm lazy collection sau khi transaction đóng (spring.jpa.open-in-view=false).
 */
@Service
public class DeckService {
    @PersistenceContext
    private EntityManager entityManager;

    private static final String DECK_NOT_FOUND = "Không tìm thấy bộ thẻ.";
    private static final String CARD_NOT_FOUND = "Không tìm thấy thẻ trong bộ thẻ này.";

    private final DeckRepository deckRepository;
    private final ReviewRepository reviewRepository;
    private final FolderRepository folderRepository;
    private final DeckShareRepository shareRepository;
    private final UserRepository userRepository;
    private final QuizAiClient quizAi;
    private final DictionaryStore dictionaryStore;
    private final ClassroomMemberRepository classroomMemberRepo;
    private final DeckCardRefRepository deckCardRefRepository;
    /** Sinh phương án nhiễu: tách đọc / ghi thành 2 transaction ngắn, không giữ kết nối DB + khoá deck khi chờ ai-service. */
    private final TransactionTemplate tx;

    public DeckService(DeckRepository deckRepository,
                       ReviewRepository reviewRepository,
                       FolderRepository folderRepository, DeckShareRepository shareRepository,
                       UserRepository userRepository, QuizAiClient quizAi,
                       DictionaryStore dictionaryStore, PlatformTransactionManager txManager) {
        this(deckRepository, reviewRepository, folderRepository, shareRepository, userRepository, quizAi, dictionaryStore, txManager, null, null);
    }

    public DeckService(DeckRepository deckRepository,
                       ReviewRepository reviewRepository,
                       FolderRepository folderRepository, DeckShareRepository shareRepository,
                       UserRepository userRepository, QuizAiClient quizAi,
                       DictionaryStore dictionaryStore, PlatformTransactionManager txManager,
                       ClassroomMemberRepository classroomMemberRepo) {
        this(deckRepository, reviewRepository, folderRepository, shareRepository, userRepository, quizAi, dictionaryStore, txManager, classroomMemberRepo, null);
    }

    @Autowired
    public DeckService(DeckRepository deckRepository,
                       ReviewRepository reviewRepository,
                       FolderRepository folderRepository, DeckShareRepository shareRepository,
                       UserRepository userRepository, QuizAiClient quizAi,
                       DictionaryStore dictionaryStore, PlatformTransactionManager txManager,
                       ClassroomMemberRepository classroomMemberRepo,
                       DeckCardRefRepository deckCardRefRepository) {
        this.deckRepository = deckRepository;
        this.reviewRepository = reviewRepository;
        this.folderRepository = folderRepository;
        this.shareRepository = shareRepository;
        this.userRepository = userRepository;
        this.quizAi = quizAi;
        this.dictionaryStore = dictionaryStore;
        this.tx = new TransactionTemplate(txManager);
        this.classroomMemberRepo = classroomMemberRepo;
        this.deckCardRefRepository = deckCardRefRepository;
    }

    // ---------- quyền ----------

    /** Quyền trên bộ thẻ, từ cao xuống thấp. */
    public enum Access {
        OWNER, EDITOR, VIEWER;

        public String json() { return name().toLowerCase(java.util.Locale.ROOT); }
    }

    /**
     * Chủ > quyền được chia sẻ > public / nằm trong thư mục được chia sẻ (chỉ xem). Không có quyền = empty.
     * sharePermission: DeckShare.permission của uid trên deck này, null nếu không được chia sẻ.
     * inSharedFolder: deck nằm trong thư mục (hoặc thư mục con của thư mục) được chia sẻ cho uid / để public.
     */
    public static Optional<Access> access(Long uid, Deck deck, String sharePermission, boolean inSharedFolder) {
        if (uid == null || deck == null) return Optional.empty();
        if (uid.equals(deck.getOwnerId())) return Optional.of(Access.OWNER);
        if (DeckShare.EDITOR.equals(sharePermission)) return Optional.of(Access.EDITOR);
        if (DeckShare.VIEWER.equals(sharePermission) || deck.isPublic() || inSharedFolder) {
            return Optional.of(Access.VIEWER);
        }
        return Optional.empty();
    }

    /** Người dùng có xem được bộ thẻ này không (chủ, được chia sẻ, public, hoặc nằm trong thư mục được chia sẻ). */
    public boolean canView(Long uid, Deck deck) {
        return access(uid, deck).isPresent();
    }

    private Optional<Access> access(Long uid, Deck deck) {
        if (deck == null) return Optional.empty();
        if (uid != null && uid.equals(deck.getOwnerId())) return Optional.of(Access.OWNER);

        String permission = null;
        if (uid != null) {
            permission = shareRepository.findByDeckIdAndUserId(deck.getId(), uid)
                    .map(DeckShare::getPermission).orElse(null);
        }
        Optional<Access> direct = access(uid, deck, permission, false);
        if (direct.isPresent()) return direct;

        if (uid != null && deck.getFolder() != null && folderRepository.isSharedWith(deck.getFolder().getId(), uid)) {
            return Optional.of(Access.VIEWER);
        }

        // Quyền xem bộ thẻ nếu là học viên (APPROVED) hoặc giáo viên của lớp học chứa bộ thẻ này
        if (uid != null && classroomMemberRepo != null && classroomMemberRepo.isDeckAccessibleByClassroomMember(deck.getId(), uid)) {
            return Optional.of(Access.VIEWER);
        }

        return Optional.empty();
    }

    public static Optional<Flashcard> findCardIn(Deck deck, String cardId) {
        if (deck == null || deck.getCards() == null || cardId == null) {
            return Optional.empty();
        }
        return deck.getCards().stream().filter(c -> cardId.equals(c.getId())).findFirst();
    }

    private static ResponseStatusException deckNotFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, DECK_NOT_FOUND);
    }

    /** deckId đến từ URL. Không xem được = 404, không lộ sự tồn tại. */
    public Deck readable(Long uid, String deckId) {
        return deckRepository.findById(deckId).filter(d -> access(uid, d).isPresent())
                .orElseThrow(DeckService::deckNotFound);
    }

    /** deckId gửi kèm khi gắn bộ thẻ vào lớp học / quiz lớp: phải là bộ người gửi xem được, không thì 404 như readable. */
    public void requireReadable(Long uid, Collection<String> deckIds) {
        if (deckIds != null) deckIds.forEach(id -> readable(uid, id));
    }

    /**
     * Khoá dòng deck tới hết transaction: các thao tác ghi trên cùng deck chạy lần lượt.
     * Xem được nhưng thiếu quyền = 403; không xem được = 404.
     */
    private Deck lockedWith(Long uid, String deckId, Access required) {
        return require(uid, deckRepository.findByIdForUpdate(deckId).orElseThrow(DeckService::deckNotFound), required);
    }

    /** Phần kiểm quyền của {@link #lockedWith}, dùng riêng khi chưa cần khoá dòng (đọc trước khi gọi ai-service). */
    private Deck require(Long uid, Deck deck, Access required) {
        Access access = access(uid, deck).orElseThrow(DeckService::deckNotFound);
        if (access.compareTo(required) > 0) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, required == Access.OWNER
                    ? "Chỉ chủ bộ thẻ được thực hiện thao tác này." : "Bạn chỉ có quyền xem bộ thẻ này.");
        }
        return deck;
    }

    private Deck writable(Long uid, String deckId) {
        return lockedWith(uid, deckId, Access.EDITOR);
    }

    private Folder ownedFolder(Long uid, UUID folderId) {
        if (folderId == null) return null;
        return folderRepository.findById(folderId)
                .filter(f -> uid.equals(f.getUser().getId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Thư mục không tồn tại hoặc không thuộc quyền sở hữu."));
    }

    // ---------- bộ thẻ ----------

    /**
     * folderId null: "Bộ thẻ của tôi" (sở hữu + được chia sẻ qua email).
     * folderId có: của mình -> bộ thẻ nằm thẳng trong thư mục đó; được chia sẻ (qua thư mục) cho mình -> bộ thẻ của
     * cả cây con (người xem cần số liệu của thư mục con mà không phải gọi từng thư mục); khác = 404.
     */
    @Transactional(readOnly = true)
    public List<DeckResponse> list(Long uid, UUID folderId) {
        boolean viaSharedFolder = false;
        List<Deck> decks;
        if (folderId == null) {
            decks = deckRepository.findPersonalWithCards(uid);
        } else {
            Folder folder = folderRepository.findById(folderId).orElseThrow(DeckService::folderNotFound);
            viaSharedFolder = !uid.equals(folder.getUser().getId());
            if (viaSharedFolder && !folderRepository.isSharedWith(folderId, uid)) throw folderNotFound();
            decks = viaSharedFolder
                    ? deckRepository.findInFoldersWithCards(FolderService.subtreeIds(
                            folderRepository.findByUser_IdOrderByTitleAsc(folder.getUser().getId()), folderId))
                    : deckRepository.findInFolderWithCards(folderId);
        }
        // Mọi quyền được chia sẻ của user trong 1 query, không hỏi lại cho từng deck
        Map<String, String> shared = shareRepository.findByUserId(uid).stream()
                .collect(Collectors.toMap(DeckShare::getDeckId, DeckShare::getPermission));
        Map<String, List<CardResponse>> resolvedRefCards = resolveCardResponsesBatch(uid, decks, shared);
        boolean inSharedFolder = viaSharedFolder;
        return decks.stream()
                .map(d -> DeckResponse.of(d,
                        access(uid, d, shared.get(d.getId()), inSharedFolder).orElseThrow().json(),
                        inSharedFolder,
                        d.isReference() ? resolvedRefCards.getOrDefault(d.getId(), List.of()) : null))
                .toList();
    }

    private static ResponseStatusException folderNotFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy thư mục.");
    }

    @Transactional(readOnly = true)
    public DeckResponse get(Long uid, String deckId) {
        Deck deck = readable(uid, deckId);
        List<CardResponse> resolved = deck.isReference() ? resolveCardResponses(uid, deck) : null;
        return DeckResponse.of(deck, access(uid, deck).orElseThrow().json(), false, resolved);
    }

    /**
     * Giải tham chiếu danh sách Flashcard gốc cho bộ thẻ (hỗ trợ cả STANDARD và REFERENCE).
     * Lưu ý: Không chỉnh sửa trường position trên entity Flashcard gốc để tránh Hibernate dirty-checking ghi đè DB.
     */
    @Transactional(readOnly = true)
    public List<Flashcard> resolveCards(Long uid, Deck deck) {
        if (deck == null) return List.of();
        if (!deck.isReference()) {
            return deck.getCards().stream()
                    .sorted(Comparator.comparing(Flashcard::getPosition, Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();
        }
        if (deckCardRefRepository == null) return List.of();
        List<DeckCardRef> refs = deckCardRefRepository.findWithCardAndDeckByDeckId(deck.getId());
        if (refs.isEmpty()) return List.of();

        Map<String, Boolean> accessCache = new HashMap<>();
        List<Flashcard> out = new ArrayList<>(refs.size());
        for (DeckCardRef ref : refs) {
            Flashcard c = ref.getCard();
            if (c == null || c.getDeck() == null) continue;
            if (uid == null || canViewCached(uid, c.getDeck(), null, accessCache)) {
                out.add(c);
            }
        }
        return out;
    }

    /** Giải tham chiếu danh sách thẻ theo deckId (dành cho các service ngoài không giữ sẵn Deck entity). */
    @Transactional(readOnly = true)
    public List<Flashcard> resolveCardsByDeckId(String deckId) {
        if (deckId == null) return List.of();
        return deckRepository.findById(deckId).map(d -> resolveCards(null, d)).orElse(List.of());
    }

    private List<CardResponse> resolveCardResponses(Long uid, Deck deck) {
        if (!deck.isReference() || deckCardRefRepository == null) return List.of();
        List<DeckCardRef> refs = deckCardRefRepository.findWithCardAndDeckByDeckId(deck.getId());
        if (refs.isEmpty()) return List.of();
        Map<String, Boolean> accessCache = new HashMap<>();
        return toRefCardResponses(uid, refs, null, accessCache);
    }

    private Map<String, List<CardResponse>> resolveCardResponsesBatch(Long uid, List<Deck> decks, Map<String, String> shared) {
        if (deckCardRefRepository == null || decks.isEmpty()) return Map.of();
        List<String> refDeckIds = decks.stream().filter(Deck::isReference).map(Deck::getId).toList();
        if (refDeckIds.isEmpty()) return Map.of();
        List<DeckCardRef> allRefs = deckCardRefRepository.findWithCardAndDeckByDeckIdIn(refDeckIds);
        Map<String, List<DeckCardRef>> byDeck = new HashMap<>();
        for (DeckCardRef ref : allRefs) {
            byDeck.computeIfAbsent(ref.getDeckId(), k -> new ArrayList<>()).add(ref);
        }
        Map<String, Boolean> accessCache = new HashMap<>();
        Map<String, List<CardResponse>> out = new HashMap<>();
        for (String id : refDeckIds) {
            List<DeckCardRef> refs = byDeck.getOrDefault(id, List.of());
            out.put(id, toRefCardResponses(uid, refs, shared, accessCache));
        }
        return out;
    }

    private List<CardResponse> toRefCardResponses(Long uid, List<DeckCardRef> refs,
                                                  Map<String, String> preloadedShares,
                                                  Map<String, Boolean> accessCache) {
        List<CardResponse> out = new ArrayList<>(refs.size());
        for (DeckCardRef ref : refs) {
            Flashcard c = ref.getCard();
            if (c == null || c.getDeck() == null) continue;
            Deck srcDeck = c.getDeck();
            if (uid == null || canViewCached(uid, srcDeck, preloadedShares, accessCache)) {
                out.add(CardResponse.ofRef(c, ref.getPosition(), srcDeck.getId(), srcDeck.getTitle()));
            }
        }
        return out;
    }

    private boolean canViewCached(Long uid, Deck srcDeck, Map<String, String> preloadedShares, Map<String, Boolean> cache) {
        return cache.computeIfAbsent(srcDeck.getId(), id -> {
            if (preloadedShares != null) {
                if (access(uid, srcDeck, preloadedShares.get(id), false).isPresent()) return true;
            }
            return canView(uid, srcDeck);
        });
    }

    @Transactional
    public DeckResponse create(Long uid, DeckRequest req) {
        Deck deck = new Deck();
        deck.setId(UUID.randomUUID().toString());
        deck.setTitle(req.title());
        deck.setLevel(req.level());
        deck.setDescription(req.description());
        deck.setOwnerId(uid);
        deck.setFolder(ownedFolder(uid, req.folderId()));
        if (req.visibility() != null) deck.setVisibility(req.visibility());
        deck.setCategory(req.category());
        int pos = 1;
        List<DeckRequest.Card> cards = complete(req.cards());
        rejectDuplicates(List.of(), cards, Boolean.TRUE.equals(req.allowDuplicate()));
        for (DeckRequest.Card c : cards) {
            deck.getCards().add(newCard(deck, c, pos++));
        }
        // This graph is new and has application-assigned IDs. merge() would SELECT each card before inserting it.
        entityManager.persist(deck);
        return DeckResponse.of(deck, Access.OWNER.json());
    }

    /**
     * Lưu bộ thẻ xem được (Thư viện, được chia sẻ) thành bản riêng. Bản sao ghi nguồn -> lượt tải của bản gốc. Đã có bản sao của
     * bộ này → 409 DECK_ALREADY_SAVED (rà soát 30/10 A4: lưu trùng làm phồng lượt tải và rối "Bộ thẻ của tôi"; frontend tải lại
     * Thư viện và mở bản đã lưu qua savedDeckId).
     */
    @Transactional
    public DeckResponse cloneDeck(Long uid, String deckId, UUID folderId) {
        Deck source = readable(uid, deckId);
        if (deckRepository.existsBySourceDeckIdAndOwnerId(source.getId(), uid)) {
            throw new CodedStatusException(HttpStatus.CONFLICT, "DECK_ALREADY_SAVED", "Bạn đã lưu bộ thẻ này rồi.");
        }
        Deck copy = new Deck();
        copy.setId(UUID.randomUUID().toString());
        copy.setTitle(source.getTitle());
        copy.setLevel(source.getLevel());
        copy.setDescription(source.getDescription());
        copy.setCategory(source.getCategory());
        copy.setOwnerId(uid);
        copy.setFolder(ownedFolder(uid, folderId));
        copy.setSourceDeckId(source.getId());
        List<Flashcard> ordered = resolveCards(uid, source);
        int pos = 1;
        for (Flashcard f : ordered) {
            Flashcard card = newCard(copy, new DeckRequest.Card(null, f.getTerm(), f.getReading(), f.getMeaning(),
                    f.getLevel(), f.getKind(), f.getReadingSegments(), f.getHanViet(), f.getPos()), pos++);
            // Phương án nhiễu chỉ suy ra từ term / reading (giống hệt bản gốc): chép luôn, bản sao khỏi gọi lại ai-service
            if (f.getDistractors() != null) card.setDistractors(new LinkedHashMap<>(f.getDistractors()));
            copy.getCards().add(card);
        }
        return DeckResponse.of(deckRepository.save(copy), Access.OWNER.json());
    }

    /**
     * Ghép nhiều bộ thẻ:
     * - Chế độ COPY (mặc định): tạo bộ thẻ độc lập mới (nhân bản flashcards) hoặc gộp vào bộ thẻ có sẵn.
     * - Chế độ REFERENCE: tạo vỏ bộ thẻ mới nhưng không nhân bản flashcards/reviews mà tham chiếu trực tiếp tới card_id cũ.
     */
    @Transactional
    public DeckResponse mergeDecks(Long uid, MergeDecksRequest req) {
        if ("REFERENCE".equalsIgnoreCase(req.mergeMode())) {
            return mergeReferenceDeck(uid, req);
        }
        boolean isIntoExisting = req.targetDeckId() != null && !req.targetDeckId().isBlank();
        if (isIntoExisting && Boolean.TRUE.equals(req.deleteSourceDecks())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Không thể xóa bộ thẻ gốc khi đang ở chế độ gộp vào bộ thẻ có sẵn.");
        }

        boolean skipDuplicates = !Boolean.FALSE.equals(req.skipDuplicates());
        boolean keepProgress = !Boolean.FALSE.equals(req.keepProgress());
        boolean deleteSources = !isIntoExisting && Boolean.TRUE.equals(req.deleteSourceDecks());

        // Chuẩn hoá danh sách sourceDeckIds, giữ nguyên thứ tự và bỏ trùng ID
        Set<String> uniqueSourceIds = new java.util.LinkedHashSet<>();
        for (String id : req.sourceDeckIds()) {
            if (id != null && !id.isBlank()) {
                String trimmed = id.trim();
                if (!isIntoExisting || !trimmed.equals(req.targetDeckId().trim())) {
                    uniqueSourceIds.add(trimmed);
                }
            }
        }

        if (isIntoExisting && uniqueSourceIds.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Cần chọn ít nhất một bộ thẻ nguồn khác với bộ thẻ đích.");
        }
        if (!isIntoExisting && uniqueSourceIds.size() < 2) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Cần chọn ít nhất 2 bộ thẻ nguồn để ghép thành bộ thẻ mới.");
        }
        if (!isIntoExisting && (req.newDeckTitle() == null || req.newDeckTitle().isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Vui lòng nhập tên cho bộ thẻ mới.");
        }

        // Kiểm tra quyền trên bộ thẻ đích trước (nếu gộp vào bộ có sẵn)
        Deck targetDeck = isIntoExisting ? writable(uid, req.targetDeckId().trim()) : null;
        String targetAccess = targetDeck != null
                ? access(uid, targetDeck).map(Access::json).orElse(Access.EDITOR.json())
                : Access.OWNER.json();

        // Đọc và kiểm tra quyền xem trên các bộ thẻ nguồn
        List<Deck> sourceDecks = new ArrayList<>(uniqueSourceIds.size());
        for (String srcId : uniqueSourceIds) {
            sourceDecks.add(readable(uid, srcId));
        }
        List<MergeCandidate> candidates = mergeCandidates(uid, sourceDecks, false);
        Map<String, List<MergeCandidate>> duplicates = hasDuplicateChoices(req) ? groupDuplicates(candidates) : Map.of();
        Map<String, Set<SourceCard>> choices = validateDuplicateChoices(req, duplicates);
        if (isIntoExisting && !choices.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chỉ chọn từng thẻ trùng khi tạo bộ thẻ mới.");
        }

        // Thu thập các thuật ngữ đã có sẵn để lọc trùng lặp (map normTerm -> cardId được giữ lại)
        Map<String, String> termToKeptCardId = new HashMap<>();
        Set<String> existingTargetCardIds = new HashSet<>();
        if (skipDuplicates && targetDeck != null) {
            for (Flashcard existing : targetDeck.getCards()) {
                existingTargetCardIds.add(existing.getId());
                String norm = normalizeTerm(existing.getTerm());
                if (norm != null) termToKeptCardId.putIfAbsent(norm, existing.getId());
            }
        }

        // Tạo mới deck đích nếu chưa có
        Deck resultDeck;
        int nextPos;
        if (targetDeck != null) {
            resultDeck = targetDeck;
            nextPos = targetDeck.getCards().stream()
                    .map(Flashcard::getPosition)
                    .filter(Objects::nonNull)
                    .max(Comparator.naturalOrder())
                    .orElse(0) + 1;
        } else {
            resultDeck = new Deck();
            resultDeck.setId(UUID.randomUUID().toString());
            resultDeck.setTitle(req.newDeckTitle().trim());
            resultDeck.setDescription(req.newDeckDescription() != null ? req.newDeckDescription().trim() : null);
            resultDeck.setLevel(req.newDeckLevel() != null && !req.newDeckLevel().isBlank()
                    ? req.newDeckLevel().trim() : "N5");
            resultDeck.setOwnerId(uid);
            resultDeck.setFolder(ownedFolder(uid, req.folderId()));
            nextPos = 1;
        }

        // Map mọi cardId nguồn (kể cả thẻ bị bỏ qua do trùng) -> cardId được giữ lại ở bộ đích
        Map<String, Set<String>> sourceToTargetCardIds = new LinkedHashMap<>();
        for (MergeCandidate candidate : candidates) {
            Flashcard f = candidate.card();
            String term = candidate.term();
            Set<SourceCard> selected = term == null ? null : choices.get(term);
            if (selected != null && !selected.contains(candidate.source())) continue;
            if (selected == null && skipDuplicates && term != null) {
                String keptCardId = termToKeptCardId.get(term);
                if (keptCardId != null) {
                    sourceToTargetCardIds.computeIfAbsent(f.getId(), ignored -> new LinkedHashSet<>()).add(keptCardId);
                    continue;
                }
            }
            Flashcard cloned = newCard(resultDeck, new DeckRequest.Card(
                    null, f.getTerm(), f.getReading(), f.getMeaning(),
                    f.getLevel(), f.getKind(), f.getReadingSegments(), f.getHanViet(), f.getPos()), nextPos++);
            if (f.getDistractors() != null) {
                cloned.setDistractors(new LinkedHashMap<>(f.getDistractors()));
            }
            resultDeck.getCards().add(cloned);
            if (skipDuplicates && term != null) termToKeptCardId.putIfAbsent(term, cloned.getId());
            sourceToTargetCardIds.computeIfAbsent(f.getId(), ignored -> new LinkedHashSet<>()).add(cloned.getId());
        }
        for (var entry : choices.entrySet()) {
            String firstKeptId = termToKeptCardId.get(entry.getKey());
            for (MergeCandidate candidate : duplicates.get(entry.getKey())) {
                if (!entry.getValue().contains(candidate.source())) {
                    sourceToTargetCardIds.computeIfAbsent(candidate.card().getId(), ignored -> new LinkedHashSet<>())
                            .add(firstKeptId);
                }
            }
        }

        if (targetDeck != null) {
            resultDeck.touch();
            resultDeck = deckRepository.save(resultDeck);
        } else {
            entityManager.persist(resultDeck);
        }

        // Sao chép / cập nhật tiến độ SRS (reviews): nếu có thẻ trùng, ưu tiên giữ tiến độ tốt hơn / mới hơn
        if (keepProgress && !sourceToTargetCardIds.isEmpty()) {
            Set<String> queryCardIds = new LinkedHashSet<>(sourceToTargetCardIds.keySet());
            queryCardIds.addAll(existingTargetCardIds);
            List<Review> allReviews = reviewRepository.findByUserIdAndCardIdIn(uid, queryCardIds);
            if (!allReviews.isEmpty()) {
                Map<String, Review> existingTargetReviews = new HashMap<>();
                Map<String, Review> bestReviewByTargetCard = new LinkedHashMap<>();

                for (Review rev : allReviews) {
                    if (existingTargetCardIds.contains(rev.getCardId())) {
                        existingTargetReviews.put(rev.getCardId(), rev);
                        bestReviewByTargetCard.merge(rev.getCardId(), rev, DeckService::pickBetterReview);
                    }
                    for (String targetCardId : sourceToTargetCardIds.getOrDefault(rev.getCardId(), Set.of())) {
                        bestReviewByTargetCard.merge(targetCardId, rev, DeckService::pickBetterReview);
                    }
                }

                List<Review> reviewsToSave = new ArrayList<>();
                for (Map.Entry<String, Review> entry : bestReviewByTargetCard.entrySet()) {
                    String targetCardId = entry.getKey();
                    Review bestRev = entry.getValue();
                    Review existingTargetRev = existingTargetReviews.get(targetCardId);
                    if (existingTargetRev != null) {
                        if (bestRev != existingTargetRev && pickBetterReview(existingTargetRev, bestRev) == bestRev) {
                            copyReviewProgress(bestRev, existingTargetRev);
                            reviewsToSave.add(existingTargetRev);
                        }
                    } else {
                        Review copyRev = new Review();
                        copyRev.setUserId(uid);
                        copyRev.setCardId(targetCardId);
                        copyReviewProgress(bestRev, copyRev);
                        reviewsToSave.add(copyRev);
                    }
                }
                if (!reviewsToSave.isEmpty()) {
                    reviewRepository.saveAll(reviewsToSave);
                }
            }
        }

        // Xóa các bộ thẻ nguồn nếu người dùng chọn (chỉ áp dụng khi tạo bộ thẻ mới và chỉ xóa bộ thuộc sở hữu của user)
        if (deleteSources) {
            for (Deck src : sourceDecks) {
                if (uid.equals(src.getOwnerId())) {
                    deleteDeck(lockedWith(uid, src.getId(), Access.OWNER));
                }
            }
        }

        return DeckResponse.of(resultDeck, targetAccess);
    }

    @Transactional(readOnly = true)
    public List<DuplicateGroup> previewMergeDuplicates(Long uid, List<String> sourceDeckIds, String mergeMode) {
        boolean reference = "REFERENCE".equalsIgnoreCase(mergeMode);
        List<Deck> sources = sourceDeckIds.stream().filter(id -> id != null && !id.isBlank())
                .map(String::trim).distinct().map(id -> readable(uid, id)).toList();
        Map<String, List<MergeCandidate>> groups = groupDuplicates(mergeCandidates(uid, sources, reference));
        Map<String, MergeCandidate> defaults = defaultDuplicates(uid, groups, reference);
        return groups.entrySet().stream().map(entry -> new DuplicateGroup(entry.getKey(),
                entry.getValue().stream().map(MergeCandidate::preview).toList(),
                defaults.get(entry.getKey()).source())).toList();
    }

    private record MergeCandidate(SourceCard source, String sourceDeckTitle, Flashcard card, String term) {
        DuplicateCard preview() {
            return new DuplicateCard(source, sourceDeckTitle, card.getTerm(), card.getReading(), card.getMeaning());
        }
    }

    private List<MergeCandidate> mergeCandidates(Long uid, List<Deck> sources, boolean reference) {
        List<MergeCandidate> candidates = new ArrayList<>();
        Set<String> seenIds = new HashSet<>();
        for (Deck deck : sources) {
            for (Flashcard card : resolveCards(uid, deck)) {
                if (!reference || seenIds.add(card.getId())) {
                    candidates.add(new MergeCandidate(new SourceCard(deck.getId(), card.getId()), deck.getTitle(),
                            card, normalizeTerm(card.getTerm())));
                }
            }
        }
        return candidates;
    }

    private static Map<String, List<MergeCandidate>> groupDuplicates(List<MergeCandidate> candidates) {
        Map<String, List<MergeCandidate>> groups = new LinkedHashMap<>();
        for (MergeCandidate candidate : candidates) {
            if (candidate.term() != null) groups.computeIfAbsent(candidate.term(), ignored -> new ArrayList<>()).add(candidate);
        }
        groups.values().removeIf(group -> group.size() < 2);
        return groups;
    }

    private Map<String, MergeCandidate> defaultDuplicates(Long uid, Map<String, List<MergeCandidate>> groups, boolean reference) {
        Map<String, Review> reviews = Map.of();
        if (reference && !groups.isEmpty()) {
            List<String> ids = groups.values().stream().flatMap(List::stream)
                    .map(candidate -> candidate.card().getId()).distinct().toList();
            reviews = reviewRepository.findByUserIdAndCardIdIn(uid, ids).stream()
                    .collect(Collectors.toMap(Review::getCardId, Function.identity()));
        }
        Map<String, MergeCandidate> defaults = new HashMap<>();
        for (var entry : groups.entrySet()) {
            MergeCandidate best = entry.getValue().get(0);
            if (reference) {
                for (MergeCandidate candidate : entry.getValue()) {
                    if (pickBetterRefCard(uid, best.card(), candidate.card(), reviews) == candidate.card()) best = candidate;
                }
            }
            defaults.put(entry.getKey(), best);
        }
        return defaults;
    }

    private static boolean hasDuplicateChoices(MergeDecksRequest req) {
        return req.duplicateChoices() != null && !req.duplicateChoices().isEmpty();
    }

    private static Map<String, Set<SourceCard>> validateDuplicateChoices(MergeDecksRequest req,
                                                                        Map<String, List<MergeCandidate>> groups) {
        if (!hasDuplicateChoices(req)) return Map.of();
        if (Boolean.FALSE.equals(req.skipDuplicates())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cần bật loại bỏ từ trùng lặp để chọn thẻ theo nhóm.");
        }
        Map<String, Set<SourceCard>> choices = new LinkedHashMap<>();
        for (var entry : req.duplicateChoices().entrySet()) {
            List<MergeCandidate> group = groups.get(entry.getKey());
            List<SourceCard> selected = entry.getValue();
            Set<SourceCard> available = group == null ? Set.of() : group.stream()
                    .map(MergeCandidate::source).collect(Collectors.toSet());
            if (selected == null || selected.isEmpty() || selected.stream().anyMatch(Objects::isNull)
                    || !available.containsAll(selected)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Lựa chọn thẻ trùng không còn hợp lệ. Hãy mở lại phần xem chi tiết.");
            }
            choices.put(entry.getKey(), new LinkedHashSet<>(selected));
        }
        return choices;
    }

    /**
     * Tạo bộ thẻ ghép dạng tham chiếu (REFERENCE): đặt tên/level/folder mới nhưng trỏ thẳng tới thẻ gốc và tiến độ SRS gốc.
     * Quy tắc an toàn: không bao giờ xóa bộ thẻ nguồn, không tạo dòng mới trong flashcards hay reviews.
     */
    private DeckResponse mergeReferenceDeck(Long uid, MergeDecksRequest req) {
        if (Boolean.TRUE.equals(req.deleteSourceDecks())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Không thể xóa bộ thẻ nguồn khi tạo bộ thẻ tham chiếu.");
        }
        boolean skipDuplicates = !Boolean.FALSE.equals(req.skipDuplicates());

        Set<String> uniqueSourceIds = new LinkedHashSet<>();
        for (String id : req.sourceDeckIds()) {
            if (id != null && !id.isBlank()) {
                uniqueSourceIds.add(id.trim());
            }
        }
        if (uniqueSourceIds.size() < 2) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Cần chọn ít nhất 2 bộ thẻ nguồn để ghép thành bộ thẻ tham chiếu.");
        }
        if (req.newDeckTitle() == null || req.newDeckTitle().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Vui lòng nhập tên cho bộ thẻ mới.");
        }

        List<Deck> sourceDecks = new ArrayList<>(uniqueSourceIds.size());
        for (String srcId : uniqueSourceIds) {
            sourceDecks.add(readable(uid, srcId));
        }

        List<MergeCandidate> candidates = mergeCandidates(uid, sourceDecks, true);
        Map<String, List<MergeCandidate>> duplicates = skipDuplicates ? groupDuplicates(candidates) : Map.of();
        Map<String, Set<SourceCard>> choices = validateDuplicateChoices(req, duplicates);
        Map<String, MergeCandidate> defaults = defaultDuplicates(uid, duplicates, true);
        List<Flashcard> chosenCards = new ArrayList<>();
        Set<String> emittedTerms = new HashSet<>();
        for (MergeCandidate candidate : candidates) {
            String term = candidate.term();
            Set<SourceCard> selected = term == null ? null : choices.get(term);
            if (selected != null) {
                if (selected.contains(candidate.source())) chosenCards.add(candidate.card());
            } else if (term != null && duplicates.containsKey(term)) {
                if (emittedTerms.add(term)) chosenCards.add(defaults.get(term).card());
            } else {
                chosenCards.add(candidate.card());
            }
        }

        Deck resultDeck = new Deck();
        resultDeck.setId(UUID.randomUUID().toString());
        resultDeck.setTitle(req.newDeckTitle().trim());
        resultDeck.setDescription(req.newDeckDescription() != null && !req.newDeckDescription().isBlank()
                ? req.newDeckDescription().trim() : null);
        resultDeck.setLevel(req.newDeckLevel() != null && !req.newDeckLevel().isBlank()
                ? req.newDeckLevel().trim() : "N5");
        resultDeck.setOwnerId(uid);
        resultDeck.setFolder(ownedFolder(uid, req.folderId()));
        resultDeck.setDeckType(Deck.TYPE_REFERENCE);
        resultDeck.setVisibility(Deck.PRIVATE);
        entityManager.persist(resultDeck);

        List<DeckCardRef> refs = new ArrayList<>(chosenCards.size());
        List<CardResponse> cardResponses = new ArrayList<>(chosenCards.size());
        int pos = 1;
        for (Flashcard c : chosenCards) {
            Deck originDeck = c.getDeck();
            String originId = originDeck != null ? originDeck.getId() : null;
            String originTitle = originDeck != null ? originDeck.getTitle() : null;
            int refPos = pos++;
            refs.add(new DeckCardRef(resultDeck.getId(), c.getId(), originId, refPos));
            cardResponses.add(CardResponse.ofRef(c, refPos, originId, originTitle));
        }
        if (deckCardRefRepository != null && !refs.isEmpty()) {
            deckCardRefRepository.saveAll(refs);
        }

        return DeckResponse.of(resultDeck, Access.OWNER.json(), false, cardResponses);
    }

    /** Chọn thẻ đại diện tốt hơn khi gộp tham chiếu: ưu tiên tiến độ SRS cao hơn, sau đó tới thẻ do chính user sở hữu. */
    private static Flashcard pickBetterRefCard(Long uid, Flashcard current, Flashcard candidate, Map<String, Review> reviewByCardId) {
        if (current == null) return candidate;
        Review rCur = reviewByCardId.get(current.getId());
        Review rCand = reviewByCardId.get(candidate.getId());
        if (rCur != null && rCand == null) return current;
        if (rCand != null && rCur == null) return candidate;
        if (rCur != null) {
            Review winAB = pickBetterReview(rCur, rCand);
            Review winBA = pickBetterReview(rCand, rCur);
            // Nếu không hòa tiêu chí SRS (pickBetterReview ưu tiên tham số đầu khi hòa)
            if (winAB == winBA) {
                return winAB == rCand ? candidate : current;
            }
        }
        boolean curOwned = current.getDeck() != null && uid.equals(current.getDeck().getOwnerId());
        boolean candOwned = candidate.getDeck() != null && uid.equals(candidate.getDeck().getOwnerId());
        if (candOwned && !curOwned) return candidate;
        return current;
    }

    /** Chọn bản ghi SRS tốt hơn / mới hơn khi 2 thẻ trùng thuật ngữ được gộp lại. */
    private static Review pickBetterReview(Review a, Review b) {
        if (a == null) return b;
        if (b == null) return a;
        if (a.getLastReviewedAt() != null && b.getLastReviewedAt() != null) {
            int cmp = a.getLastReviewedAt().compareTo(b.getLastReviewedAt());
            if (cmp != 0) return cmp > 0 ? a : b;
        } else if (a.getLastReviewedAt() != null || b.getLastReviewedAt() != null) {
            return a.getLastReviewedAt() != null ? a : b;
        }
        if (a.getReps() != b.getReps()) return a.getReps() > b.getReps() ? a : b;
        if (a.getIntervalDays() != b.getIntervalDays()) return a.getIntervalDays() > b.getIntervalDays() ? a : b;
        if (a.getSeen() != b.getSeen()) return a.getSeen() > b.getSeen() ? a : b;
        return a;
    }

    private static void copyReviewProgress(Review src, Review dst) {
        dst.setReps(src.getReps());
        dst.setIntervalDays(src.getIntervalDays());
        dst.setEase(src.getEase());
        dst.setDueAt(src.getDueAt());
        dst.setSeen(src.getSeen());
        dst.setCorrect(src.getCorrect());
        dst.setLastReviewedAt(src.getLastReviewedAt());
        dst.setRecallP(src.getRecallP());
        dst.setHlrBrake(src.isHlrBrake());
    }

    /**
     * Ghi danh học trực tiếp một bộ thẻ (lối tắt tham chiếu vào danh sách học của tôi dưới dạng VIEWER).
     * Không clone thẻ, không tốn dung lượng DB, tự động nhận cập nhật từ tác giả gốc.
     */
    @Transactional
    public DeckResponse enrollDeck(Long uid, String deckId) {
        Deck source = readable(uid, deckId);
        if (uid.equals(source.getOwnerId())) {
            return DeckResponse.of(source, Access.OWNER.json());
        }
        DeckShare existing = shareRepository.findByDeckIdAndUserId(source.getId(), uid).orElse(null);
        if (existing == null) {
            shareRepository.save(new DeckShare(source.getId(), uid, DeckShare.VIEWER));
        }
        return DeckResponse.of(source, Access.VIEWER.json());
    }

    /**
     * Bỏ theo dõi / gỡ bộ thẻ cộng đồng khỏi danh sách học của tôi (chỉ gỡ lối tắt, dữ liệu SRS vẫn bảo lưu).
     */
    @Transactional
    public void unenrollDeck(Long uid, String deckId) {
        shareRepository.findByDeckIdAndUserId(deckId, uid).ifPresent(shareRepository::delete);
    }

    @Transactional
    public DeckResponse update(Long uid, String deckId, DeckRequest req) {
        Deck deck = writable(uid, deckId);
        boolean owner = uid.equals(deck.getOwnerId());
        if (deck.isReference() && Deck.PUBLIC.equals(req.visibility())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Bộ thẻ tham chiếu không hỗ trợ chế độ công khai.");
        }
        deck.setTitle(req.title());
        deck.setLevel(req.level());
        deck.setDescription(req.description());
        // Thư mục/hiển thị/chủ đề thuộc về chủ bộ thẻ: người được chia sẻ quyền sửa không đổi được
        if (owner) {
            deck.setFolder(ownedFolder(uid, req.folderId()));
            if (req.visibility() != null) deck.setVisibility(req.visibility());
            // Chủ chuyển riêng tư = rời Thư viện: bỏ luôn cờ nổi bật, mở public lại không tự nổi bật. Quy tắc chỉ ở tầng
            // code (xem AdminContentService.unpublish). Thao tác của chủ, không phải staff -> không ghi audit.
            if (!deck.isPublic()) deck.setFeatured(false);
            if (req.category() != null) deck.setCategory(req.category());
        }

        if (deck.isReference()) {
            if (req.cards() != null && deckCardRefRepository != null) {
                List<DeckRequest.Card> incoming = complete(req.cards());
                List<DeckCardRef> existingRefs = deckCardRefRepository.findByDeckIdOrderByPositionAsc(deckId);
                Map<String, DeckCardRef> refByCardId = existingRefs.stream()
                        .collect(Collectors.toMap(DeckCardRef::getCardId, Function.identity()));
                Set<String> keptIds = new HashSet<>();
                for (DeckRequest.Card c : incoming) {
                    if (c.id() == null) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                                "Không thể thêm thẻ mới trực tiếp vào bộ thẻ tham chiếu.");
                    }
                    if (!refByCardId.containsKey(c.id()) || !keptIds.add(c.id())) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                                "Thẻ " + c.id() + " không thuộc bộ thẻ tham chiếu này hoặc bị lặp.");
                    }
                }
                List<DeckCardRef> removedRefs = existingRefs.stream()
                        .filter(r -> !keptIds.contains(r.getCardId()))
                        .toList();
                if (!removedRefs.isEmpty()) {
                    deckCardRefRepository.deleteAll(removedRefs);
                }
                List<DeckCardRef> updatedRefs = new ArrayList<>(incoming.size());
                for (int i = 0; i < incoming.size(); i++) {
                    DeckCardRef ref = refByCardId.get(incoming.get(i).id());
                    ref.setPosition(i + 1);
                    updatedRefs.add(ref);
                }
                if (!updatedRefs.isEmpty()) {
                    deckCardRefRepository.saveAll(updatedRefs);
                }
                deck.touch();
            }
            Deck saved = deckRepository.save(deck);
            return DeckResponse.of(saved, (owner ? Access.OWNER : Access.EDITOR).json(), false, resolveCardResponses(uid, saved));
        }

        if (req.cards() != null) {
            // Khớp theo id thẻ (không theo vị trí): thẻ giữ id thì giữ lịch sử SRS của mọi người học;
            // xoá/chèn/đổi chỗ ở giữa không làm review "nhảy" sang thẻ khác.
            List<DeckRequest.Card> incoming = complete(req.cards());
            // B5.1: chỉ thẻ MỚI bị soát trùng (thẻ giữ id là thẻ cũ, kể cả bộ cũ vốn đã có thuật ngữ trùng vẫn sửa được)
            rejectDuplicates(incoming.stream().filter(c -> c.id() != null).map(DeckRequest.Card::term).toList(),
                    incoming.stream().filter(c -> c.id() == null).toList(), Boolean.TRUE.equals(req.allowDuplicate()));
            List<Flashcard> existing = deck.getCards();
            Map<String, Flashcard> byId = existing.stream()
                    .collect(Collectors.toMap(Flashcard::getId, Function.identity()));
            Set<String> kept = new HashSet<>();
            for (DeckRequest.Card c : incoming) {
                if (c.id() != null && (!byId.containsKey(c.id()) || !kept.add(c.id()))) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                            "Thẻ " + c.id() + " không thuộc bộ thẻ này hoặc bị lặp.");
                }
            }

            List<Flashcard> removed = existing.stream().filter(f -> !kept.contains(f.getId())).toList();
            if (!removed.isEmpty()) {
                reviewRepository.deleteByCardIdIn(removed.stream().map(Flashcard::getId).toList());
                existing.removeAll(removed);
            }
            for (int i = 0; i < incoming.size(); i++) {
                DeckRequest.Card c = incoming.get(i);
                Flashcard card = c.id() != null ? byId.get(c.id()) : null;
                if (card == null) {
                    existing.add(newCard(deck, c, i + 1));
                } else {
                    apply(card, c);
                    card.setPosition(i + 1);
                }
            }
        }
        return DeckResponse.of(deckRepository.save(deck), (owner ? Access.OWNER : Access.EDITOR).json());
    }

    @Transactional
    public void moveToFolder(Long uid, String deckId, UUID folderId) {
        Deck deck = lockedWith(uid, deckId, Access.OWNER);
        deck.setFolder(ownedFolder(uid, folderId));
    }

    @Transactional
    public void delete(Long uid, String deckId) {
        deleteDeck(lockedWith(uid, deckId, Access.OWNER));
    }

    /** Phần xoá không kiểm tra quyền: chủ bộ thẻ (delete) và Admin Panel dùng chung. Gọi trong transaction. */
    public void deleteDeck(Deck deck) {
        // Quy tắc bảo vệ: Bộ tham chiếu chỉ xóa liên kết deck_card_refs (cascade), tuyệt đối không xóa reviews của thẻ gốc.
        if (!deck.isReference()) {
            List<String> cardIds = deck.getCards().stream().map(Flashcard::getId).toList();
            if (!cardIds.isEmpty()) {
                reviewRepository.deleteByCardIdIn(cardIds);
            }
        }
        deckRepository.delete(deck); // quiz_results, deck_shares, deck_ratings, content_reports, deck_card_refs: FK ON DELETE CASCADE
    }

    // ---------- chia sẻ (chỉ chủ bộ thẻ) ----------

    @Transactional(readOnly = true)
    public List<ShareMemberResponse> shares(Long uid, String deckId) {
        Deck deck = readable(uid, deckId);
        if (!uid.equals(deck.getOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chỉ chủ bộ thẻ được thực hiện thao tác này.");
        }
        return shareRepository.findMembers(deckId);
    }

    /** Chia sẻ mới, hoặc đổi quyền của người đã được chia sẻ. */
    @Transactional
    public List<ShareMemberResponse> share(Long uid, String deckId, ShareRequest req) {
        Deck deck = lockedWith(uid, deckId, Access.OWNER);
        if (deck.isReference()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Không thể chia sẻ bộ thẻ tham chiếu.");
        }
        User target = userRepository.findByEmail(User.normalizeEmail(req.email()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Không tìm thấy người dùng với email này."));
        if (uid.equals(target.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bạn đã là chủ bộ thẻ này.");
        }
        DeckShare share = shareRepository.findByDeckIdAndUserId(deckId, target.getId())
                .orElseGet(() -> new DeckShare(deckId, target.getId(), req.permission()));
        share.setPermission(req.permission());
        shareRepository.save(share);
        return shareRepository.findMembers(deckId);
    }

    @Transactional
    public void unshare(Long uid, String deckId, Long userId) {
        lockedWith(uid, deckId, Access.OWNER);
        shareRepository.findByDeckIdAndUserId(deckId, userId).ifPresent(shareRepository::delete);
    }

    // ---------- thẻ ----------

    @Transactional
    public List<CardResponse> addCards(Long uid, String deckId, List<DeckRequest.Card> reqs) {
        return addCards(uid, deckId, reqs, false);
    }

    /** B5.1: thêm thẻ; trùng thuật ngữ (NFKC + trim) với thẻ đang có hoặc trong lô → 409 DUPLICATE_TERM trừ khi allowDuplicate. */
    @Transactional
    public List<CardResponse> addCards(Long uid, String deckId, List<DeckRequest.Card> reqs, boolean allowDuplicate) {
        Deck deck = writable(uid, deckId);
        if (deck.isReference()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Không thể thêm thẻ mới trực tiếp vào bộ thẻ tham chiếu.");
        }
        rejectDuplicates(deck.getCards().stream().map(Flashcard::getTerm).toList(), complete(reqs), allowDuplicate);
        // max + 1 (không phải size + 1): sau khi xoá thẻ ở giữa, size + 1 có thể trùng position đang có
        int pos = deck.getCards().stream().map(Flashcard::getPosition)
                .filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(0);
        List<Flashcard> created = new ArrayList<>();
        for (DeckRequest.Card c : complete(reqs)) {
            Flashcard card = newCard(deck, c, ++pos);
            deck.getCards().add(card);
            created.add(card);
        }
        deck.touch();
        deckRepository.save(deck);
        return created.stream().map(CardResponse::of).toList();
    }

    @Transactional
    public CardResponse updateCard(Long uid, String deckId, String cardId, DeckRequest.Card req) {
        Deck deck = writable(uid, deckId);
        if (deck.isReference()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Không thể sửa trực tiếp nội dung thẻ trong bộ thẻ tham chiếu. Hãy sửa tại bộ thẻ gốc.");
        }
        Flashcard card = findCardIn(deck, cardId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, CARD_NOT_FOUND));
        apply(card, req);
        deck.touch();
        return CardResponse.of(card);
    }

    @Transactional
    public void deleteCard(Long uid, String deckId, String cardId) {
        Deck deck = writable(uid, deckId);
        if (deck.isReference()) {
            int removed = deckCardRefRepository != null
                    ? deckCardRefRepository.deleteByDeckIdAndCardId(deckId, cardId) : 0;
            if (removed == 0) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, CARD_NOT_FOUND);
            }
            deck.touch();
            deckRepository.save(deck);
            return;
        }
        Flashcard card = findCardIn(deck, cardId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, CARD_NOT_FOUND));
        reviewRepository.deleteByCardIdIn(List.of(cardId));
        deck.getCards().remove(card);
        deck.touch();
    }

    /**
     * Rà soát 27/10: "học lại từ đầu" một bộ đã học xong — xoá lịch ôn (reviews) của chính người gọi với mọi thẻ trong bộ; nhật ký
     * ôn (review_logs) giữ nguyên cho thống kê. Ai xem được bộ đều đặt lại được tiến độ của mình. Trả số thẻ đã đặt lại.
     */
    @Transactional
    public int resetProgress(Long uid, String deckId) {
        Deck deck = readable(uid, deckId);
        List<String> ids = resolveCards(uid, deck).stream().map(Flashcard::getId).toList();
        return ids.isEmpty() ? 0 : reviewRepository.deleteByUserIdAndCardIdIn(uid, ids);
    }

    // ---------- quiz đa loại (hợp đồng đợt 2 §1.2) ----------

    /** Ai xem được bộ thẻ (học / làm quiz được) đều xem được số liệu này. Quy tắc đếm: {@link QuizCapabilities}. */
    @Transactional(readOnly = true)
    public QuizCapabilitiesResponse quizCapabilities(Long uid, String deckId) {
        return QuizCapabilities.count(resolveCards(uid, readable(uid, deckId)));
    }

    /** Thẻ đã gửi ai-service: so lại term / reading lúc ghi để không gắn phương án nhiễu của từ cũ vào thẻ vừa bị sửa. */
    private record DistractorSnapshot(String term, String reading) {}

    /**
     * Sinh phương án nhiễu (chữ giống hình C2, từ đồng âm C3) cho mọi thẻ từ vựng của bộ, ghi flashcards.distractors. Quyền
     * EDITOR+ vì ghi dữ liệu thẻ. Ba bước, không bọc @Transactional: (1) transaction đọc kiểm quyền + chụp thẻ, (2) gọi
     * ai-service ngoài transaction (bộ lớn có thể mất vài phút — không giữ kết nối DB / khoá dòng deck chừng ấy), (3)
     * transaction ghi khoá deck, kiểm lại quyền (có thể vừa bị thu hồi) rồi chỉ ghi thẻ còn tồn tại và chưa đổi term /
     * reading. Thẻ ngữ pháp không gửi: mẫu câu không có chữ giống hình / từ đồng âm. ai-service lỗi / tắt -> 503.
     */
    public DistractorsResponse generateDistractors(Long uid, String deckId) {
        Map<String, DistractorSnapshot> sent = new LinkedHashMap<>();
        List<QuizAiClient.DistractorInput> inputs = tx.execute(status -> {
            Deck deck = require(uid, readable(uid, deckId), Access.EDITOR);
            if (deck.isReference()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Bộ thẻ tham chiếu tự dùng phương án nhiễu từ các bộ thẻ gốc.");
            }
            List<QuizAiClient.DistractorInput> list = new ArrayList<>();
            for (Flashcard c : deck.getCards()) {
                if (!Flashcard.KIND_VOCAB.equals(c.getKind()) || c.getTerm() == null || c.getTerm().isBlank()) continue;
                sent.put(c.getId(), new DistractorSnapshot(c.getTerm(), c.getReading()));
                list.add(new QuizAiClient.DistractorInput(c.getId(), c.getTerm(), c.getReading(),
                        QuizService.headline(c.getMeaning()), c.getLevel()));
            }
            return list;
        });
        if (inputs == null || inputs.isEmpty()) return new DistractorsResponse(0, 0, 0);

        Map<String, QuizAiClient.Distractors> byCard = new LinkedHashMap<>();
        try {
            for (QuizAiClient.Distractors d : quizAi.distractors(inputs)) {
                if (sent.containsKey(d.ref())) byCard.putIfAbsent(d.ref(), d);
            }
        } catch (AiServiceClient.AiServiceException e) {
            throw aiUnavailable(e);
        }

        return tx.execute(status -> {
            Deck deck = lockedWith(uid, deckId, Access.EDITOR);
            int updated = 0;
            int withLookalike = 0;
            int withHomophone = 0;
            for (Flashcard c : deck.getCards()) {
                QuizAiClient.Distractors d = byCard.get(c.getId());
                DistractorSnapshot before = sent.get(c.getId());
                if (d == null || before == null
                        || !Objects.equals(before.term(), c.getTerm()) || !Objects.equals(before.reading(), c.getReading())) {
                    continue;
                }
                c.setDistractors(d.toColumn());
                updated++;
                if (!d.kanjiLookalike().isEmpty()) withLookalike++;
                if (!d.homophones().isEmpty()) withHomophone++;
            }
            return new DistractorsResponse(updated, withLookalike, withHomophone);
        });
    }

    /**
     * Như các lời gọi ai-service khác (NlpService): ai-service tắt / lỗi -> 503. Người dùng không gửi tham số nào sang
     * ai-service nên 4xx của ai-service là lỗi phía server, cũng 503 với thông điệp chung; 401 / 403 (sai X-Internal-Key) không
     * bao giờ lộ ra vì frontend coi 401 là hết phiên. Còn lại giữ thông điệp tiếng Việt của AiServiceClient (không kết nối
     * được, quá giờ...).
     */
    private static ResponseStatusException aiUnavailable(AiServiceClient.AiServiceException e) {
        int status = e.status();
        String message = status >= 400 && status < 500
                ? "Dịch vụ AI tạm thời không khả dụng, vui lòng thử lại sau." : e.getMessage();
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, message);
    }

    // ---------- tiện ích ----------

    /** Bỏ thẻ thiếu thuật ngữ/nghĩa (dòng trống trong trình soạn). */
    private static List<DeckRequest.Card> complete(List<DeckRequest.Card> cards) {
        if (cards == null) return List.of();
        return cards.stream()
                .filter(c -> c != null && c.term() != null && !c.term().isBlank()
                        && c.meaning() != null && !c.meaning().isBlank())
                .toList();
    }

    private static Flashcard newCard(Deck deck, DeckRequest.Card c, int position) {
        Flashcard card = new Flashcard();
        card.setId(UUID.randomUUID().toString());
        card.setDeck(deck);
        card.setPosition(position);
        apply(card, c);
        return card;
    }

    /** B5.1 (LC-04): thuật ngữ / cách đọc lưu và so trùng sau khi chuẩn hoá NFKC (ｶﾀｶﾅ → カタカナ, chữ số full-width → ASCII) + trim. */
    static String normalizeTerm(String s) {
        if (s == null) return null;
        // Giữ dấu ngã toàn chiều rộng "～" (U+FF5E) của mẫu ngữ pháp (～ている): NFKC đổi nó thành "~" ASCII, mất dáng tiếng Nhật
        String n = Normalizer.normalize(s.replace('～', ''), Normalizer.Form.NFKC).replace('', '～').strip();
        return n.isEmpty() ? null : n;
    }

    /**
     * Thuật ngữ trùng (sau chuẩn hoá) với thẻ đang có hoặc với thẻ khác trong cùng lô → 409 {@code DUPLICATE_TERM} kèm thuật ngữ, để
     * giao diện hỏi "Vẫn thêm?" rồi gửi lại với allowDuplicate = true.
     */
    static void rejectDuplicates(Collection<String> existingTerms, List<DeckRequest.Card> incoming, boolean allowDuplicate) {
        if (allowDuplicate) return;
        Set<String> seen = new HashSet<>();
        for (String t : existingTerms) {
            String n = normalizeTerm(t);
            if (n != null) seen.add(n);
        }
        for (DeckRequest.Card c : incoming) {
            String n = normalizeTerm(c.term());
            if (n != null && !seen.add(n)) {
                throw new CodedStatusException(HttpStatus.CONFLICT, "DUPLICATE_TERM",
                        "Thuật ngữ «" + n + "» đã có trong bộ thẻ. Chọn \"Vẫn thêm\" nếu bạn muốn giữ thẻ trùng.");
            }
        }
    }

    private static void apply(Flashcard card, DeckRequest.Card c) {
        String term = normalizeTerm(c.term());
        String reading = normalizeTerm(c.reading());
        // Phương án nhiễu sinh theo term / reading cũ: đổi một trong hai thì bỏ, để quiz không hỏi chữ giống hình / từ đồng âm
        // của một từ khác (null = "chưa sinh", người dùng bấm sinh lại).
        if (!Objects.equals(term, card.getTerm()) || !Objects.equals(reading, card.getReading())) card.setDistractors(null);
        card.setTerm(term);
        card.setReading(reading);
        card.setMeaning(c.meaning().trim());
        // Metadata AI: client không gửi (null) = giữ nguyên giá trị đang có, không xoá
        if (c.level() != null) card.setLevel(c.level());
        if (c.kind() != null) card.setKind(c.kind());
        if (c.readingSegments() != null) card.setReadingSegments(c.readingSegments());
        if (c.hanViet() != null) card.setHanViet(c.hanViet().trim());
        // pos: null = giữ nguyên như metadata khác; chuỗi rỗng = xoá (người dùng sửa thẻ thành từ không còn là động từ)
        if (c.pos() != null) card.setPos(c.pos().isBlank() ? null : c.pos().trim());
    }

    private static final Pattern TITLE_LEVEL_PATTERN = Pattern.compile("(?i)(?:jlpt[\\s_\\-:]*)?\\b(n[1-5])\\b");

    /** Nhận diện cấp độ JLPT từ tiêu đề bộ thẻ (VD: "Từ vựng N3" -> "N3"). */
    public static String parseTitleLevel(String title) {
        if (title == null || title.isBlank()) return null;
        Matcher m = TITLE_LEVEL_PATTERN.matcher(title.trim());
        if (m.find()) {
            return m.group(1).toUpperCase();
        }
        return null;
    }

    /** Bỏ các chú thích loại từ như (V), (n), [adj], （動）... ở cuối hoặc đầu thuật ngữ để lấy từ tiếng Nhật cốt lõi. */
    public static String cleanTerm(String raw) {
        if (raw == null) return null;
        String s = raw.replaceAll("(?i)\\s*[\\(\\[（【][a-zA-Z0-9ぁ-ゖァ-ヺ一-龯\\s_\\-./]+[\\)\\]）】]", "").strip();
        return s.isEmpty() ? raw.strip() : s;
    }

    public SuggestLevelResponse suggestLevel(String title, List<String> terms) {
        return suggestLevel(title, terms, List.of());
    }

    /**
     * Gợi ý cấp độ JLPT cho bộ thẻ dựa trên phân tích từ vựng (tra cứu từ điển) và tiêu đề.
     */
    public SuggestLevelResponse suggestLevel(String title, List<String> terms, List<String> readings) {
        String titleLevel = parseTitleLevel(title);

        List<String> rawTerms = (terms == null ? List.<String>of() : terms);
        List<String> cleanTerms = new ArrayList<>();
        for (String t : rawTerms) {
            if (t != null && !t.isBlank()) {
                String c = cleanTerm(t);
                if (!c.isBlank()) cleanTerms.add(c);
            }
        }

        List<String> cleanReadings = (readings == null ? List.<String>of() : readings).stream()
                .filter(r -> r != null && !r.isBlank())
                .map(String::strip)
                .toList();

        Map<String, String> termLevels = dictionaryStore.findLevelsByTermsAndReadings(cleanTerms, cleanReadings);
        Map<String, Integer> breakdown = new LinkedHashMap<>();
        for (String lvl : List.of("N5", "N4", "N3", "N2", "N1")) {
            breakdown.put(lvl, 0);
        }

        for (String lvl : termLevels.values()) {
            if (breakdown.containsKey(lvl)) {
                breakdown.put(lvl, breakdown.get(lvl) + 1);
            }
        }

        int matchedCount = termLevels.size();
        int totalCount = Math.max(cleanTerms.size(), cleanReadings.size());

        // Tìm cấp độ có số từ vựng nhiều nhất
        String dominantLevel = null;
        int maxCount = 0;
        for (Map.Entry<String, Integer> entry : breakdown.entrySet()) {
            if (entry.getValue() > maxCount) {
                maxCount = entry.getValue();
                dominantLevel = entry.getKey();
            }
        }

        String suggestedLevel;
        String reason;

        if (matchedCount >= 2 && dominantLevel != null) {
            if (titleLevel != null && titleLevel.equalsIgnoreCase(dominantLevel)) {
                suggestedLevel = dominantLevel;
                reason = "Phát hiện " + maxCount + "/" + matchedCount + " từ vựng thuộc " + dominantLevel + " (khớp với tiêu đề).";
            } else if (titleLevel != null && breakdown.getOrDefault(titleLevel, 0) > 0 && breakdown.get(titleLevel) >= maxCount * 0.8) {
                suggestedLevel = titleLevel;
                reason = "Khớp tiêu đề " + titleLevel + " (có " + breakdown.get(titleLevel) + " từ vựng phù hợp).";
            } else if (titleLevel != null) {
                suggestedLevel = dominantLevel;
                reason = "Phát hiện " + maxCount + "/" + matchedCount + " từ vựng thuộc " + dominantLevel + " (dù tiêu đề có " + titleLevel + ").";
            } else {
                suggestedLevel = dominantLevel;
                reason = "Phát hiện " + maxCount + "/" + matchedCount + " từ vựng thuộc cấp độ " + dominantLevel + ".";
            }
        } else if (titleLevel != null) {
            suggestedLevel = titleLevel;
            reason = "Nhận diện cấp độ " + titleLevel + " từ tiêu đề bộ thẻ.";
        } else if (matchedCount == 1 && dominantLevel != null) {
            suggestedLevel = dominantLevel;
            reason = "Gợi ý " + dominantLevel + " dựa trên từ vựng tìm thấy trong từ điển.";
        } else {
            suggestedLevel = "N5";
            reason = "Chưa đủ dữ liệu từ vựng trong từ điển để xác định cấp độ (mặc định N5).";
        }

        return new SuggestLevelResponse(suggestedLevel, reason, breakdown, totalCount, matchedCount);
    }
}
