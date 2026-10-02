-- 023 — Conexão atual do celular no chamado (01/10/2026)
--
-- Com a conversa de um chamado de suporte aberta, o app relê a cada 20 s se o
-- celular está no Wi-Fi (e em qual rede) ou nos dados móveis (e em qual operadora),
-- onde ele está e, no Wi-Fi, a velocidade (teste curto).
-- Fica à parte do `device_diagnostic` (022), que é o retrato da abertura: esta coluna
-- é sobrescrita a cada leitura. `encaminhadaEm` dentro do JSON marca a última ida ao
-- NOC (a cada leitura, com piso de 15 s).
-- O formato é o `conexaoAtualDoAparelho` de packages/contracts/src/velocidade.ts.

ALTER TABLE tickets ADD COLUMN device_connection jsonb;

COMMENT ON COLUMN tickets.device_connection IS 'Última leitura do celular (Wi-Fi/rede ou dados móveis/operadora, local e, no Wi-Fi, velocidade), repetida a cada 20 s pelo app com a conversa aberta.';
