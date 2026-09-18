-- 010 — Row Level Security (§6.2, invariante 6)
--
-- Duas barreiras, nao uma. O guard do NestJS filtra por customer_id; a RLS garante
-- que, se um dia alguem esquecer o WHERE, o banco ainda nao devolve dado de outro
-- cliente. Por isso a API NAO conecta como dona do banco: o dono ignora politica.
--
-- ${APP_DB_PASSWORD} e substituido pelo runner a partir do ambiente. Nenhuma senha
-- fica neste arquivo (invariante 7).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'updown_app') THEN
    CREATE ROLE updown_app LOGIN PASSWORD '${APP_DB_PASSWORD}';
  ELSE
    ALTER ROLE updown_app LOGIN PASSWORD '${APP_DB_PASSWORD}';
  END IF;
END $$;

GRANT CONNECT ON DATABASE updown TO updown_app;
GRANT USAGE ON SCHEMA public TO updown_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO updown_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO updown_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO updown_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO updown_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO updown_app;

-- audit_log so aceita INSERT, nem para a aplicacao (§5.1).
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM updown_app;

-- ---------------------------------------------------------------- contexto
-- Quem e o solicitante da transacao corrente. A API faz
-- SET LOCAL app.customer_id = '...' no inicio de cada requisicao.
CREATE OR REPLACE FUNCTION app_customer_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.customer_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_is_staff() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('app.actor_kind', true), ''), 'anonimo')
         IN ('staff', 'system');
$$;

-- Sem contexto definido, app_customer_id() e NULL e a comparacao vira NULL:
-- a politica nega por padrao. Negar por omissao, nunca liberar por omissao.
CREATE OR REPLACE FUNCTION app_ligar_rls(tabela text, coluna text DEFAULT 'customer_id')
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tabela);
  EXECUTE format('DROP POLICY IF EXISTS %I ON %I', tabela || '_rls', tabela);
  EXECUTE format(
    'CREATE POLICY %I ON %I FOR ALL TO updown_app
       USING (app_is_staff() OR %I = app_customer_id())
       WITH CHECK (app_is_staff() OR %I = app_customer_id())',
    tabela || '_rls', tabela, coluna, coluna);
END $$;

SELECT app_ligar_rls('customers', 'id');
SELECT app_ligar_rls('contracts');
SELECT app_ligar_rls('app_installs');
SELECT app_ligar_rls('tickets');
SELECT app_ligar_rls('media_objects');
SELECT app_ligar_rls('coupons');
SELECT app_ligar_rls('referrals', 'referrer_customer_id');
SELECT app_ligar_rls('video_views');
SELECT app_ligar_rls('consents');
SELECT app_ligar_rls('ai_interactions');

-- Tabelas ligadas ao cliente por contrato, nao por coluna direta.
CREATE OR REPLACE FUNCTION app_ligar_rls_por_contrato(tabela text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tabela);
  EXECUTE format('DROP POLICY IF EXISTS %I ON %I', tabela || '_rls', tabela);
  EXECUTE format(
    'CREATE POLICY %I ON %I FOR ALL TO updown_app
       USING (app_is_staff() OR EXISTS (
         SELECT 1 FROM contracts c WHERE c.id = %I.contract_id AND c.customer_id = app_customer_id()))
       WITH CHECK (app_is_staff() OR EXISTS (
         SELECT 1 FROM contracts c WHERE c.id = %I.contract_id AND c.customer_id = app_customer_id()))',
    tabela || '_rls', tabela, tabela, tabela);
END $$;

SELECT app_ligar_rls_por_contrato('device_actions');
SELECT app_ligar_rls_por_contrato('trust_releases');
SELECT app_ligar_rls_por_contrato('raffle_entries');

-- messages chega ao cliente pelo chamado. A politica na tabela particionada vale
-- para todas as particoes, inclusive as que o job criar no ano que vem.
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS messages_rls ON messages;
CREATE POLICY messages_rls ON messages FOR ALL TO updown_app
  USING (app_is_staff() OR EXISTS (
    SELECT 1 FROM tickets t WHERE t.id = messages.ticket_id AND t.customer_id = app_customer_id()))
  WITH CHECK (app_is_staff() OR EXISTS (
    SELECT 1 FROM tickets t WHERE t.id = messages.ticket_id AND t.customer_id = app_customer_id()));
