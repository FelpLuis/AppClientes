-- Desfaz a 024.

DROP INDEX IF EXISTS tickets_opa_atendimento;
DROP INDEX IF EXISTS tickets_opa_contato;
ALTER TABLE tickets
  DROP COLUMN IF EXISTS opa_atendimento_id,
  DROP COLUMN IF EXISTS opa_user,
  DROP COLUMN IF EXISTS opa_contato_id;
