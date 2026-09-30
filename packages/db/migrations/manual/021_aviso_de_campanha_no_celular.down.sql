-- Desfaz a 021.

ALTER TABLE campaigns DROP COLUMN IF EXISTS notified_at;
