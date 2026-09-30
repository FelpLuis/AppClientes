-- 021 — Aviso de campanha na aba de notificações do celular (30/09/2026)
--
-- Campanha publicada vira notificação push para todos os aparelhos com o app, no
-- instante em que entra no ar (na hora, ou no começo agendado). `notified_at` é o que
-- impede o segundo aviso: tirar do ar e publicar de novo, ou mudar o título depois,
-- não pode mandar a mesma campanha duas vezes para 8 mil celulares.

ALTER TABLE campaigns ADD COLUMN notified_at timestamptz;

COMMENT ON COLUMN campaigns.notified_at IS 'Quando o aviso push da campanha saiu. Preenchido uma vez só, pelo worker de notificações.';
