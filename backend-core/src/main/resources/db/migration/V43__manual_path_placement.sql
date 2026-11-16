ALTER TABLE learning_paths ADD COLUMN IF NOT EXISTS manual_layout boolean NOT NULL DEFAULT false;
ALTER TABLE extraction_items ADD COLUMN IF NOT EXISTS scheduled_day integer;
ALTER TABLE extraction_items DROP CONSTRAINT IF EXISTS extraction_item_scheduled_day_range;
ALTER TABLE extraction_items ADD CONSTRAINT extraction_item_scheduled_day_range CHECK (scheduled_day BETWEEN 1 AND 365);

