-- Alinha a vitrine do app com https://www.updowntelecom.com.br/planos (28/09/2026).
-- Roda uma vez, depois da migration 019, num banco que ja tinha os planos de demo.
-- Os contratos continuam apontando para as mesmas linhas. Dali em diante, quem muda
-- plano e preco e o Comercial, no console (Planos e precos).
--
-- TODO(negocio): o site nao informa a subida; ficou metade da descida.

BEGIN;
UPDATE plans SET name='Plano Plus',  speed_down_mbps=600,  speed_up_mbps=300, monthly_price_cents=9990,  ordem=1 WHERE name='UpDown 300 Mega' AND deleted_at IS NULL;
UPDATE plans SET name='Plano Prime', speed_down_mbps=850,  speed_up_mbps=425, monthly_price_cents=11990, ordem=2 WHERE name='UpDown 500 Mega' AND deleted_at IS NULL;
UPDATE plans SET name='Plano Turbo', speed_down_mbps=1000, speed_up_mbps=500, monthly_price_cents=13990, ordem=3 WHERE name='UpDown 700 Mega' AND deleted_at IS NULL;
INSERT INTO plans (name, subtitle, speed_down_mbps, speed_up_mbps, monthly_price_cents, ordem)
  SELECT 'Wi-Fi Casa Toda', 'Wi-Fi na casa toda com 3 roteadores', 1000, 500, 15990, 4
  WHERE NOT EXISTS (SELECT 1 FROM plans WHERE name='Wi-Fi Casa Toda' AND deleted_at IS NULL);
UPDATE plans SET highlights = ARRAY['Wi-Fi 6 de alta performance','100% fibra óptica','Instalação rápida','Suporte especializado todos os dias']
  WHERE name IN ('Plano Plus','Plano Prime','Plano Turbo','Wi-Fi Casa Toda') AND deleted_at IS NULL AND highlights = '{}';
COMMIT;
