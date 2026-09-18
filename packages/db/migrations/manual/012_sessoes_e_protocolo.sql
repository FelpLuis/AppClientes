-- 012 — Sessoes de autenticacao e numeracao de protocolo (§6.1 do plano)

-- Refresh token rotativo com deteccao de reuso.
--
-- Guardamos o sha256 do token, nunca o token: quem ler o banco nao consegue se passar
-- pelo cliente. `family_id` liga toda a corrente de rotacoes de um mesmo login — se um
-- token ja rotacionado reaparecer, foi copiado, e a familia inteira cai de uma vez.
CREATE TABLE auth_sessions (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  customer_id    uuid NOT NULL REFERENCES customers(id),
  app_install_id uuid NOT NULL REFERENCES app_installs(id),
  family_id      uuid NOT NULL,
  token_hash     bytea NOT NULL UNIQUE,
  parent_id      uuid REFERENCES auth_sessions(id),
  issued_at      timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  used_at        timestamptz,
  revoked_at     timestamptz,
  revoked_reason text,
  ip             inet,
  user_agent     text,
  CHECK (expires_at > issued_at)
);

CREATE INDEX auth_sessions_familia ON auth_sessions (family_id) WHERE revoked_at IS NULL;
CREATE INDEX auth_sessions_cliente ON auth_sessions (customer_id, issued_at DESC);
CREATE INDEX auth_sessions_expiradas ON auth_sessions (expires_at) WHERE revoked_at IS NULL;

COMMENT ON COLUMN auth_sessions.token_hash IS
  'sha256 do refresh token. O token em claro so existe no aparelho do cliente.';

-- ---------------------------------------------------------------- protocolo
-- Formato AAAAMMDD-NNNNNN, reiniciando a contagem todo dia.
--
-- Nao usamos SEQUENCE: sequence nao reinicia sozinha, e reiniciar a cada virada de dia
-- abriria justamente a corrida que queremos evitar. O UPSERT com RETURNING e atomico —
-- duas transacoes simultaneas pegam numeros diferentes porque a segunda espera o lock
-- da linha do dia.
CREATE TABLE protocol_counters (
  dia    date PRIMARY KEY,
  ultimo bigint NOT NULL
);

CREATE OR REPLACE FUNCTION proximo_protocolo(momento timestamptz DEFAULT now())
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  dia_local date;
  n         bigint;
BEGIN
  -- O protocolo e lido por gente no Brasil: o dia e o de Sao Paulo, nao o UTC.
  dia_local := (momento AT TIME ZONE 'America/Sao_Paulo')::date;

  INSERT INTO protocol_counters (dia, ultimo) VALUES (dia_local, 1)
  ON CONFLICT (dia) DO UPDATE SET ultimo = protocol_counters.ultimo + 1
  RETURNING ultimo INTO n;

  RETURN to_char(dia_local, 'YYYYMMDD') || '-' || lpad(n::text, 6, '0');
END $$;

COMMENT ON FUNCTION proximo_protocolo(timestamptz) IS
  'Protocolo AAAAMMDD-NNNNNN com contagem diaria. Atomico: o UPSERT trava a linha do dia.';

-- ---------------------------------------------------------------- RLS
-- O fluxo de login roda em contexto 'system' (ainda nao existe cliente identificado),
-- entao a politica nao atrapalha o refresh. Ela serve para a tela de "sessoes ativas":
-- em contexto de cliente, so as sessoes dele aparecem.
SELECT app_ligar_rls('auth_sessions');

-- protocol_counters nao tem dado de assinante: e so um contador.
GRANT SELECT, INSERT, UPDATE ON protocol_counters TO updown_app;
