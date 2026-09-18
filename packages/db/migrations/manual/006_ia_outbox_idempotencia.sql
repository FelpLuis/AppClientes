-- 006 — IA, outbox transacional e idempotencia (§8, invariantes 3 e 4)

CREATE TABLE ai_interactions (
  id                    uuid PRIMARY KEY DEFAULT uuidv7(),
  ticket_id             uuid REFERENCES tickets(id),
  customer_id           uuid REFERENCES customers(id),
  model                 text NOT NULL,
  intent                text,
  prompt_tokens         integer NOT NULL DEFAULT 0,
  completion_tokens     integer NOT NULL DEFAULT 0,
  cost_brl              numeric(10,4) NOT NULL DEFAULT 0,
  latency_ms            integer,
  tool_calls            jsonb NOT NULL DEFAULT '[]',
  suggested_action      text,
  confirmed_by_customer boolean NOT NULL DEFAULT false,
  request_id            uuid,
  created_at            timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN ai_interactions.confirmed_by_customer IS
  'Invariante 8: a IA sugere, o cliente confirma. Acao de rede so executa com true.';

-- Outbox transacional: a chamada externa (IXC, GenieACS, LLM) nunca acontece dentro
-- do ciclo de request (invariante 4). O caso de uso grava aqui na mesma transacao
-- do negocio e um worker publica na fila depois.
CREATE TABLE outbox (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  topic           text NOT NULL,
  payload         jsonb NOT NULL,
  idempotency_key text UNIQUE,
  request_id      uuid,
  available_at    timestamptz NOT NULL DEFAULT now(),
  attempts        smallint NOT NULL DEFAULT 0,
  locked_at       timestamptz,
  processed_at    timestamptz,
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Idempotencia generica de escrita HTTP (invariante 3). A resposta fica guardada
-- para que a repeticao devolva o MESMO corpo, e nao um 409 que o app nao sabe tratar.
CREATE TABLE idempotency_keys (
  key             text PRIMARY KEY,
  actor_kind      text NOT NULL,
  actor_id        uuid,
  route           text NOT NULL,
  request_hash    bytea NOT NULL,
  response_status smallint,
  response_body   jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
