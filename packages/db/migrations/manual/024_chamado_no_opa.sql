-- 024 — Chamado do app no Webchat do Opa!Suite (03/10/2026)
--
-- O servidor entra no Webchat como o visitante daquele chamado e manda as mensagens
-- do cliente; a resposta do atendente volta pela "API de envio de mensagens" (rota
-- integracoes/opa/mensagens). Estas colunas ligam as duas pontas:
--   opa_contato_id     — `id_user._id` do contato que o chamado virou no Opa. É por ele
--                        que a resposta acha o chamado (não muda entre atendimentos).
--   opa_user           — identidade do visitante no socket, para reconectar como ele.
--   opa_atendimento_id — atendimento aberto lá agora (muda se o Opa encerrar e o
--                        cliente escrever de novo).

ALTER TABLE tickets
  ADD COLUMN opa_contato_id text,
  ADD COLUMN opa_user text,
  ADD COLUMN opa_atendimento_id text;

CREATE INDEX tickets_opa_contato ON tickets (opa_contato_id) WHERE opa_contato_id IS NOT NULL;
CREATE INDEX tickets_opa_atendimento ON tickets (opa_atendimento_id) WHERE opa_atendimento_id IS NOT NULL;
