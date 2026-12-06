package com.pbl6.flashcard.service;

import com.pbl6.flashcard.dto.deck.DeckRequest;
import com.pbl6.flashcard.dto.deck.DeckResponse;
import com.pbl6.flashcard.dto.extraction.ExtractionRequests.CreateDecks;
import com.pbl6.flashcard.dto.extraction.ExtractionRequests.PlannedDeck;
import com.pbl6.flashcard.model.ExtractionItem;
import com.pbl6.flashcard.model.ExtractionJob;
import com.pbl6.flashcard.repository.ExtractionJobRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ExtractionDeckPlanTest {
    @Test
    void newExtractionSelectsEveryItemEvenWhenOcrWasUncertain() throws Exception {
        var item = new com.fasterxml.jackson.databind.ObjectMapper().readValue("""
                {"kind":"vocab","term":"本","meaningVi":"sách","suspect":true}
                """, com.pbl6.flashcard.dto.extraction.AiDtos.Item.class);
        assertTrue(ExtractionWorker.toEntity(UUID.randomUUID(), item, 1).isSelected());
    }

    @Test
    void validatesNestedCardsAndReadsBothNewAndLegacyRequestShapes() throws Exception {
        var json = new com.fasterxml.jackson.databind.ObjectMapper();
        var request = json.readValue("""
                {"decks":[{"title":"Bộ 1","level":"N3","cards":[{"term":"本","meaning":" "}]}]}
                """, CreateDecks.class);
        try (var factory = jakarta.validation.Validation.buildDefaultValidatorFactory()) {
            assertFalse(factory.getValidator().validate(request).isEmpty(), "Blank definitions must be rejected");
            var valid = new CreateDecks(null, List.of(new PlannedDeck("Bộ 1", null, "N3",
                    List.of(new DeckRequest.Card(null, "本", "ほん", "sách")))));
            assertTrue(factory.getValidator().validate(valid).isEmpty());
        }
        assertNull(json.readValue("{\"vocab\":{\"title\":\"Old\",\"level\":\"N3\"}}", CreateDecks.class).decks());
    }

    @Test
    void createsReviewedGroupsInOrderAndLinksEveryDeckToJob() {
        var jobs = mock(ExtractionJobRepository.class);
        var deckService = mock(DeckService.class);
        var job = new ExtractionJob();
        var id = UUID.randomUUID();
        job.setStatus(ExtractionJob.DONE);
        job.setSourceName("Book.pdf");
        job.setDeckIds(List.of("existing"));
        when(jobs.findByIdAndUserId(id, 7L)).thenReturn(Optional.of(job));
        when(deckService.create(eq(7L), any())).thenAnswer(inv -> {
            DeckRequest req = inv.getArgument(1);
            return new DeckResponse(req.title(), req.title(), req.level(), null, 7L, null,
                    "owner", "private", "goi", List.of(), null, null);
        });
        var service = new ExtractionService(jobs, null, null, deckService, null, null, null,
                mock(PlatformTransactionManager.class), null);
        var first = new PlannedDeck(" Bộ 1 ", null, "N3", List.of(new DeckRequest.Card("old-id", "学校", "がっこう", "trường học")));
        var second = new PlannedDeck("Bộ 2", null, "N3", List.of(new DeckRequest.Card(null, "本", "ほん", "sách đã sửa")));
        var result = service.createDecks(7L, id, new CreateDecks(null, List.of(first, second)));
        var requests = ArgumentCaptor.forClass(DeckRequest.class);
        verify(deckService, times(2)).create(eq(7L), requests.capture());
        assertEquals(List.of("Bộ 1", "Bộ 2"), result.stream().map(DeckResponse::title).toList());
        assertEquals("学校", requests.getAllValues().get(0).cards().get(0).term());
        assertEquals("sách đã sửa", requests.getAllValues().get(1).cards().get(0).meaning());
        assertNull(requests.getAllValues().get(0).cards().get(0).id());
        assertEquals(List.of("existing", "Bộ 1", "Bộ 2"), job.getDeckIds());
        var grammar = new PlannedDeck("Unsupported", null, "N3", List.of(
                new DeckRequest.Card(null, "ながら", null, "vừa… vừa…", "N3", "grammar", null, null)));
        assertThrows(ResponseStatusException.class, () -> service.createDecks(7L, id, new CreateDecks(null, List.of(grammar))));
        job.setStatus(ExtractionJob.RUNNING);
        assertThrows(ResponseStatusException.class,
                () -> service.createDecks(7L, id, new CreateDecks(null, List.of(first))));
        verifyNoMoreInteractions(deckService);
    }

    @Test
    void missingDefinitionsAreExcludedWhileEnglishFallbackRemainsUsable() {
        var item = new ExtractionItem();
        assertFalse(ExtractionService.hasMeaning(item));
        item.setMeaningVi("   ");
        item.setMeaningEn("\n");
        assertFalse(ExtractionService.hasMeaning(item));
        item.setMeaningEn("book");
        assertTrue(ExtractionService.hasMeaning(item));
        assertEquals("book", ExtractionService.toCard(item).meaning());
        item.setMeaningVi("sách");
        assertEquals("sách", ExtractionService.toCard(item).meaning());
    }
}
