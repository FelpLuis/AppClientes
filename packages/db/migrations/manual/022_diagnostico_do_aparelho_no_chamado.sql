-- 022 — Diagnóstico do aparelho no chamado (01/10/2026)
--
-- Ao abrir um chamado de suporte, o app mede a conexão do celular (velocidade contra
-- o nosso servidor, Wi-Fi ou dados móveis com o nome da rede ou da operadora, e a
-- localização) e manda uma vez. Fica no próprio chamado, e não numa tabela à parte:
-- é um retrato daquele atendimento, herda a RLS de `tickets` e some junto com ele.
-- O formato é o `diagnosticoDoAparelho` de packages/contracts/src/velocidade.ts.

ALTER TABLE tickets ADD COLUMN device_diagnostic jsonb;

COMMENT ON COLUMN tickets.device_diagnostic IS 'Diagnóstico do celular ao abrir o chamado (velocidade, rede, operadora, localização). Escrito uma vez pelo app; vai para o chat do NOC na sincronização.';
