DROP FUNCTION IF EXISTS audit_log_travar();
CREATE OR REPLACE FUNCTION audit_log_travar() RETURNS void
LANGUAGE sql AS $$
  SELECT pg_advisory_xact_lock(hashtext('audit_log'));
$$;
