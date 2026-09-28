-- Desfaz a 016. As politicas voltam a ser as da 010 (atendente ve a fila inteira)
-- ANTES de a coluna sair, porque elas nao dependem dela — mas as funcoes sim, e uma
-- politica orfa de funcao deixaria a tabela inacessivel ate o proximo deploy.

DROP POLICY IF EXISTS tickets_rls ON tickets;
CREATE POLICY tickets_rls ON tickets FOR ALL TO updown_app
  USING (app_is_staff() OR customer_id = app_customer_id())
  WITH CHECK (app_is_staff() OR customer_id = app_customer_id());

DROP POLICY IF EXISTS messages_rls ON messages;
CREATE POLICY messages_rls ON messages FOR ALL TO updown_app
  USING (app_is_staff() OR EXISTS (
    SELECT 1 FROM tickets t WHERE t.id = messages.ticket_id AND t.customer_id = app_customer_id()))
  WITH CHECK (app_is_staff() OR EXISTS (
    SELECT 1 FROM tickets t WHERE t.id = messages.ticket_id AND t.customer_id = app_customer_id()));

DROP INDEX IF EXISTS tickets_fila_por_canal;

DROP FUNCTION IF EXISTS app_atende_canal(text);
DROP FUNCTION IF EXISTS app_staff_canais();

ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_channels_validos;
ALTER TABLE roles DROP COLUMN IF EXISTS channels;
