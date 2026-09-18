ALTER TABLE media_objects DROP COLUMN IF EXISTS rejection_reason;
ALTER TABLE media_objects DROP CONSTRAINT IF EXISTS media_objects_scan_status_check;
ALTER TABLE media_objects ADD CONSTRAINT media_objects_scan_status_check
  CHECK (scan_status IN ('pending', 'clean', 'infected'));
DROP INDEX IF EXISTS media_objects_sha256;
ALTER TABLE media_objects ADD CONSTRAINT media_objects_sha256_key UNIQUE (sha256);
