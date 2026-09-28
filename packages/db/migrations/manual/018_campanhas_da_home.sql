-- 018 — Campanhas da home do app (25/09/2026)
--
-- Pedido do negocio: um cartao "Campanhas ativas" na home, com sorteios em andamento,
-- campanhas de marketing e alertas de manutencao. Quem alimenta e o painel web, e
-- cada campanha e uma IMAGEM que o administrador sobe — a arte vem pronta do
-- marketing, o app so mostra.
--
-- Nao e dado do assinante: nao tem `customer_id` e todo cliente ve as mesmas
-- campanhas. Por isso fica fora da RLS (010), como `videos` e `plans`.
--
-- A imagem mora no armazenamento (MinIO), em `campanhas/<id>/imagem.<ext>`. A coluna
-- guarda so a chave; o app recebe URL assinada de leitura.

CREATE TABLE campaigns (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  kind          text NOT NULL CHECK (kind IN ('sorteio', 'marketing', 'manutencao')),
  title         text NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  subtitle      text CHECK (subtitle IS NULL OR length(subtitle) <= 200),
  image_key     text,
  -- O que o toque na imagem faz. `link` abre no navegador do sistema, nunca WebView.
  action        text NOT NULL DEFAULT 'nenhuma'
                CHECK (action IN ('nenhuma', 'sorteio', 'clube', 'link')),
  link_url      text CHECK (link_url IS NULL OR link_url ~ '^https://'),
  starts_at     timestamptz NOT NULL DEFAULT now(),
  ends_at       timestamptz,
  ordem         smallint NOT NULL DEFAULT 1 CHECK (ordem BETWEEN 1 AND 999),
  published_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  CONSTRAINT campaigns_periodo CHECK (ends_at IS NULL OR ends_at > starts_at),
  CONSTRAINT campaigns_link CHECK (action <> 'link' OR link_url IS NOT NULL),
  -- Publicada sem imagem e um cartao vazio na home de todo mundo.
  CONSTRAINT campaigns_publicada_com_imagem CHECK (published_at IS NULL OR image_key IS NOT NULL)
);

-- A consulta da home: publicadas, nao excluidas, dentro do periodo, por ordem.
CREATE INDEX campaigns_vitrine ON campaigns (ordem, starts_at)
  WHERE published_at IS NOT NULL AND deleted_at IS NULL;

COMMENT ON TABLE campaigns IS
  'Cartao "Campanhas ativas" da home do app: sorteio, marketing ou manutencao, com imagem enviada pelo painel.';
COMMENT ON COLUMN campaigns.deleted_at IS
  'Excluida pelo painel. Some da home e do painel; a linha fica para o audit_log continuar legivel.';

-- 010 da permissoes por DEFAULT PRIVILEGES, mas so para tabelas criadas pelo mesmo
-- dono depois dela. Explicito aqui para nao depender de quem rodou a migration.
GRANT SELECT, INSERT, UPDATE ON campaigns TO updown_app;
