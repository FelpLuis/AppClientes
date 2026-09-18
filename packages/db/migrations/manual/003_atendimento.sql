-- 003 — Atendimento: chamados, mensagens particionadas e midia (§4.2)

CREATE TABLE tickets (
  id                uuid PRIMARY KEY DEFAULT uuidv7(),
  protocol          text NOT NULL UNIQUE,          -- AAAAMMDD-NNNNNN, exibido ao cliente
  customer_id       uuid NOT NULL REFERENCES customers(id),
  contract_id       uuid REFERENCES contracts(id),
  channel           text NOT NULL CHECK (channel IN
                      ('vendas','indicacoes','suporte','financeiro','sac','cancelamento')),
  subtype           text,                          -- elogio | sugestao | insatisfacao (SAC)
  subject           text,
  priority          smallint NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 5),
  status            text NOT NULL DEFAULT 'aberto'
                      CHECK (status IN ('aberto','em_atendimento','aguardando_cliente','fechado')),
  assigned_to       uuid REFERENCES staff_users(id),
  sla_due_at        timestamptz,
  first_response_at timestamptz,
  opened_at         timestamptz NOT NULL DEFAULT now(),
  closed_at         timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER tickets_updated_at BEFORE UPDATE ON tickets
  FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();

-- Particionada por mes: com ~30 mil assinantes sao ~2 M linhas/ano. A particao
-- deixa o VACUUM barato e transforma o expurgo de retencao em DROP PARTITION
-- (instantaneo) em vez de DELETE (que trava a tabela).
-- A PK precisa conter a chave de particao — dai (id, created_at).
CREATE TABLE messages (
  id            uuid NOT NULL DEFAULT uuidv7(),
  ticket_id     uuid NOT NULL REFERENCES tickets(id),
  sender_kind   text NOT NULL CHECK (sender_kind IN ('customer','staff','ai','system')),
  sender_id     uuid,
  kind          text NOT NULL DEFAULT 'texto'
                  CHECK (kind IN ('texto','midia','sistema','cartao_acao')),
  body          text,
  metadata      jsonb NOT NULL DEFAULT '{}',
  client_msg_id text,                    -- idempotencia do envio pelo app
  created_at    timestamptz NOT NULL DEFAULT now(),
  read_at       timestamptz,
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE media_objects (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  message_id      uuid,
  customer_id     uuid REFERENCES customers(id),
  bucket_key      text NOT NULL,
  thumb_key       text,
  mime            text NOT NULL,
  size_bytes      bigint NOT NULL CHECK (size_bytes > 0),
  sha256          bytea NOT NULL UNIQUE,     -- deduplicacao
  scan_status     text NOT NULL DEFAULT 'pending'
                    CHECK (scan_status IN ('pending','clean','infected')),
  exif_stripped_at timestamptz,
  retention_until  date NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE media_objects IS
  'Midia so fica visivel com scan_status = clean e EXIF removido (§6.4).';

-- ---------------------------------------------------------------- particionamento
CREATE OR REPLACE FUNCTION criar_particao_mensagens(mes date) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  inicio date := date_trunc('month', mes)::date;
  fim    date := (date_trunc('month', mes) + interval '1 month')::date;
  nome   text := format('messages_%s', to_char(inicio, 'YYYY_MM'));
BEGIN
  IF to_regclass(nome) IS NOT NULL THEN
    RETURN nome || ' (ja existia)';
  END IF;
  EXECUTE format(
    'CREATE TABLE %I PARTITION OF messages FOR VALUES FROM (%L) TO (%L)',
    nome, inicio, fim);
  RETURN nome || ' (criada)';
END $$;

-- Job de criacao antecipada: roda todo dia, so cria o que falta.
-- Se um dia esta funcao nao rodar, o INSERT em messages falha com
-- "no partition of relation found" — barulhento de proposito, nunca silencioso.
CREATE OR REPLACE FUNCTION garantir_particoes_mensagens(meses_a_frente integer DEFAULT 12)
RETURNS TABLE (particao text)
LANGUAGE plpgsql AS $$
DECLARE i integer;
BEGIN
  FOR i IN 0..meses_a_frente LOOP
    particao := criar_particao_mensagens((date_trunc('month', now()) + (i || ' month')::interval)::date);
    RETURN NEXT;
  END LOOP;
END $$;

-- Mes corrente + 12 a frente, mais os 3 anteriores para caber seed historico.
SELECT criar_particao_mensagens((date_trunc('month', now()) - (i || ' month')::interval)::date)
  FROM generate_series(1, 3) AS i;
SELECT * FROM garantir_particoes_mensagens(12);
