-- Desfaz a 022.

ALTER TABLE tickets DROP COLUMN IF EXISTS device_diagnostic;
