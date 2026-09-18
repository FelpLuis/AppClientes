-- Desliga a RLS de todas as tabelas que 010_rls.sql ligou.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT schemaname, tablename, policyname FROM pg_policies
           WHERE schemaname = 'public' AND policyname LIKE '%_rls'
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
    EXECUTE format('ALTER TABLE %I.%I DISABLE ROW LEVEL SECURITY', r.schemaname, r.tablename);
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS app_ligar_rls_por_contrato(text);
DROP FUNCTION IF EXISTS app_ligar_rls(text, text);
DROP FUNCTION IF EXISTS app_is_staff();
DROP FUNCTION IF EXISTS app_customer_id();
-- O papel updown_app fica: pode ter concessoes em outros bancos.
