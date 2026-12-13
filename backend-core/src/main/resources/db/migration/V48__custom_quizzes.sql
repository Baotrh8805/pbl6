-- Bảng định nghĩa bài kiểm tra riêng (gom từ 1 hoặc nhiều bộ thẻ, tái sử dụng & chia sẻ)
CREATE TABLE IF NOT EXISTS custom_quizzes (
    id                  uuid           PRIMARY KEY,
    owner_id            bigint         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title               varchar(200)   NOT NULL,
    description         varchar(1000),
    level               varchar(10)    NOT NULL DEFAULT 'N5',
    question_count      integer        NOT NULL DEFAULT 20,
    time_limit_seconds  integer,
    question_types      jsonb          NOT NULL DEFAULT '["meaning"]'::jsonb,
    generation_mode     varchar(16)    NOT NULL DEFAULT 'DYNAMIC',
    fixed_questions     jsonb,
    shuffle_questions   boolean        NOT NULL DEFAULT true,
    shuffle_options     boolean        NOT NULL DEFAULT true,
    share_token         varchar(64)    UNIQUE,
    share_password_hash varchar(255),
    created_at          timestamptz(6) NOT NULL DEFAULT now(),
    updated_at          timestamptz(6) NOT NULL DEFAULT now()
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_custom_quizzes_gen_mode'
    ) THEN
        ALTER TABLE custom_quizzes
            ADD CONSTRAINT chk_custom_quizzes_gen_mode CHECK (generation_mode IN ('DYNAMIC', 'FIXED'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_custom_quizzes_owner ON custom_quizzes (owner_id, updated_at DESC);

-- Các bộ thẻ nguồn gắn với một bài kiểm tra riêng
CREATE TABLE IF NOT EXISTS custom_quiz_decks (
    quiz_id  uuid         NOT NULL REFERENCES custom_quizzes (id) ON DELETE CASCADE,
    deck_id  varchar(255) NOT NULL REFERENCES decks (id) ON DELETE CASCADE,
    position integer      NOT NULL DEFAULT 1,
    PRIMARY KEY (quiz_id, deck_id)
);

CREATE INDEX IF NOT EXISTS idx_custom_quiz_decks_deck ON custom_quiz_decks (deck_id);

-- Quyền truy cập bài kiểm tra được chia sẻ (qua link /q/:token hoặc mời trực tiếp theo email)
CREATE TABLE IF NOT EXISTS custom_quiz_shares (
    quiz_id    uuid           NOT NULL REFERENCES custom_quizzes (id) ON DELETE CASCADE,
    user_id    bigint         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    PRIMARY KEY (quiz_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_custom_quiz_shares_user ON custom_quiz_shares (user_id, created_at DESC);

-- Mở rộng quiz_attempts để dùng chung engine làm bài cho cả bộ thẻ đơn (deck_id) lẫn bài kiểm tra riêng (custom_quiz_id)
ALTER TABLE quiz_attempts ALTER COLUMN deck_id DROP NOT NULL;

ALTER TABLE quiz_attempts
    ADD COLUMN IF NOT EXISTS custom_quiz_id uuid REFERENCES custom_quizzes (id) ON DELETE CASCADE;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_quiz_attempts_target'
    ) THEN
        ALTER TABLE quiz_attempts
            ADD CONSTRAINT chk_quiz_attempts_target
            CHECK ((deck_id IS NOT NULL AND custom_quiz_id IS NULL)
                OR (deck_id IS NULL AND custom_quiz_id IS NOT NULL));
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_quiz_attempts_one_open_custom
    ON quiz_attempts (user_id, custom_quiz_id)
    WHERE submitted_at IS NULL AND custom_quiz_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_custom_quiz ON quiz_attempts (custom_quiz_id);

-- Mở rộng quiz_results để lưu lịch sử cho bài kiểm tra riêng kèm thời gian làm bài thực tế (duration_seconds)
ALTER TABLE quiz_results ALTER COLUMN deck_id DROP NOT NULL;

ALTER TABLE quiz_results
    ADD COLUMN IF NOT EXISTS custom_quiz_id uuid REFERENCES custom_quizzes (id) ON DELETE CASCADE;

ALTER TABLE quiz_results
    ADD COLUMN IF NOT EXISTS duration_seconds integer;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_quiz_results_target'
    ) THEN
        ALTER TABLE quiz_results
            ADD CONSTRAINT chk_quiz_results_target
            CHECK ((deck_id IS NOT NULL AND custom_quiz_id IS NULL)
                OR (deck_id IS NULL AND custom_quiz_id IS NOT NULL));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_quiz_results_custom_quiz ON quiz_results (custom_quiz_id, created_at DESC);
