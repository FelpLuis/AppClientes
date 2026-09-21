-- 014 — Engajamento: cota por constraint, painel do parceiro, sorteio verificavel,
--       antifraude da indicacao e conteudo (§9, §10, §11, §12)
--
-- A 005 criou as tabelas. Esta migration traz o que so aparece quando o fluxo roda:
-- quem e o parceiro que da baixa no cupom, como a cota se defende de dois toques
-- simultaneos, o que o sorteio precisa publicar antes de sortear e por onde a
-- indicacao fraudulenta entraria.

-- ---------------------------------------------------------------- 1. parceiro
-- Usuario do parceiro NAO e staff_user. Atendente ve a fila inteira; parceiro nao
-- pode ver nem o nome completo do cliente. Misturar os dois na mesma tabela seria
-- deixar a diferenca por conta de um IF na aplicacao.
CREATE TABLE partner_users (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  partner_id    uuid NOT NULL REFERENCES partners(id),
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  password_hash text NOT NULL,
  status        text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','suspenso')),
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX partner_users_parceiro ON partner_users (partner_id);
CREATE TRIGGER partner_users_updated_at BEFORE UPDATE ON partner_users
  FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();

-- A baixa do cupom e acao sensivel (invariante 1) e quem a executa e o parceiro.
-- Sem isto o evento nao entraria no audit_log e a demonstracao mostraria a baixa
-- acontecendo sem rastro — que e exatamente o que a cadeia existe para impedir.
ALTER TABLE audit_log DROP CONSTRAINT audit_log_actor_kind_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_actor_kind_check
  CHECK (actor_kind IN ('customer','staff','partner','ai','system'));

-- ---------------------------------------------------------------- 2. cota no banco
-- §10: "cota total e cota por cliente aplicadas por CONSTRAINT, nao por IF".
--
-- Cota total: contador na oferta com CHECK. Duas transacoes que emitem ao mesmo
-- tempo disputam a MESMA linha de offers — a segunda espera o commit da primeira,
-- le o contador ja incrementado e estoura o CHECK. Nao ha janela entre ler e decidir.
ALTER TABLE offers ADD COLUMN emitted_count integer NOT NULL DEFAULT 0;
ALTER TABLE offers ADD CONSTRAINT offers_cota_total
  CHECK (total_quota IS NULL OR emitted_count <= total_quota);

-- 'valor' vira 'reais'. Ao lado de discount_value (a quantia), um TIPO chamado
-- 'valor' nao diz nada — e o identificador colide com o campo que o gerador de
-- modelos Dart cria em todo enum, produzindo um .g.dart que nao compila.
-- O CHECK sai ANTES do UPDATE: enquanto ele existe, 'reais' e valor invalido e o
-- proprio UPDATE que migra os dados seria recusado por ele.
ALTER TABLE offers DROP CONSTRAINT offers_discount_type_check;
UPDATE offers SET discount_type = 'reais' WHERE discount_type = 'valor';
ALTER TABLE offers ADD CONSTRAINT offers_discount_type_check
  CHECK (discount_type IN ('percentual','reais','brinde'));

-- Cota por cliente: numero de sequencia do cupom dentro do par (oferta, cliente).
-- O UNIQUE e quem garante. Dois toques simultaneos calculam a mesma sequencia 1 e um
-- dos dois perde no indice; o terceiro calcula 2 e o gatilho recusa se a cota for 1.
ALTER TABLE coupons DROP CONSTRAINT coupons_offer_id_customer_id_key;
ALTER TABLE coupons ADD COLUMN sequencia smallint NOT NULL DEFAULT 1 CHECK (sequencia >= 1);
ALTER TABLE coupons ADD CONSTRAINT coupons_cota_por_cliente
  UNIQUE (offer_id, customer_id, sequencia);

-- Guarda quem deu baixa. text na 005 (nao havia partner_users); agora e chave real.
ALTER TABLE coupons ADD COLUMN redeemed_by_partner_user_id uuid REFERENCES partner_users(id);

-- O nonce que entra no HMAC do codigo (§10: code = HMAC(offer_id, customer_id, nonce)).
-- Ele NAO e segredo — o segredo e o pepper. Guardar o nonce e o que permite redesenhar
-- o QR quando o cliente reabre "Meus cupons" sem nunca ter guardado o codigo em claro.
ALTER TABLE coupons ADD COLUMN nonce text NOT NULL DEFAULT encode(gen_random_bytes(8), 'hex');
ALTER TABLE coupons ALTER COLUMN nonce DROP DEFAULT;

-- SECURITY DEFINER, e a razao importa: `offers` tem RLS que so deixa o DONO DA OFERTA
-- escrever. Quem emite o cupom e o CLIENTE, que nao pode — e nao deve poder — alterar
-- a oferta de um parceiro. Sem SECURITY DEFINER o UPDATE do contador nao atinge linha
-- nenhuma, `cota_cliente` volta NULL e o resgate morre com "oferta nao existe".
--
-- O escopo desta brecha e exatamente um UPDATE de uma coluna, numa linha endereçada
-- pela chave primaria, dentro de um gatilho que so roda em INSERT de cupom. O
-- search_path fixo impede que alguem plante uma funcao homonima num schema proprio.
CREATE OR REPLACE FUNCTION cupom_aplicar_cotas() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cota_cliente integer;
  usados       integer;
BEGIN
  -- O UPDATE trava a linha da oferta: serializa as emissoes da mesma oferta. O CHECK
  -- offers_cota_total e quem recusa; o lock so garante que ninguem le o contador
  -- velho. Sem ele, dois toques leriam 9 de 10 e gravariam 10 duas vezes.
  UPDATE offers SET emitted_count = emitted_count + 1
   WHERE id = NEW.offer_id
   RETURNING per_customer_quota INTO cota_cliente;

  IF cota_cliente IS NULL THEN
    RAISE EXCEPTION 'oferta % nao existe', NEW.offer_id;
  END IF;

  SELECT count(*) INTO usados FROM coupons
   WHERE offer_id = NEW.offer_id AND customer_id = NEW.customer_id;

  NEW.sequencia := usados + 1;
  IF NEW.sequencia > cota_cliente THEN
    RAISE EXCEPTION 'cota por cliente esgotada'
      USING ERRCODE = 'unique_violation', CONSTRAINT = 'coupons_cota_por_cliente';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER coupons_cotas BEFORE INSERT ON coupons
  FOR EACH ROW EXECUTE FUNCTION cupom_aplicar_cotas();

COMMENT ON CONSTRAINT offers_cota_total ON offers IS
  'Cota total do §10. O contador sobe no gatilho coupons_cotas; aqui o banco recusa o excedente.';

-- ---------------------------------------------------------------- 3. sorteio
-- O seed fica CIFRADO no banco entre o commit e a revelacao. Em claro, qualquer
-- DBA conseguiria simular o sorteio antes da hora e o commit-reveal perderia o
-- sentido; guardar so o hash impediria a propria empresa de revelar depois.
ALTER TABLE raffles ADD COLUMN seed_enc bytea;
ALTER TABLE raffles ADD COLUMN seed_revealed_at timestamptz;
ALTER TABLE raffles ADD COLUMN entropy_value text;      -- resultado da Loteria Federal
ALTER TABLE raffles ADD COLUMN entropy_published_at timestamptz;
ALTER TABLE raffles ADD COLUMN authorization_number text;
ALTER TABLE raffles ADD COLUMN simulated boolean NOT NULL DEFAULT true;
ALTER TABLE raffles ADD COLUMN prize_image_key text;
ALTER TABLE raffles ADD COLUMN opens_at timestamptz;

COMMENT ON COLUMN raffles.authorization_number IS
  'Numero da autorizacao da Secretaria de Premios e Apostas (§9.3). Sem ele o sorteio e sempre simulado, qualquer que seja o valor de RAFFLE_LIVE.';
COMMENT ON COLUMN raffles.simulated IS
  'true = demonstracao. So vai a false com autorizacao legal cadastrada.';

-- O snapshot guarda a lista completa dos bilhetes, em ordem deterministica, porque
-- e ela que a pagina publica de verificacao reexibe. O CSV tambem vai para o MinIO,
-- para quem quiser conferir o SHA-256 por fora.
ALTER TABLE raffle_snapshots ADD COLUMN algorithm text NOT NULL DEFAULT 'sha256(csv)';
ALTER TABLE raffle_snapshots ADD COLUMN csv text;
ALTER TABLE raffle_snapshots ADD CONSTRAINT raffle_snapshots_um_por_sorteio UNIQUE (raffle_id);

-- Bilhete extra por indicacao convertida (§9.4: "1 por contrato + 1 pela indicacao").
ALTER TABLE raffle_entries ADD COLUMN origin text NOT NULL DEFAULT 'contrato'
  CHECK (origin IN ('contrato','indicacao'));
ALTER TABLE raffle_entries DROP CONSTRAINT raffle_entries_raffle_id_contract_id_key;
ALTER TABLE raffle_entries ADD CONSTRAINT raffle_entries_um_por_origem
  UNIQUE (raffle_id, contract_id, origin);

-- ---------------------------------------------------------------- 4. indicacao
-- Antifraude do §12. Hash, nunca o valor: o indicado ainda nao e cliente e nao
-- consentiu com nada. O endereco entra como HMAC para dar para comparar sem guardar.
ALTER TABLE referrals ADD COLUMN referred_address_hash bytea;
ALTER TABLE referrals ADD COLUMN referred_device_hash bytea;
ALTER TABLE referrals ADD COLUMN rejection_reason text;
ALTER TABLE referrals ADD COLUMN converted_at timestamptz;
ALTER TABLE referrals ADD COLUMN rewarded_at timestamptz;
ALTER TABLE referrals ADD COLUMN first_invoice_paid_at timestamptz;

ALTER TABLE contracts ADD COLUMN address_hash bytea;
COMMENT ON COLUMN contracts.address_hash IS
  'HMAC do endereco normalizado. Existe so para o antifraude da indicacao comparar "mesmo endereco" sem decifrar address_enc de duas tabelas.';
CREATE INDEX contracts_endereco ON contracts (address_hash) WHERE address_hash IS NOT NULL;

CREATE INDEX referrals_documento ON referrals (referred_doc_hash)
  WHERE referred_doc_hash IS NOT NULL;

-- O codigo de indicacao e do CLIENTE, nao do convite (§12: "codigo de indicacao por
-- cliente"). Quem indica dez pessoas usa o mesmo UPD-J4K9 nas dez, entao o UNIQUE que
-- a 005 pos na coluna deixaria a segunda indicacao estourar. Vira indice de busca.
ALTER TABLE referrals DROP CONSTRAINT referrals_code_key;
CREATE INDEX referrals_codigo ON referrals (code);

-- Credito da recompensa. Tabela propria e nao coluna em referrals: o credito e um
-- lancamento financeiro e vai virar linha no IXC — precisa de identidade propria.
CREATE TABLE referral_rewards (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  referral_id   uuid NOT NULL UNIQUE REFERENCES referrals(id),
  customer_id   uuid NOT NULL REFERENCES customers(id),
  amount_cents  integer NOT NULL CHECK (amount_cents > 0),
  status        text NOT NULL DEFAULT 'aprovado'
                  CHECK (status IN ('aprovado','creditado','estornado')),
  ixc_reference text,
  credited_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX referral_rewards_cliente ON referral_rewards (customer_id, created_at DESC);

-- ---------------------------------------------------------------- 5. conteudo
ALTER TABLE videos ADD COLUMN ordem smallint NOT NULL DEFAULT 1;
ALTER TABLE videos ADD COLUMN category text NOT NULL DEFAULT 'suporte';

CREATE TABLE manual_articles (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  slug         text NOT NULL UNIQUE,
  title        text NOT NULL,
  summary      text NOT NULL,
  body_md      text NOT NULL,
  category     text NOT NULL,
  ordem        smallint NOT NULL DEFAULT 1,
  published_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER manual_articles_updated_at BEFORE UPDATE ON manual_articles
  FOR EACH ROW EXECUTE FUNCTION tocar_updated_at();

-- Busca em portugues. O indice e GIN sobre a expressao, nao coluna materializada:
-- o manual tem dezenas de artigos, nao milhoes, e a expressao evita coluna que
-- envelhece quando alguem esquece de atualizar.
CREATE INDEX manual_articles_busca ON manual_articles
  USING gin (to_tsvector('portuguese', title || ' ' || summary || ' ' || body_md));

-- "Isto resolveu seu problema?" (§11). Um voto por cliente por artigo: o segundo
-- toque troca o voto em vez de somar de novo.
CREATE TABLE manual_feedback (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  article_id  uuid NOT NULL REFERENCES manual_articles(id),
  customer_id uuid NOT NULL REFERENCES customers(id),
  helpful     boolean NOT NULL,
  comment     text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (article_id, customer_id)
);

-- ---------------------------------------------------------------- 6. RLS
-- O parceiro e um terceiro ator, ao lado de cliente e atendente. app_is_staff() NAO
-- o inclui — e por isso que ele nao le customers: a politica de customers exige
-- staff ou o proprio id, e o parceiro nao e nenhum dos dois.
CREATE OR REPLACE FUNCTION app_partner_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.partner_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_autenticado() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT app_customer_id() IS NOT NULL OR app_is_staff() OR app_partner_id() IS NOT NULL;
$$;

GRANT SELECT, INSERT, UPDATE ON partner_users, referral_rewards,
  manual_articles, manual_feedback TO updown_app;

-- Catalogo: todo mundo autenticado LE parceiro e oferta; so o dono ESCREVE.
ALTER TABLE partners ENABLE ROW LEVEL SECURITY;
CREATE POLICY partners_leitura ON partners FOR SELECT TO updown_app
  USING (app_autenticado());
CREATE POLICY partners_escrita ON partners FOR ALL TO updown_app
  USING (app_is_staff() OR id = app_partner_id())
  WITH CHECK (app_is_staff() OR id = app_partner_id());

ALTER TABLE offers ENABLE ROW LEVEL SECURITY;
CREATE POLICY offers_leitura ON offers FOR SELECT TO updown_app
  USING (app_autenticado());
CREATE POLICY offers_escrita ON offers FOR ALL TO updown_app
  USING (app_is_staff() OR partner_id = app_partner_id())
  WITH CHECK (app_is_staff() OR partner_id = app_partner_id());

ALTER TABLE partner_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_users_rls ON partner_users FOR ALL TO updown_app
  USING (app_is_staff() OR partner_id = app_partner_id())
  WITH CHECK (app_is_staff() OR partner_id = app_partner_id());

-- O cupom e o unico ponto em que parceiro e cliente se encontram. O parceiro enxerga
-- APENAS os cupons das proprias ofertas — e o SELECT de customers continua negado,
-- entao ele nao consegue nem juntar com o nome. O primeiro nome vem da API, escolhido
-- campo a campo, nunca de um SELECT * que o parceiro poderia fazer.
DROP POLICY IF EXISTS coupons_rls ON coupons;
CREATE POLICY coupons_rls ON coupons FOR ALL TO updown_app
  USING (
    app_is_staff()
    OR customer_id = app_customer_id()
    OR EXISTS (SELECT 1 FROM offers o
                WHERE o.id = coupons.offer_id AND o.partner_id = app_partner_id())
  )
  WITH CHECK (
    app_is_staff()
    OR customer_id = app_customer_id()
    OR EXISTS (SELECT 1 FROM offers o
                WHERE o.id = coupons.offer_id AND o.partner_id = app_partner_id())
  );

SELECT app_ligar_rls('manual_feedback');
SELECT app_ligar_rls('referral_rewards');

-- Sorteio e catalogo publico para quem esta autenticado; a pagina de verificacao
-- roda como sistema, porque ela e publica de verdade e nao tem ator.
ALTER TABLE raffles ENABLE ROW LEVEL SECURITY;
CREATE POLICY raffles_leitura ON raffles FOR SELECT TO updown_app USING (app_autenticado());
CREATE POLICY raffles_escrita ON raffles FOR ALL TO updown_app
  USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE raffle_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY raffle_results_leitura ON raffle_results FOR SELECT TO updown_app
  USING (app_autenticado());
CREATE POLICY raffle_results_escrita ON raffle_results FOR ALL TO updown_app
  USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE raffle_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY raffle_snapshots_leitura ON raffle_snapshots FOR SELECT TO updown_app
  USING (app_autenticado());
CREATE POLICY raffle_snapshots_escrita ON raffle_snapshots FOR ALL TO updown_app
  USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY videos_leitura ON videos FOR SELECT TO updown_app USING (app_autenticado());
CREATE POLICY videos_escrita ON videos FOR ALL TO updown_app
  USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE manual_articles ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_articles_leitura ON manual_articles FOR SELECT TO updown_app
  USING (app_autenticado());
CREATE POLICY manual_articles_escrita ON manual_articles FOR ALL TO updown_app
  USING (app_is_staff()) WITH CHECK (app_is_staff());

-- ---------------------------------------------------------------- 7. indices
CREATE INDEX offers_publicadas ON offers (partner_id, ends_at)
  WHERE status = 'publicada';
CREATE INDEX coupons_resgatados ON coupons (offer_id, redeemed_at)
  WHERE redeemed_at IS NOT NULL;
CREATE INDEX raffle_entries_sorteio ON raffle_entries (raffle_id, ticket_number);
CREATE INDEX videos_publicados ON videos (category, ordem) WHERE published_at IS NOT NULL;
CREATE INDEX manual_publicados ON manual_articles (category, ordem) WHERE published_at IS NOT NULL;
