-- Desfaz a 023.

ALTER TABLE tickets DROP COLUMN IF EXISTS device_connection;
