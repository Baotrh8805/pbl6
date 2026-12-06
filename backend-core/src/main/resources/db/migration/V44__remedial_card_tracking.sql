CREATE TABLE IF NOT EXISTS remedial_card_links (
    card_id varchar(255) PRIMARY KEY REFERENCES flashcards(id) ON DELETE CASCADE,
    root_card_id varchar(255) NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
    path_id uuid NOT NULL REFERENCES learning_paths(id) ON DELETE CASCADE,
    assigned_at timestamptz(6) NOT NULL DEFAULT now(),
    transferred_at timestamptz(6),
    CHECK (card_id <> root_card_id)
);
CREATE INDEX IF NOT EXISTS idx_remedial_links_root ON remedial_card_links(root_card_id);
CREATE INDEX IF NOT EXISTS idx_remedial_links_path ON remedial_card_links(path_id);

-- Existing remedial copies: restore lineage only when spelling, reading and meaning identify one original owned card.
WITH candidates AS (
    SELECT copy.id AS card_id,source.id AS root_card_id,p.id AS path_id,p.activated_at,
           count(*) OVER (PARTITION BY copy.id) AS matches
    FROM learning_paths p
    JOIN learning_path_chapters chapter ON chapter.path_id=p.id
    JOIN flashcards copy ON copy.deck_id=chapter.deck_id
    JOIN flashcards source ON source.term=copy.term AND source.meaning=copy.meaning
        AND COALESCE(source.reading,'')=COALESCE(copy.reading,'') AND source.id<>copy.id
    JOIN decks d ON d.id=source.deck_id AND d.owner_id=p.user_id
    WHERE p.source_type='remedial' AND NOT EXISTS (
        SELECT 1 FROM learning_path_chapters other_ch JOIN learning_paths other_path ON other_path.id=other_ch.path_id
        WHERE other_ch.deck_id=source.deck_id AND other_path.source_type='remedial'
    )
)
INSERT INTO remedial_card_links(card_id,root_card_id,path_id,assigned_at)
SELECT card_id,root_card_id,path_id,COALESCE(activated_at,now()) FROM candidates WHERE matches=1
ON CONFLICT (card_id) DO NOTHING;
