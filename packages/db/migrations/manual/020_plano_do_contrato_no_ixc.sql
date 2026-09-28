-- 020 — Nome do plano como esta no contrato do IXC (28/09/2026)
--
-- A home mostra o plano do assinante. `plan_id` aponta para a vitrine do app, que o
-- Comercial edita e que nao tem os nomes antigos nem os planos empresariais — e a
-- sincronizacao nunca preencheu. O nome que vale para o cliente e o do contrato
-- (`cliente_contrato.contrato` no IXC), gravado aqui pelo `ixc:sincronizar`.

ALTER TABLE contracts
  ADD COLUMN ixc_plan_name text CHECK (ixc_plan_name IS NULL OR length(ixc_plan_name) <= 200);

COMMENT ON COLUMN contracts.ixc_plan_name IS 'Nome do plano como cadastrado no contrato do IXC (cliente_contrato.contrato). Espelho, escrito so pela sincronizacao.';
