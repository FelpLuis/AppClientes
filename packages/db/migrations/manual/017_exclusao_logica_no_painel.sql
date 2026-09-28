-- 017 — O administrador exclui pelo painel (24/09/2026)
--
-- Pedido do negocio: o administrador inclui, edita e EXCLUI tudo o que o painel
-- mostra, papeis de acesso inclusive. Decisao registrada: excluir tira da tela e do
-- app, mas a linha fica no banco.
--
-- Por que nao DELETE: `updown_app` nao tem DELETE em tabela nenhuma (010), e cada uma
-- destas linhas e citada por outra coisa que precisa continuar legivel — o cupom
-- emitido aponta para a oferta, o bilhete para o sorteio, o elo da auditoria para o
-- papel que autorizou a acao. Apagar faria a historia dizer "Desconhecido".
--
-- `partners` e `staff_users` ja tinham a coluna desde a 002/005.

ALTER TABLE roles         ADD COLUMN deleted_at timestamptz;
ALTER TABLE videos        ADD COLUMN deleted_at timestamptz;
ALTER TABLE offers        ADD COLUMN deleted_at timestamptz;
ALTER TABLE partner_users ADD COLUMN deleted_at timestamptz;
ALTER TABLE raffles       ADD COLUMN deleted_at timestamptz;
ALTER TABLE referrals     ADD COLUMN deleted_at timestamptz;

COMMENT ON COLUMN roles.deleted_at IS
  'Excluido pelo painel. A chave continua reservada: o audit_log cita o papel pela chave.';
COMMENT ON COLUMN raffles.deleted_at IS
  'Excluido pelo painel. Some do app e do console; a pagina publica de verificacao continua respondendo.';
