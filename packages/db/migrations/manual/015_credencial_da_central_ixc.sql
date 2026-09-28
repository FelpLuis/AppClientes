-- 015 — Credencial da Central do Assinante, espelhada do IXC (§4.5)
--
-- O assinante passa a entrar no app com o MESMO login e a MESMA senha da Central do
-- Assinante do IXC. Duas colunas novas em customers:
--
--   central_login          o identificador do IXC (por padrao o CPF/CNPJ so com digitos)
--   central_password_hash  Argon2id da senha
--
-- Duas decisoes que valem explicar, porque sao o contrario do obvio:
--
-- 1. A senha e COPIA, nao consulta. A invariante 4 proibe chamar o IXC dentro do ciclo
--    de request, e login e o request mais sincrono que existe. Entao a sincronizacao
--    com o IXC traz a credencial para ca (como ja traz nome, endereco e plano) e a
--    conferencia acontece no Postgres. Se o IXC cair, o assinante continua entrando.
--
-- 2. Guardamos HASH, nunca a senha. O IXC guarda a senha de um jeito que nao
--    controlamos; aqui ela vira Argon2id na sincronizacao e o valor em claro nunca
--    toca disco nosso. `central_login` fica em claro de proposito: e a chave de busca
--    do login, e ele ja e o documento, que tem hash proprio (`doc_hash`) para o resto.

ALTER TABLE customers
  ADD COLUMN central_login         text,
  ADD COLUMN central_password_hash text,
  ADD COLUMN central_synced_at     timestamptz;

-- Login unico entre assinantes ativos. Indice parcial: cliente removido (soft delete)
-- nao pode segurar o login de quem entrar depois no lugar dele.
CREATE UNIQUE INDEX customers_central_login ON customers (central_login)
  WHERE central_login IS NOT NULL AND deleted_at IS NULL;

COMMENT ON COLUMN customers.central_login IS
  'Login da Central do Assinante no IXC. Copia da sincronizacao, nao fonte da verdade.';
COMMENT ON COLUMN customers.central_password_hash IS
  'Argon2id da senha da Central. A senha em claro nunca e persistida nem logada.';
COMMENT ON COLUMN customers.central_synced_at IS
  'Quando a credencial veio do IXC pela ultima vez.';

-- O papel restrito LE a credencial para autenticar, e nao escreve nenhuma coluna de
-- customers: quem escreve e a sincronizacao com o IXC, que roda como dono. O GRANT da
-- 010 era de tabela inteira, e revogar so as colunas novas nao teria efeito nenhum
-- (privilegio de tabela nao se divide por coluna) — por isso o UPDATE sai inteiro.
-- Hoje a aplicacao nao atualiza customers em lugar nenhum; se um dia precisar, o
-- GRANT volta coluna a coluna, sem a credencial no meio.
REVOKE UPDATE ON customers FROM updown_app;
