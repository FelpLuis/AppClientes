-- 004 — Autoatendimento e acoes sensiveis (§4.3)

CREATE TABLE device_actions (
  id               uuid PRIMARY KEY DEFAULT uuidv7(),
  contract_id      uuid NOT NULL REFERENCES contracts(id),
  action           text NOT NULL CHECK (action IN ('reboot','wifi_password','wifi_ssid','diagnostico')),
  requested_by     text NOT NULL CHECK (requested_by IN ('customer','staff','ai')),
  actor_id         uuid NOT NULL,
  idempotency_key  text NOT NULL UNIQUE,      -- invariante 3: duplo toque nao duplica acao
  status           text NOT NULL DEFAULT 'queued'
                     CHECK (status IN ('queued','running','done','failed','timeout')),
  genieacs_task_id text,
  payload_hash     bytea,                     -- NUNCA a senha em claro (invariante 2)
  result           jsonb,
  error_message    text,
  request_id       uuid,
  requested_at     timestamptz NOT NULL DEFAULT now(),
  finished_at      timestamptz
);
COMMENT ON COLUMN device_actions.payload_hash IS
  'sha256 do payload. Prova que houve troca de senha, nao qual foi a senha.';

CREATE TABLE trust_releases (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  contract_id uuid NOT NULL REFERENCES contracts(id),
  granted_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  granted_by  text NOT NULL CHECK (granted_by IN ('customer_self','staff')),
  actor_id    uuid NOT NULL,
  ixc_response jsonb NOT NULL DEFAULT '{}',
  reason      text,
  revoked_at  timestamptz,
  CHECK (expires_at > granted_at)
);

-- Uma liberacao ativa por contrato. O predicado usa now(), que nao e IMMUTABLE,
-- entao o indice parcial so pode filtrar por revoked_at; a janela de 48 h e
-- conferida pela regra de negocio (e testada) na sessao 4.
CREATE UNIQUE INDEX trust_releases_uma_ativa
  ON trust_releases (contract_id) WHERE revoked_at IS NULL;
