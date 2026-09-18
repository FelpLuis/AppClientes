-- 002 — Nucleo: identidade, contrato e consentimento (§4.1 do plano de acao)

CREATE TABLE plans (
  id                  uuid PRIMARY KEY DEFAULT uuidv7(),
  ixc_plan_id         bigint UNIQUE,
  name                text NOT NULL,
  speed_down_mbps     integer NOT NULL,
  speed_up_mbps       integer NOT NULL,
  monthly_price_cents integer NOT NULL CHECK (monthly_price_cents >= 0),
  status              text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','descontinuado')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz
);

-- doc_hash e doc_enc sao separados de proposito (invariante 5 do CLAUDE.md):
-- doc_hash = HMAC-SHA256(documento, pepper) -> permite buscar sem decifrar;
-- doc_enc  = AES-256-GCM(documento, chave)  -> permite exibir ao atendente.
-- Quem vazar a chave nao refaz o hash; quem vazar o pepper nao le o documento.
CREATE TABLE customers (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  ixc_id      bigint UNIQUE,
  doc_type    text NOT NULL CHECK (doc_type IN ('CPF','CNPJ')),
  doc_hash    bytea NOT NULL UNIQUE,
  doc_enc     bytea NOT NULL,
  name        text NOT NULL,
  email_enc   bytea,
  phone_enc   bytea,
  address_enc bytea,
  is_business boolean GENERATED ALWAYS AS (doc_type = 'CNPJ') STORED,
  synced_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
COMMENT ON COLUMN customers.doc_enc IS 'AES-256-GCM. Nunca sai daqui em claro para log ou erro.';

CREATE TABLE contracts (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  customer_id     uuid NOT NULL REFERENCES customers(id),
  ixc_contract_id bigint UNIQUE,
  plan_id         uuid REFERENCES plans(id),
  status          text NOT NULL DEFAULT 'ativo'
                    CHECK (status IN ('ativo','bloqueado','suspenso','cancelado')),
  is_delinquent   boolean NOT NULL DEFAULT false,
  days_overdue    integer NOT NULL DEFAULT 0 CHECK (days_overdue >= 0),
  address_enc     bytea,
  activated_at    timestamptz,
  synced_at       timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);

-- "todo app tem id": ESTE id e o identificador do app. A unicidade por
-- (customer_id, device_hash) e o antifraude do sorteio — sem ela o cliente
-- instala em 10 aparelhos e multiplica as chances.
CREATE TABLE app_installs (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  customer_id   uuid NOT NULL REFERENCES customers(id),
  platform      text NOT NULL CHECK (platform IN ('android','ios','web')),
  push_token    text,
  app_version   text NOT NULL,
  device_hash   bytea NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at    timestamptz,
  UNIQUE (customer_id, device_hash)
);
COMMENT ON COLUMN app_installs.device_hash IS 'Hash de atributos do aparelho. Nunca o IMEI.';

CREATE TABLE roles (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  key         text NOT NULL UNIQUE,
  name        text NOT NULL,
  permissions text[] NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff_users (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  role_id        uuid NOT NULL REFERENCES roles(id),
  email          text NOT NULL UNIQUE,
  name           text NOT NULL,
  password_hash  text NOT NULL,              -- Argon2id
  mfa_secret_enc bytea,                      -- TOTP, cifrado em repouso
  mfa_enabled    boolean NOT NULL DEFAULT false,
  status         text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','suspenso')),
  last_login_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz
);

-- Consentimento versionado (§6.3): guarda QUAL texto o cliente aceitou, nao so o "sim".
CREATE TABLE consents (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  customer_id  uuid NOT NULL REFERENCES customers(id),
  kind         text NOT NULL CHECK (kind IN ('marketing','sorteio','midia','privacidade')),
  granted      boolean NOT NULL,
  text_version text NOT NULL,
  source       text NOT NULL,                -- app | console | importacao
  ip           inet,
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER plans_updated_at      BEFORE UPDATE ON plans       FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
CREATE TRIGGER customers_updated_at  BEFORE UPDATE ON customers   FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
CREATE TRIGGER contracts_updated_at  BEFORE UPDATE ON contracts   FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
CREATE TRIGGER roles_updated_at      BEFORE UPDATE ON roles       FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
CREATE TRIGGER staff_users_updated_at BEFORE UPDATE ON staff_users FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();
