-- 011 — audit_log_travar() passa a devolver boolean
--
-- O client do Prisma nao sabe desserializar coluna do tipo `void`, entao a funcao
-- de trava, chamada por appendAudit() via $queryRawUnsafe, precisa devolver algo.
-- Trocar o tipo de retorno exige DROP: nao da para ALTER.

DROP FUNCTION IF EXISTS audit_log_travar();

CREATE OR REPLACE FUNCTION audit_log_travar() RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('audit_log'));
  RETURN true;
END $$;

COMMENT ON FUNCTION audit_log_travar() IS
  'Serializa os appends concorrentes na cadeia. Sem ela, duas transacoes leem o mesmo prev_hash e a cadeia bifurca.';
