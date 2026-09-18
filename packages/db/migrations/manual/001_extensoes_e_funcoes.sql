-- 001 — Extensoes e funcoes de base
-- Por que SQL manual e nao Prisma: uuidv7(), particionamento, RLS e triggers de
-- imutabilidade nao existem no DSL do Prisma. Ver packages/db/README.md.

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_bytes, digest
CREATE EXTENSION IF NOT EXISTS vector;     -- pgvector (usado a partir da sessao 6)
CREATE EXTENSION IF NOT EXISTS btree_gin;

-- PostgreSQL 16 nao traz uuidv7() (chegou no 18). Implementamos conforme a RFC 9562:
-- 48 bits de timestamp em milissegundos + 74 bits aleatorios. A parte de tempo vem
-- primeiro, entao a PK e ordenavel no tempo e o indice B-tree so cresce a direita —
-- e o motivo de nao usarmos uuid v4 como PK.
CREATE OR REPLACE FUNCTION uuidv7() RETURNS uuid
LANGUAGE plpgsql VOLATILE PARALLEL SAFE AS $$
DECLARE
  v bytea;
BEGIN
  v := substring(int8send((extract(epoch FROM clock_timestamp()) * 1000)::bigint) FROM 3 FOR 6)
       || gen_random_bytes(10);
  v := set_byte(v, 6, (get_byte(v, 6) & 15) | 112);   -- versao 7 no nibble alto do byte 6
  v := set_byte(v, 8, (get_byte(v, 8) & 63) | 128);   -- variante RFC 4122 no byte 8
  RETURN encode(v, 'hex')::uuid;
END $$;

COMMENT ON FUNCTION uuidv7() IS
  'UUID v7 (RFC 9562). Substituir por uuidv7() nativo ao migrar para PostgreSQL 18.';

-- updated_at sem depender da aplicacao lembrar.
CREATE OR REPLACE FUNCTION tocar_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
