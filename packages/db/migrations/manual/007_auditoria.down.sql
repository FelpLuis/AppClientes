DROP TRIGGER IF EXISTS audit_log_imutavel ON audit_log;
DROP FUNCTION IF EXISTS audit_log_apenas_insert();
DROP FUNCTION IF EXISTS audit_log_ultimo_hash();
DROP FUNCTION IF EXISTS audit_log_travar();
DROP TABLE IF EXISTS audit_log;
