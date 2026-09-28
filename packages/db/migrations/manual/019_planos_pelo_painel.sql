-- 019 — Planos editaveis pelo painel (28/09/2026)
--
-- Pedido do negocio: a vitrine de planos do app tem que bater com o site
-- (updowntelecom.com.br/planos), e quem muda preco e o Comercial, pelo console —
-- nao um deploy. Ate aqui as frases de venda do cartao ficavam escritas na API.
--
-- `plans` continua fora da RLS (010): nao e dado do assinante, todo cliente ve a
-- mesma vitrine.

ALTER TABLE plans
  -- Linha curta embaixo do nome ("Wi-Fi na casa toda com 3 roteadores").
  ADD COLUMN subtitle   text CHECK (subtitle IS NULL OR length(subtitle) <= 120),
  -- As frases com check no cartao. Vazio: o cartao mostra so velocidade e preco.
  ADD COLUMN highlights text[] NOT NULL DEFAULT '{}'
             CHECK (cardinality(highlights) <= 8),
  -- Ordem na vitrine. Empate desempata pela velocidade.
  ADD COLUMN ordem      smallint NOT NULL DEFAULT 1 CHECK (ordem BETWEEN 1 AND 999);

ALTER TABLE plans ADD CONSTRAINT plans_nome CHECK (length(name) BETWEEN 3 AND 60);
ALTER TABLE plans ADD CONSTRAINT plans_velocidade CHECK (speed_down_mbps > 0 AND speed_up_mbps > 0);

COMMENT ON COLUMN plans.highlights IS 'Frases de venda do cartao do plano no app, escritas pelo Comercial no console.';
COMMENT ON COLUMN plans.deleted_at IS 'Excluido pelo painel. Some da vitrine; contratos antigos continuam apontando para a linha.';

GRANT SELECT, INSERT, UPDATE ON plans TO updown_app;
