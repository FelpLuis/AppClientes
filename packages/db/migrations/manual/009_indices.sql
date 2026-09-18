-- 009 — Indices parciais e BRIN (§4.2, §14.2)
-- Indice parcial em vez de total: a fila do atendente so olha chamado nao fechado.
-- Um indice sobre 2 M linhas para responder sobre 200 e desperdicio de RAM.

CREATE INDEX tickets_fila ON tickets (status, priority, opened_at)
  WHERE status <> 'fechado';
CREATE INDEX tickets_cliente ON tickets (customer_id, opened_at DESC);
CREATE INDEX tickets_atendente ON tickets (assigned_to, status)
  WHERE assigned_to IS NOT NULL AND status <> 'fechado';
CREATE INDEX tickets_sla ON tickets (sla_due_at)
  WHERE status <> 'fechado' AND sla_due_at IS NOT NULL;

-- Criados na tabela particionada: o PostgreSQL propaga para toda particao,
-- inclusive as criadas depois pelo job.
CREATE INDEX messages_ticket ON messages (ticket_id, created_at DESC);
CREATE INDEX messages_created_brin ON messages USING brin (created_at);
CREATE INDEX messages_nao_lidas ON messages (ticket_id) WHERE read_at IS NULL;

CREATE INDEX customers_nome ON customers (name) WHERE deleted_at IS NULL;
CREATE INDEX customers_doc_ativo ON customers (doc_hash) WHERE deleted_at IS NULL;

CREATE INDEX contracts_cliente ON contracts (customer_id) WHERE deleted_at IS NULL;
CREATE INDEX contracts_inadimplentes ON contracts (customer_id)
  WHERE is_delinquent = true AND deleted_at IS NULL;

CREATE INDEX app_installs_ativas ON app_installs (customer_id) WHERE revoked_at IS NULL;

CREATE INDEX device_actions_contrato ON device_actions (contract_id, requested_at DESC);
CREATE INDEX device_actions_pendentes ON device_actions (requested_at)
  WHERE status IN ('queued','running');

CREATE INDEX trust_releases_contrato ON trust_releases (contract_id, granted_at DESC);

CREATE INDEX coupons_cliente ON coupons (customer_id, issued_at DESC);
CREATE INDEX coupons_a_resgatar ON coupons (offer_id) WHERE redeemed_at IS NULL;

CREATE INDEX media_pendente_scan ON media_objects (created_at) WHERE scan_status = 'pending';
CREATE INDEX media_expurgo ON media_objects (retention_until);

CREATE INDEX referrals_indicador ON referrals (referrer_customer_id, created_at DESC);

CREATE INDEX consents_cliente ON consents (customer_id, kind, created_at DESC);

-- A fila do outbox: so as linhas nao processadas entram no indice.
CREATE INDEX outbox_pendente ON outbox (available_at)
  WHERE processed_at IS NULL;

CREATE INDEX idempotency_expiracao ON idempotency_keys (expires_at);
