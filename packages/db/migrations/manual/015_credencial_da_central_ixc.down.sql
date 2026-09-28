-- Desfaz a 015. O indice sai antes das colunas.

GRANT UPDATE ON customers TO updown_app;

DROP INDEX IF EXISTS customers_central_login;

ALTER TABLE customers
  DROP COLUMN IF EXISTS central_login,
  DROP COLUMN IF EXISTS central_password_hash,
  DROP COLUMN IF EXISTS central_synced_at;
