-- 008 — Historico temporal das tabelas criticas (§5.2)
-- Responde "qual era o status do contrato no dia 12?" sem reprocessar o log.

CREATE OR REPLACE FUNCTION registrar_historico() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE tabela text := TG_ARGV[0];
BEGIN
  EXECUTE format('UPDATE %I SET valid_to = now() WHERE entity_id = $1 AND valid_to IS NULL', tabela)
    USING NEW.id;
  EXECUTE format('INSERT INTO %I (entity_id, data, valid_from) VALUES ($1, $2, now())', tabela)
    USING NEW.id, to_jsonb(NEW);
  RETURN NULL;
END $$;

CREATE TABLE contracts_history (
  id         bigserial PRIMARY KEY,
  entity_id  uuid NOT NULL,
  data       jsonb NOT NULL,
  valid_from timestamptz NOT NULL,
  valid_to   timestamptz
);
CREATE INDEX ON contracts_history (entity_id, valid_from DESC);

CREATE TABLE tickets_history (
  id         bigserial PRIMARY KEY,
  entity_id  uuid NOT NULL,
  data       jsonb NOT NULL,
  valid_from timestamptz NOT NULL,
  valid_to   timestamptz
);
CREATE INDEX ON tickets_history (entity_id, valid_from DESC);

CREATE TABLE offers_history (
  id         bigserial PRIMARY KEY,
  entity_id  uuid NOT NULL,
  data       jsonb NOT NULL,
  valid_from timestamptz NOT NULL,
  valid_to   timestamptz
);
CREATE INDEX ON offers_history (entity_id, valid_from DESC);

CREATE TABLE raffles_history (
  id         bigserial PRIMARY KEY,
  entity_id  uuid NOT NULL,
  data       jsonb NOT NULL,
  valid_from timestamptz NOT NULL,
  valid_to   timestamptz
);
CREATE INDEX ON raffles_history (entity_id, valid_from DESC);

CREATE TRIGGER contracts_historico AFTER INSERT OR UPDATE ON contracts
  FOR EACH ROW EXECUTE FUNCTION registrar_historico('contracts_history');
CREATE TRIGGER tickets_historico AFTER INSERT OR UPDATE ON tickets
  FOR EACH ROW EXECUTE FUNCTION registrar_historico('tickets_history');
CREATE TRIGGER offers_historico AFTER INSERT OR UPDATE ON offers
  FOR EACH ROW EXECUTE FUNCTION registrar_historico('offers_history');
CREATE TRIGGER raffles_historico AFTER INSERT OR UPDATE ON raffles
  FOR EACH ROW EXECUTE FUNCTION registrar_historico('raffles_history');
