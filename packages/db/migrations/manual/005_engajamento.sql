-- 005 — Engajamento: cupons, sorteio, indicacao e videos (§4.4, §9, §10, §11, §12)

CREATE TABLE partners (
  id                 uuid PRIMARY KEY DEFAULT uuidv7(),
  name               text NOT NULL,
  cnpj_hash          bytea NOT NULL UNIQUE,
  cnpj_enc           bytea NOT NULL,
  site_url           text,
  logo_key           text,
  category           text NOT NULL,
  status             text NOT NULL DEFAULT 'pendente'
                       CHECK (status IN ('pendente','ativo','suspenso','encerrado')),
  contract_signed_at timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz
);

CREATE TABLE offers (
  id                 uuid PRIMARY KEY DEFAULT uuidv7(),
  partner_id         uuid NOT NULL REFERENCES partners(id),
  title              text NOT NULL,
  rules_md           text NOT NULL,
  discount_type      text NOT NULL CHECK (discount_type IN ('percentual','valor','brinde')),
  discount_value     integer NOT NULL DEFAULT 0,
  total_quota        integer,
  per_customer_quota integer NOT NULL DEFAULT 1 CHECK (per_customer_quota > 0),
  starts_at          timestamptz NOT NULL,
  ends_at            timestamptz NOT NULL,
  status             text NOT NULL DEFAULT 'rascunho'
                       CHECK (status IN ('rascunho','publicada','pausada','encerrada')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

-- code_hmac e nao o codigo: quem le o banco nao consegue usar o cupom do cliente.
CREATE TABLE coupons (
  id                       uuid PRIMARY KEY DEFAULT uuidv7(),
  offer_id                 uuid NOT NULL REFERENCES offers(id),
  customer_id              uuid NOT NULL REFERENCES customers(id),
  code_hmac                bytea NOT NULL UNIQUE,
  issued_at                timestamptz NOT NULL DEFAULT now(),
  expires_at               timestamptz NOT NULL,
  redeemed_at              timestamptz,
  redeemed_by_partner_user text,
  UNIQUE (offer_id, customer_id)
);

CREATE TABLE raffles (
  id                   uuid PRIMARY KEY DEFAULT uuidv7(),
  title                text NOT NULL,
  rules_md             text NOT NULL,
  prize_description    text NOT NULL,
  eligibility_ref      text NOT NULL,
  seed_commit_hash     bytea,          -- commit publicado ANTES do sorteio
  commit_published_at  timestamptz,
  draw_at              timestamptz NOT NULL,
  external_entropy_ref text,           -- resultado da Loteria Federal da data
  status               text NOT NULL DEFAULT 'rascunho'
                         CHECK (status IN ('rascunho','comprometido','aberto','sorteado','cancelado')),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE raffles IS
  'Travado por feature flag ate existir autorizacao legal previa (§9.3 do plano).';

CREATE TABLE raffle_snapshots (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  raffle_id       uuid NOT NULL REFERENCES raffles(id),
  taken_at        timestamptz NOT NULL DEFAULT now(),
  entries_count   integer NOT NULL,
  snapshot_sha256 bytea NOT NULL,
  file_key        text NOT NULL
);

-- Bilhete por CONTRATO, nao por instalacao. app_install_id so comprova "app ativo".
CREATE TABLE raffle_entries (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  raffle_id      uuid NOT NULL REFERENCES raffles(id),
  contract_id    uuid NOT NULL REFERENCES contracts(id),
  app_install_id uuid REFERENCES app_installs(id),
  ticket_number  bigint NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (raffle_id, contract_id),
  UNIQUE (raffle_id, ticket_number)
);

CREATE TABLE raffle_results (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  raffle_id     uuid NOT NULL REFERENCES raffles(id),
  position      smallint NOT NULL DEFAULT 1,
  ticket_number bigint NOT NULL,
  contract_id   uuid NOT NULL REFERENCES contracts(id),
  seed_revealed text NOT NULL,
  proof         jsonb NOT NULL,
  verified_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (raffle_id, position)
);

-- Guardamos o hash do documento do indicado, nunca o documento: a pessoa indicada
-- ainda nao e cliente e nao consentiu com nada.
CREATE TABLE referrals (
  id                    uuid PRIMARY KEY DEFAULT uuidv7(),
  referrer_customer_id  uuid NOT NULL REFERENCES customers(id),
  referred_doc_hash     bytea,
  code                  text NOT NULL UNIQUE,
  status                text NOT NULL DEFAULT 'enviado'
                          CHECK (status IN ('enviado','cadastrado','convertido','expirado','recusado')),
  converted_contract_id uuid REFERENCES contracts(id),
  reward_status         text NOT NULL DEFAULT 'pendente'
                          CHECK (reward_status IN ('pendente','aprovado','creditado','negado')),
  reward_amount_cents   integer NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referrer_customer_id, referred_doc_hash)
);

CREATE TABLE videos (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  title           text NOT NULL,
  description     text,
  hls_key         text NOT NULL,
  thumb_key       text,
  duration_s      integer NOT NULL CHECK (duration_s > 0),
  required_status text NOT NULL DEFAULT 'ativo',
  published_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE video_views (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  video_id       uuid NOT NULL REFERENCES videos(id),
  customer_id    uuid NOT NULL REFERENCES customers(id),
  app_install_id uuid REFERENCES app_installs(id),
  watched_s      integer NOT NULL DEFAULT 0,
  at             timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER partners_updated_at  BEFORE UPDATE ON partners  FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
CREATE TRIGGER offers_updated_at    BEFORE UPDATE ON offers    FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
CREATE TRIGGER raffles_updated_at   BEFORE UPDATE ON raffles   FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
CREATE TRIGGER referrals_updated_at BEFORE UPDATE ON referrals FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
CREATE TRIGGER videos_updated_at    BEFORE UPDATE ON videos    FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
