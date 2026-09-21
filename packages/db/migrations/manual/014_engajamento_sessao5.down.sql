-- Desfaz a 014. Ordem inversa: politica antes da coluna, coluna antes da tabela.

DROP INDEX IF EXISTS manual_publicados;
DROP INDEX IF EXISTS videos_publicados;
DROP INDEX IF EXISTS raffle_entries_sorteio;
DROP INDEX IF EXISTS coupons_resgatados;
DROP INDEX IF EXISTS offers_publicadas;

DROP POLICY IF EXISTS manual_articles_leitura ON manual_articles;
DROP POLICY IF EXISTS manual_articles_escrita ON manual_articles;
ALTER TABLE manual_articles DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS videos_leitura ON videos;
DROP POLICY IF EXISTS videos_escrita ON videos;
ALTER TABLE videos DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS raffle_snapshots_leitura ON raffle_snapshots;
DROP POLICY IF EXISTS raffle_snapshots_escrita ON raffle_snapshots;
ALTER TABLE raffle_snapshots DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS raffle_results_leitura ON raffle_results;
DROP POLICY IF EXISTS raffle_results_escrita ON raffle_results;
ALTER TABLE raffle_results DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS raffles_leitura ON raffles;
DROP POLICY IF EXISTS raffles_escrita ON raffles;
ALTER TABLE raffles DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partner_users_rls ON partner_users;
DROP POLICY IF EXISTS offers_leitura ON offers;
DROP POLICY IF EXISTS offers_escrita ON offers;
ALTER TABLE offers DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partners_leitura ON partners;
DROP POLICY IF EXISTS partners_escrita ON partners;
ALTER TABLE partners DISABLE ROW LEVEL SECURITY;

-- Volta a politica de cupom que a 010 criou, sem o ramo do parceiro.
DROP POLICY IF EXISTS coupons_rls ON coupons;
SELECT app_ligar_rls('coupons');

DROP FUNCTION IF EXISTS app_autenticado();
DROP FUNCTION IF EXISTS app_partner_id();

DROP TABLE IF EXISTS manual_feedback;
DROP TABLE IF EXISTS manual_articles;
DROP TABLE IF EXISTS referral_rewards;

ALTER TABLE videos DROP COLUMN IF EXISTS category;
ALTER TABLE videos DROP COLUMN IF EXISTS ordem;

DROP INDEX IF EXISTS referrals_codigo;
ALTER TABLE referrals ADD CONSTRAINT referrals_code_key UNIQUE (code);
DROP INDEX IF EXISTS referrals_documento;
DROP INDEX IF EXISTS contracts_endereco;
ALTER TABLE contracts DROP COLUMN IF EXISTS address_hash;
ALTER TABLE referrals DROP COLUMN IF EXISTS first_invoice_paid_at;
ALTER TABLE referrals DROP COLUMN IF EXISTS rewarded_at;
ALTER TABLE referrals DROP COLUMN IF EXISTS converted_at;
ALTER TABLE referrals DROP COLUMN IF EXISTS rejection_reason;
ALTER TABLE referrals DROP COLUMN IF EXISTS referred_device_hash;
ALTER TABLE referrals DROP COLUMN IF EXISTS referred_address_hash;

ALTER TABLE raffle_entries DROP CONSTRAINT IF EXISTS raffle_entries_um_por_origem;
ALTER TABLE raffle_entries DROP COLUMN IF EXISTS origin;
ALTER TABLE raffle_entries ADD CONSTRAINT raffle_entries_raffle_id_contract_id_key
  UNIQUE (raffle_id, contract_id);

ALTER TABLE raffle_snapshots DROP CONSTRAINT IF EXISTS raffle_snapshots_um_por_sorteio;
ALTER TABLE raffle_snapshots DROP COLUMN IF EXISTS csv;
ALTER TABLE raffle_snapshots DROP COLUMN IF EXISTS algorithm;

ALTER TABLE raffles DROP COLUMN IF EXISTS opens_at;
ALTER TABLE raffles DROP COLUMN IF EXISTS prize_image_key;
ALTER TABLE raffles DROP COLUMN IF EXISTS simulated;
ALTER TABLE raffles DROP COLUMN IF EXISTS authorization_number;
ALTER TABLE raffles DROP COLUMN IF EXISTS entropy_published_at;
ALTER TABLE raffles DROP COLUMN IF EXISTS entropy_value;
ALTER TABLE raffles DROP COLUMN IF EXISTS seed_revealed_at;
ALTER TABLE raffles DROP COLUMN IF EXISTS seed_enc;

DROP TRIGGER IF EXISTS coupons_cotas ON coupons;
DROP FUNCTION IF EXISTS cupom_aplicar_cotas();
ALTER TABLE coupons DROP COLUMN IF EXISTS nonce;
ALTER TABLE coupons DROP COLUMN IF EXISTS redeemed_by_partner_user_id;
ALTER TABLE coupons DROP CONSTRAINT IF EXISTS coupons_cota_por_cliente;
ALTER TABLE coupons DROP COLUMN IF EXISTS sequencia;
ALTER TABLE coupons ADD CONSTRAINT coupons_offer_id_customer_id_key UNIQUE (offer_id, customer_id);

ALTER TABLE offers DROP CONSTRAINT IF EXISTS offers_discount_type_check;
UPDATE offers SET discount_type = 'valor' WHERE discount_type = 'reais';
ALTER TABLE offers ADD CONSTRAINT offers_discount_type_check
  CHECK (discount_type IN ('percentual','valor','brinde'));

ALTER TABLE offers DROP CONSTRAINT IF EXISTS offers_cota_total;
ALTER TABLE offers DROP COLUMN IF EXISTS emitted_count;

DROP TABLE IF EXISTS partner_users;

-- O CHECK de audit_log.actor_kind NAO volta a ser estreito, de proposito.
--
-- A tabela e append-only e sobrevive ao reseed — e por isso que a cadeia de hash
-- prova alguma coisa. Se o parceiro ja deu baixa em algum cupom, existem linhas com
-- actor_kind = 'partner' que nao podem ser apagadas nem reescritas, e estreitar o
-- CHECK falharia. Desfazer uma migration nao pode exigir apagar auditoria.
--
-- Manter 'partner' na lista de valores aceitos e inofensivo: nada passa a escrever
-- por causa disso, porque quem escreve e appendAudit(), com o ator do contexto.
