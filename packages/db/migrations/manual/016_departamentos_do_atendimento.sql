-- 016 — Departamento do atendente (§6.2, invariante 6)
--
-- Ate aqui o papel respondia "o que esta pessoa pode fazer" e nada respondia "com
-- quem". Quem tinha `ticket.read` lia a fila inteira: o atendente de vendas abria a
-- conversa de cobranca de qualquer assinante, e o de suporte lia o pedido de
-- cancelamento que a retencao ainda estava trabalhando. Nao e desconfianca da pessoa
-- — e minimizacao (§6.3): nao se oferece o dado que o trabalho nao pede.
--
-- O departamento e o CANAL do chamado (`tickets.channel`), o mesmo vocabulario dos
-- seis botoes da home do app. Nao criamos tabela de departamento ao lado: dois nomes
-- para a mesma coisa divergem no dia em que alguem cadastrar "Cobranca" e o canal
-- continuar `financeiro`.
--
-- A coluna nasce com '{*}' para que TODA conta existente continue enxergando o que
-- enxergava. Restringir alguem passa a ser uma escolha explicita de quem administra,
-- nao um efeito colateral de rodar migration.

ALTER TABLE roles
  ADD COLUMN channels text[] NOT NULL DEFAULT '{*}';

-- O mesmo vocabulario do CHECK de tickets.channel (003), mais o coringa. Sem isto,
-- um papel com o departamento 'suportte' nao autorizaria nada e ninguem descobriria
-- o porque — o erro apareceria como "fila vazia".
ALTER TABLE roles
  ADD CONSTRAINT roles_channels_validos CHECK (
    channels <@ ARRAY['*','vendas','indicacoes','suporte','financeiro','sac','cancelamento']::text[]
  );

COMMENT ON COLUMN roles.channels IS
  'Departamentos (tickets.channel) que o papel atende. {*} atende a todos; {} a nenhum.';

-- Atribuicao inicial dos papeis que o seed cria.
--
-- TODO(negocio): esta divisao e sugestao, e precisa do aval da Operacao. O que foi
-- assumido: retencao (cancelamento) e a voz da diretoria (sac) sobem para o
-- supervisor, porque sao as conversas em que a resposta errada custa o contrato;
-- indicacoes fica com vendas, que ja tem `referral.convert`.
UPDATE roles SET channels = '{*}'                      WHERE key = 'admin';
UPDATE roles SET channels = '{*}'                      WHERE key = 'supervisor';
UPDATE roles SET channels = '{suporte}'                WHERE key = 'suporte';
UPDATE roles SET channels = '{financeiro}'             WHERE key = 'financeiro';
UPDATE roles SET channels = '{vendas,indicacoes}'      WHERE key = 'vendas';

-- ------------------------------------------------------- contexto da requisicao
--
-- A aplicacao passa a fazer `SET LOCAL app.staff_channels = 'suporte,financeiro'` no
-- inicio de cada transacao, do mesmo jeito que ja faz com app.customer_id. Esta e a
-- segunda barreira da invariante 6: o dia em que alguem esquecer o WHERE da fila, o
-- banco ainda nao devolve o chamado do departamento alheio.

CREATE OR REPLACE FUNCTION app_staff_canais() RETURNS text[]
LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    string_to_array(nullif(current_setting('app.staff_channels', true), ''), ','),
    '{}'::text[]);
$$;

/*
 * O ator enxerga chamado deste canal?
 *
 * 'system' passa direto: o worker do outbox e a sincronizacao com o IXC nao tem papel
 * nem departamento, e travar os dois aqui quebraria o envio de conversa por e-mail
 * sem nenhum ganho de privacidade — eles nao tem tela.
 *
 * Fora isso, escopo vazio nega tudo. E deliberado: o token antigo, emitido antes
 * desta migration, nao carrega departamento nenhum e por isso nao abre fila. Quem
 * estava com a aba aberta entra de novo e recebe o escopo do proprio papel. O
 * contrario — vazio valendo por "todos" — seria liberar por omissao, que e o erro que
 * a 010 se deu ao trabalho de nao cometer.
 */
CREATE OR REPLACE FUNCTION app_atende_canal(canal text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('app.actor_kind', true), ''), 'anonimo') = 'system'
      OR '*'  = ANY (app_staff_canais())
      OR canal = ANY (app_staff_canais());
$$;

-- ------------------------------------------------------------------ politicas
--
-- Reescreve a politica que a 010 criou para tickets. O lado do cliente nao muda: ele
-- continua vendo o que e dele, por customer_id. O que muda e o lado do atendente, que
-- deixa de ser "e staff, entao ve tudo".
DROP POLICY IF EXISTS tickets_rls ON tickets;
CREATE POLICY tickets_rls ON tickets FOR ALL TO updown_app
  USING (
    (app_is_staff() AND app_atende_canal(channel))
    OR customer_id = app_customer_id()
  )
  WITH CHECK (
    (app_is_staff() AND app_atende_canal(channel))
    OR customer_id = app_customer_id()
  );

-- messages chega pelo chamado, e o atendente para de ter atalho: antes a politica
-- liberava `app_is_staff()` sem nem olhar o ticket, o que deixava a conversa inteira
-- legivel por quem tivesse o id. Agora as duas pontas passam pelo mesmo EXISTS.
DROP POLICY IF EXISTS messages_rls ON messages;
CREATE POLICY messages_rls ON messages FOR ALL TO updown_app
  USING (EXISTS (
    SELECT 1 FROM tickets t
     WHERE t.id = messages.ticket_id
       AND ((app_is_staff() AND app_atende_canal(t.channel))
            OR t.customer_id = app_customer_id())))
  WITH CHECK (EXISTS (
    SELECT 1 FROM tickets t
     WHERE t.id = messages.ticket_id
       AND ((app_is_staff() AND app_atende_canal(t.channel))
            OR t.customer_id = app_customer_id())));

-- A fila agora filtra por canal antes de ordenar. Sem este indice, o atendente de um
-- departamento so faria o PostgreSQL varrer a fila de todos para descartar quase tudo.
CREATE INDEX IF NOT EXISTS tickets_fila_por_canal
  ON tickets (channel, priority, opened_at)
  WHERE status <> 'fechado';
