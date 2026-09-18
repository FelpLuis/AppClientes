-- 007 — Log de auditoria encadeado, append-only (§5.1, invariante 1)

CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_kind  text NOT NULL CHECK (actor_kind IN ('customer','staff','ai','system')),
  actor_id    uuid,
  action      text NOT NULL,          -- trust_release.grant, wifi.change, raffle.draw...
  entity      text NOT NULL,
  entity_id   uuid,
  before      jsonb,
  after       jsonb,
  ip          inet,
  user_agent  text,
  request_id  uuid NOT NULL,
  prev_hash   bytea NOT NULL,
  hash        bytea NOT NULL UNIQUE   -- sha256(prev_hash || payload canonico)
);

CREATE INDEX audit_log_entity      ON audit_log (entity, entity_id, id DESC);
CREATE INDEX audit_log_actor       ON audit_log (actor_kind, actor_id, id DESC);
CREATE INDEX audit_log_action      ON audit_log (action, occurred_at DESC);
CREATE INDEX audit_log_request     ON audit_log (request_id);
CREATE INDEX audit_log_occurred_at ON audit_log USING brin (occurred_at);

-- REVOKE segura quem conecta pela aplicacao...
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM PUBLIC;

-- ...mas o DONO da tabela ignora GRANT. Para que "UPDATE audit_log" seja recusado
-- inclusive para quem tem acesso administrativo ao banco, a garantia real e um
-- gatilho. Sem isso a cadeia de hash seria conferivel mas nao protegida.
CREATE OR REPLACE FUNCTION audit_log_apenas_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log e append-only: % recusado', TG_OP
    USING ERRCODE = 'insufficient_privilege',
          HINT = 'Registre um novo evento de correcao; a cadeia de hash nao admite reescrita.';
END $$;

CREATE TRIGGER audit_log_imutavel
  BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_apenas_insert();

-- Trava de serializacao dos appends. Sem ela, dois INSERT concorrentes leem o mesmo
-- prev_hash e a cadeia bifurca. E advisory de transacao: solta sozinha no COMMIT.
CREATE OR REPLACE FUNCTION audit_log_travar() RETURNS void
LANGUAGE sql AS $$
  SELECT pg_advisory_xact_lock(hashtext('audit_log'));
$$;

-- Ultimo elo da cadeia. Genesis = 32 bytes zerados.
CREATE OR REPLACE FUNCTION audit_log_ultimo_hash() RETURNS bytea
LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1),
                  '\x0000000000000000000000000000000000000000000000000000000000000000'::bytea);
$$;
