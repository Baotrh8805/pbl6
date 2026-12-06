-- Hỗ trợ chế độ ghép bộ thẻ tham chiếu (dùng chung thẻ & tiến độ SRS gốc qua bảng deck_card_refs)
ALTER TABLE decks
    ADD COLUMN IF NOT EXISTS deck_type varchar(16) NOT NULL DEFAULT 'STANDARD';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_decks_deck_type'
    ) THEN
        ALTER TABLE decks
            ADD CONSTRAINT chk_decks_deck_type CHECK (deck_type IN ('STANDARD', 'REFERENCE'));
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS deck_card_refs (
    deck_id        varchar(255) NOT NULL REFERENCES decks (id) ON DELETE CASCADE,
    card_id        varchar(255) NOT NULL REFERENCES flashcards (id) ON DELETE CASCADE,
    source_deck_id varchar(255) REFERENCES decks (id) ON DELETE SET NULL,
    position       integer      NOT NULL,
    PRIMARY KEY (deck_id, card_id)
);

CREATE INDEX IF NOT EXISTS idx_deck_card_refs_deck_pos ON deck_card_refs (deck_id, position);
CREATE INDEX IF NOT EXISTS idx_deck_card_refs_card     ON deck_card_refs (card_id);
