-- ====================================================================
-- V46: Bổ sung lưu trữ câu hỏi tùy chỉnh & tự soạn thủ công cho Classroom Quiz
-- ====================================================================

ALTER TABLE classroom_quizzes
    ADD COLUMN IF NOT EXISTS source_type VARCHAR(20) DEFAULT 'DECK',
    ADD COLUMN IF NOT EXISTS questions_json JSONB DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS shuffle_options BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS shuffle_questions BOOLEAN DEFAULT true;
