# Plano de Ação — App do Assinante (UpDown Internet)

> Documento de arquitetura e roadmap. Versão 1.0 — 18/09/2026.

## 1. Decisões travadas

| Eixo | Decisão | Consequência principal |
|---|---|---|
| Backend | **NestJS + TypeScript + PostgreSQL 16** | Reusa o TS já presente no repo; migrations versionadas; OpenAPI gerado |
| App cliente | **Flutter** (evolução de `chat/` e `chatbot/`) | Android + iOS + Web com um código; áudio/imagem/assinatura já implementados |
| Chat | **Somente canal próprio no app** | Sem custo de API WhatsApp e controle total do dado — **exige push confiável, senão o cliente não volta** |
| Infra | **VPS / datacenter próprio do provedor** | Baixa latência com GenieACS/IXC on-prem; HA, backup e patching são responsabilidade nossa |

### Riscos assumidos nessas escolhas (mitigação obrigatória)

1. **Chat só no app** — o cliente do provedor está acostumado ao WhatsApp. Sem notificação push funcionando, o chamado morre.
   *Mitigação:* push (FCM/APNs) como requisito de MVP, com fallback automático para **SMS + e-mail** se a mensagem não for lida em 10 min. Métrica de acompanhamento: taxa de leitura em 30 min > 80%.
2. **On-prem** — não existe "restaurar com um clique". Backup sem teste de restauração é backup inexistente.
   *Mitigação:* pgBackRest com cópia off-site cifrada, RPO ≤ 5 min, RTO ≤ 1 h e **teste de restauração trimestral registrado**.

---

## 2. Escopo funcional

```
App do Assinante
├── Identificação e acesso        CPF/CNPJ + OTP, vínculo com contrato IXC
├── Atendimento (chat + chamados)
│   ├── Vendas                    ← prioridade se CNPJ
│   ├── Indicações
│   ├── Suporte                   ← prioridade se CNPJ
│   ├── Financeiro
│   ├── SAC / CSCX                elogio, sugestão, insatisfação
│   └── Cancelamento              fluxo de retenção antes de abrir
├── Mídia                         áudio, foto, vídeo (com limites e varredura)
├── Autoatendimento
│   ├── Reiniciar aparelho        GenieACS / TR-069
│   ├── Trocar senha do Wi-Fi     GenieACS / TR-069
│   ├── Liberação de 48 h         IXC (desbloqueio de confiança)
│   ├── Teste de velocidade
│   ├── Meu Wi-Fi                 detecta se está em 4G e não no Wi-Fi
│   └── Downdetector              status de serviços de terceiros
├── Assistente de IA              dúvidas, tutoriais, regras de sorteio
├── Conteúdo
│   ├── Planos e serviços
│   ├── Vídeos privados           só cliente ativo
│   ├── Manual do assinante
│   ├── Avaliação no Google       link
│   └── Site da empresa           link
├── Clube de Cupons               parceiros locais, resgate, chat com o parceiro
├── Sorteios                      adimplentes + campanhas de parceiros
└── Indique e Ganhe
```

**Regra transversal:** todo atendimento gera **número de protocolo** exibido ao cliente (exigência regulatória de telecom) e entra no log de auditoria.

---

## 3. Arquitetura

### 3.1 Visão de componentes

```
                    Internet
                       │
              ┌────────▼────────┐
              │  HAProxy + WAF  │  TLS 1.3, rate limit, CrowdSec
              └────────┬────────┘
        ┌──────────────┼──────────────┬──────────────┐
        ▼              ▼              ▼              ▼
   ┌─────────┐   ┌──────────┐   ┌──────────┐   ┌──────────┐
   │ api     │   │ ws-gw    │   │ admin    │   │ media    │
   │ (Nest)  │   │ (Nest+   │   │ (Next)   │   │ (MinIO)  │
   │ x3      │   │  Redis)  │   │ x2       │   │ x4 EC    │
   └────┬────┘   └────┬─────┘   └────┬─────┘   └────┬─────┘
        └─────────────┴──────┬───────┴──────────────┘
                             ▼
              ┌──────────────────────────────┐
              │ PgBouncer → PostgreSQL 16    │
              │ Patroni + etcd (1P + 2R)     │
              └──────────────────────────────┘
                             │
        ┌────────────────────┼────────────────────┐
        ▼                    ▼                    ▼
   ┌─────────┐        ┌────────────┐       ┌────────────┐
   │ Redis   │        │ workers    │       │ OpenSearch │
   │Sentinel │        │ (BullMQ)   │       │ (busca)    │
   └─────────┘        └─────┬──────┘       └────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        ▼                   ▼                   ▼
   ┌─────────┐        ┌──────────┐        ┌──────────┐
   │  IXC    │        │ GenieACS │        │ LLM /    │
   │ (ERP)   │        │ (TR-069) │        │ RAG      │
   └─────────┘        └──────────┘        └──────────┘
```

### 3.2 Serviços e responsabilidades

| Serviço | Responsabilidade | Estado |
|---|---|---|
| `api` | REST/OpenAPI, regras de negócio, autorização | stateless |
| `ws-gw` | WebSocket do chat, presença, digitando | stateless + Redis pub/sub |
| `workers` | Integrações externas, mídia, e-mail, push, sorteio | stateless |
| `admin` | Console do atendente e do backoffice | stateless |
| `media` | MinIO (S3-compatível), erasure coding | stateful |
| `db` | PostgreSQL com Patroni (failover automático) | stateful |

**Princípio:** nenhuma chamada externa (IXC, GenieACS, LLM) acontece dentro do ciclo de request do cliente. Tudo vai para fila com `job_id` e o app acompanha por WebSocket. Isso impede que uma lentidão do IXC derrube o app inteiro.

### 3.3 Padrão anti-corrupção para integrações

IXC e GenieACS ficam atrás de módulos adaptadores com:
- **Circuit breaker** (abre após 5 falhas em 30 s, meio-aberto em 60 s);
- **Timeout agressivo** (3 s conexão, 10 s total);
- **Cache de leitura** em Redis (TTL curto: 60 s para status de contrato);
- **Idempotência** por `Idempotency-Key` em toda escrita (reboot, liberação 48 h);
- **Outbox transacional**: a intenção é gravada no Postgres na mesma transação do negócio e só depois publicada. Nunca se perde uma liberação de sinal por queda de rede.

---

## 4. Modelo de dados relacional

PostgreSQL 16. Convenções: `uuid v7` como PK (ordenável no tempo, bom para índice B-tree), `timestamptz` sempre em UTC, `created_at`/`updated_at` em toda tabela, exclusão **lógica** (`deleted_at`) — nada é apagado fisicamente fora do fluxo de LGPD.

### 4.1 Núcleo — identidade e contrato

```sql
CREATE TABLE customers (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  ixc_id          bigint UNIQUE,                 -- espelho do ERP
  doc_type        text NOT NULL CHECK (doc_type IN ('CPF','CNPJ')),
  doc_hash        bytea NOT NULL UNIQUE,         -- HMAC-SHA256(doc, pepper) -> busca
  doc_enc         bytea NOT NULL,                -- AES-256-GCM -> exibição
  name            text NOT NULL,
  email_enc       bytea,
  phone_enc       bytea,
  is_business     boolean GENERATED ALWAYS AS (doc_type = 'CNPJ') STORED,
  created_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);
CREATE INDEX ON customers (doc_hash) WHERE deleted_at IS NULL;

CREATE TABLE contracts (
  id               uuid PRIMARY KEY DEFAULT uuidv7(),
  customer_id      uuid NOT NULL REFERENCES customers(id),
  ixc_contract_id  bigint UNIQUE,
  plan_id          uuid REFERENCES plans(id),
  status           text NOT NULL,                -- ativo | bloqueado | cancelado
  is_delinquent    boolean NOT NULL DEFAULT false,
  synced_at        timestamptz NOT NULL
);

-- "todo app tem id" — a instalação é a chave do sorteio
CREATE TABLE app_installs (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),   -- ESTE é o "ID do app"
  customer_id   uuid NOT NULL REFERENCES customers(id),
  platform      text NOT NULL,                       -- android | ios | web
  push_token    text,
  app_version   text NOT NULL,
  device_hash   bytea NOT NULL,                      -- antifraude, não é o IMEI
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at    timestamptz,
  UNIQUE (customer_id, device_hash)
);
```

> **Antifraude do sorteio:** a unicidade é `(customer_id, device_hash)`. Sem isso, um cliente instala o app em 10 aparelhos e multiplica as chances. O bilhete do sorteio é contado **por contrato**, não por instalação — a instalação apenas comprova "app ativo".

### 4.2 Atendimento

```sql
CREATE TABLE tickets (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  protocol      text NOT NULL UNIQUE,     -- AAAAMMDD-NNNNNN, exibido ao cliente
  customer_id   uuid NOT NULL REFERENCES customers(id),
  contract_id   uuid REFERENCES contracts(id),
  channel       text NOT NULL CHECK (channel IN
                  ('vendas','indicacoes','suporte','financeiro','sac','cancelamento')),
  subtype       text,                     -- elogio | sugestao | insatisfacao (SAC)
  priority      smallint NOT NULL DEFAULT 3,   -- 1 = máxima (CNPJ em vendas/suporte)
  status        text NOT NULL DEFAULT 'aberto',
  assigned_to   uuid REFERENCES staff_users(id),
  sla_due_at    timestamptz,
  opened_at     timestamptz NOT NULL DEFAULT now(),
  closed_at     timestamptz
);
CREATE INDEX ON tickets (status, priority, opened_at)
  WHERE status <> 'fechado';   -- índice parcial: a fila do atendente

CREATE TABLE messages (
  id           uuid NOT NULL DEFAULT uuidv7(),
  ticket_id    uuid NOT NULL,
  sender_kind  text NOT NULL,   -- customer | staff | ai | system
  sender_id    uuid,
  body         text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  read_at      timestamptz,
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);       -- partição mensal + BRIN

CREATE TABLE media_objects (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  message_id     uuid,
  bucket_key     text NOT NULL,
  mime           text NOT NULL,
  size_bytes     bigint NOT NULL,
  sha256         bytea NOT NULL,
  scan_status    text NOT NULL DEFAULT 'pending',  -- pending|clean|infected
  retention_until date NOT NULL,
  UNIQUE (sha256)                                   -- deduplicação
);
```

**Por que particionar `messages`:** com 30 mil assinantes e ~6 mensagens/mês por cliente ativo, são ~2 M linhas/ano. A partição mensal mantém o `VACUUM` barato e transforma o expurgo de retenção em `DROP PARTITION` (instantâneo) em vez de `DELETE` (que trava a tabela).

### 4.3 Autoatendimento e ações sensíveis

```sql
CREATE TABLE device_actions (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  contract_id   uuid NOT NULL REFERENCES contracts(id),
  action        text NOT NULL,          -- reboot | wifi_password | wifi_ssid
  requested_by  text NOT NULL,          -- customer | staff | ai
  actor_id      uuid NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  status        text NOT NULL DEFAULT 'queued',
  genieacs_task_id text,
  payload_hash  bytea,                  -- NUNCA a senha em claro
  requested_at  timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz
);

CREATE TABLE trust_releases (            -- liberação de 48 h
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  contract_id   uuid NOT NULL REFERENCES contracts(id),
  granted_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  granted_by    text NOT NULL,          -- customer_self | staff
  actor_id      uuid NOT NULL,
  ixc_response  jsonb NOT NULL,
  revoked_at    timestamptz
);
-- Só uma liberação ativa por contrato:
CREATE UNIQUE INDEX ON trust_releases (contract_id)
  WHERE revoked_at IS NULL AND expires_at > now();
```

> A senha do Wi-Fi **nunca** é persistida. Vai cifrada em trânsito até o adaptador do GenieACS, e o que fica no banco é apenas o hash do payload, para auditoria ("houve troca", não "qual foi").

**Regras de negócio da liberação de 48 h** (precisam ser confirmadas pelo financeiro antes de codar):
- máximo de N liberações por contrato a cada 12 meses (sugestão: 3);
- bloqueio se houver liberação anterior vencida sem pagamento;
- carência mínima entre liberações (sugestão: 30 dias);
- toda concessão gera `audit_log` + notificação ao financeiro;
- o app mostra o contador ("você tem 2 liberações restantes no ano") antes de o cliente pedir — evita frustração e chamado.

### 4.4 Engajamento

```sql
partners(id, name, cnpj_hash, site_url, category, status, contract_signed_at)
offers(id, partner_id, title, rules_md, discount_type, discount_value,
       total_quota, per_customer_quota, starts_at, ends_at, status)
coupons(id, offer_id, customer_id, code_hmac, issued_at, expires_at,
        redeemed_at, redeemed_by_partner_user, UNIQUE(offer_id, customer_id))
raffles(id, title, rules_md, eligibility_ref, seed_commit_hash,
        commit_published_at, draw_at, external_entropy_ref, status)
raffle_snapshots(id, raffle_id, taken_at, entries_count, snapshot_sha256, file_key)
raffle_entries(id, raffle_id, contract_id, app_install_id, ticket_number, created_at)
raffle_results(id, raffle_id, ticket_number, contract_id, seed_revealed,
               proof jsonb, verified_at)
referrals(id, referrer_customer_id, referred_doc_hash, code, status,
          converted_contract_id, reward_status, created_at)
videos(id, title, description, hls_key, duration_s, required_status, published_at)
video_views(id, video_id, customer_id, app_install_id, watched_s, at)
```

### 4.5 Sincronização com o IXC

O IXC é a **fonte da verdade** para contrato, financeiro e adimplência. O Postgres guarda um espelho somente-leitura, atualizado por:
- **webhook** do IXC, quando disponível (evento -> fila -> upsert);
- **reconciliação** a cada 15 min do que mudou (`ultima_alteracao > checkpoint`);
- **full sync** diário de madrugada, com relatório de divergências.

Nenhuma tela de cobrança calcula valor por conta própria. Se o espelho estiver defasado além de 15 min, a UI mostra "consultando o sistema" em vez de um número possivelmente errado.

---

## 5. Auditabilidade

Requisito explícito do projeto. Três camadas.

### 5.1 Log de auditoria encadeado (append-only)

```sql
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_kind  text NOT NULL,     -- customer | staff | ai | system
  actor_id    uuid,
  action      text NOT NULL,     -- trust_release.grant, wifi.change, raffle.draw...
  entity      text NOT NULL,
  entity_id   uuid,
  before      jsonb,
  after       jsonb,
  ip          inet,
  user_agent  text,
  request_id  uuid NOT NULL,
  prev_hash   bytea NOT NULL,
  hash        bytea NOT NULL     -- sha256(prev_hash || payload canônico)
);
REVOKE UPDATE, DELETE ON audit_log FROM PUBLIC;   -- só INSERT
```

Um job diário publica o hash do último registro do dia fora do sistema (e-mail assinado ao DPO + arquivo em storage WORM). Isso permite provar que registros antigos não foram alterados retroativamente — inclusive por quem tem acesso de administrador ao banco.

### 5.2 Histórico temporal

Tabelas críticas (`contracts`, `tickets`, `offers`, `raffles`) têm gêmea `*_history` preenchida por trigger, com `valid_from`/`valid_to`. Responde "qual era o status do contrato no dia 12?" sem reprocessar log.

### 5.3 Rastreabilidade ponta a ponta

`request_id` gerado na borda e propagado por header, fila e log estruturado, presente no `audit_log` e nos traces OpenTelemetry. Da reclamação do cliente até a chamada no GenieACS, tudo é uma busca só.

---

## 6. Segurança

### 6.1 Autenticação

| Ator | Método |
|---|---|
| Cliente | CPF/CNPJ + **OTP** por SMS/e-mail -> JWT de 15 min + refresh rotativo de 30 dias vinculado ao dispositivo |
| Atendente | Usuário + senha (Argon2id) + **MFA TOTP obrigatório** |
| Serviço para serviço | mTLS na rede interna + token de curta duração |
| Parceiro (cupom) | Conta separada, escopo mínimo, sem acesso a dado de assinante |

> O login atual do `chat/` é **telefone + CPF**. Isso é identificação, não autenticação: os dois dados circulam em vazamentos. O OTP é requisito de MVP, não melhoria futura.

Proteções: rotação de refresh com detecção de reuso (token reutilizado revoga a família inteira), limite de 5 OTP/hora por documento e por IP, bloqueio progressivo, revogação remota de sessão pelo cliente e pelo suporte.

### 6.2 Autorização

RBAC + ABAC em guard único do NestJS, mais **Row Level Security** no Postgres como segunda barreira:

```sql
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_own ON tickets FOR SELECT
  USING (customer_id = current_setting('app.customer_id')::uuid);
```

Se um bug de aplicação esquecer um filtro, o banco ainda não devolve dado de outro cliente.

### 6.3 Dados pessoais (LGPD)

- **Criptografia em repouso por campo** (AES-256-GCM) para CPF/CNPJ, e-mail, telefone e endereço; chaves no HashiCorp Vault, rotação anual, envelope encryption.
- **Busca sem descriptografar:** HMAC-SHA256 com *pepper* guardado separado da chave de cifra.
- **Minimização:** o atendente vê o documento mascarado por padrão; revelar exige clique, justificativa e gera registro em `audit_log`.
- **Consentimento versionado** (`consents`) para marketing, sorteio e uso de mídia, com data, versão do texto e origem.
- **Direito à eliminação por crypto-shredding:** destruir a chave do titular torna o dado ilegível sem quebrar integridade referencial nem o histórico fiscal que a lei obriga a guardar.
- **Retenção por finalidade**, aplicada por `DROP PARTITION` e por expurgo de mídia.
- Documentos obrigatórios: ROPA, política de privacidade no app, plano de resposta a incidente (comunicação à ANPD), DPO nomeado.

> **Verificar com o jurídico antes do go-live:** prazos mínimos de guarda de registros de atendimento e de conexão aplicáveis a provedor de telecomunicações (Marco Civil da Internet e regulamentação vigente da Anatel). Esses prazos são *pisos* legais e podem ser maiores que a retenção que definirmos por produto.

### 6.4 Mídia enviada pelo cliente

Pipeline obrigatório, nesta ordem:
1. Upload direto para o MinIO por **URL pré-assinada** de 5 min (o arquivo não passa pela API);
2. Limites: 25 MB imagem, 100 MB vídeo, 10 min áudio; MIME validado por *magic bytes*, não pela extensão;
3. **Varredura antivírus** (ClamAV) — a mídia só fica visível com `scan_status = 'clean'`;
4. Remoção de **EXIF** (a foto do roteador carrega a geolocalização da casa do cliente);
5. Transcodificação e miniatura por worker;
6. Entrega por URL assinada de 60 s. **Nenhum bucket público.**

### 6.5 Aplicação e infraestrutura

- Validação de entrada em 100% dos DTOs (Zod / class-validator); ORM parametrizado, zero SQL concatenado.
- Rate limit por IP, por cliente e por rota sensível; `Idempotency-Key` em toda escrita.
- CSP restritiva, HSTS, cookies `SameSite=Strict`, CSRF no console do atendente.
- Certificate pinning no app Flutter; root/jailbreak tratado como sinal de risco, não como bloqueio.
- Segredos no Vault. **Nada de `.env` versionado** — hoje existe `IANOC/ianoc-agent/backend/.env` no disco; revisar e rotacionar o que estiver lá antes de qualquer commit.
- Hardening do host: SSH só por chave, firewall padrão-negar, rede segmentada (DMZ / aplicação / dados), Postgres acessível apenas pelo PgBouncer.
- CI com `npm audit`, Trivy e SAST; pentest externo antes do go-live e anualmente.
- Backup **cifrado** e testado; a cópia off-site nunca com a mesma credencial do servidor de origem (proteção contra ransomware).

---

## 7. Integrações e ferramentas

| Ferramenta | Como implementar | Cuidado |
|---|---|---|
| **Reiniciar aparelho** | GenieACS `Reboot` via fila, com confirmação em duas etapas na UI | Ação destrutiva: derruba a conexão. Exigir confirmação explícita e avisar "sua internet vai cair por ~2 min". Rate limit de 1 por 15 min |
| **Trocar senha Wi-Fi** | GenieACS `setParameterValues` em `WLANConfiguration` (2.4 e 5 GHz juntos) | Validar força mínima; avisar que todos os aparelhos serão desconectados; nunca logar a senha |
| **Liberação 48 h** | IXC, desbloqueio de confiança, com as regras da §4.3 | Idempotência obrigatória: duplo toque não pode gerar duas liberações |
| **Teste de velocidade** | Servidor **próprio** (LibreSpeed / Ookla server do provedor) dentro da rede | Teste contra servidor externo mede a internet do mundo, não o link do cliente. Registrar resultado no ticket — vira prova técnica |
| **Meu Wi-Fi (4G x Wi-Fi)** | `connectivity_plus` + `network_info_plus`: tipo de conexão, SSID, e comparar IP público com a faixa do provedor | Android 10+ exige permissão de localização para ler SSID. Explicar o porquê na tela, senão o cliente nega |
| **Downdetector** | Página própria de status, alimentada por checagens ativas (Instagram, WhatsApp, Netflix, jogos) + incidentes do NOC | Raspar o Downdetector é frágil e juridicamente cinzento. Status próprio reduz chamado: "não é a sua internet, é o serviço X" |
| **Avaliação no Google** | Deep link para o formulário de avaliação | **Só oferecer após atendimento resolvido com CSAT positivo.** Pedir avaliação a cliente insatisfeito produz nota 1 |
| **Planos e serviços** | Conteúdo no CMS interno, com CTA que abre ticket em `vendas` | — |
| **Site da empresa** | `url_launcher` em navegador externo | Nunca em WebView com sessão do app |

---

## 8. Assistente de IA

### 8.1 Arquitetura

RAG sobre base de conhecimento própria (manual do assinante, planos, regulamento de sorteio, tutoriais), com `pgvector` no próprio Postgres — não vale subir mais um banco para isso.

```
pergunta -> guardrail de entrada -> recuperação (pgvector, top-k)
        -> LLM com contexto + ferramentas -> guardrail de saída -> resposta + fontes
```

### 8.2 Ferramentas que a IA pode chamar

| Ferramenta | Permissão |
|---|---|
| `consultar_status_contrato` | leitura, automática |
| `consultar_faturas` | leitura, automática |
| `explicar_sorteio` / `listar_cupons` | leitura, automática |
| `abrir_ticket` | escrita, automática (é reversível) |
| `reiniciar_aparelho` | **exige confirmação do cliente na tela** |
| `liberar_48h` | **exige confirmação do cliente na tela** |
| `trocar_senha_wifi` | **exige confirmação do cliente na tela** |

Regra de ouro: **a IA sugere, o cliente confirma.** Nenhuma ação com efeito financeiro ou de rede executa só porque o modelo decidiu.

### 8.3 Guardrails

- Nunca inventar valor, data de vencimento ou prazo: esses dados vêm sempre de ferramenta, nunca da memória do modelo.
- Toda resposta factual cita a fonte da base de conhecimento.
- Escalonamento automático para humano em: menção a cancelamento, reclamação em órgão de defesa do consumidor, ameaça jurídica, dois "não resolveu" seguidos, ou baixa confiança na recuperação.
- Filtro de PII na saída (não repetir CPF completo).
- **Todo prompt e resposta ficam em `ai_interactions`** com custo e latência — é auditoria e é a base do conjunto de avaliação.
- Conjunto de avaliação com ~100 perguntas reais; nenhuma mudança de prompt sobe sem rodar a bateria.

### 8.4 Custo

Cache semântico em Redis para perguntas repetidas (uma boa fatia das dúvidas é a mesma), roteamento por complexidade (modelo menor para FAQ, maior para diagnóstico) e teto de gasto diário com alerta.

---

## 9. Sorteios auditáveis

Esta é a parte com maior risco reputacional e jurídico. Um sorteio que o cliente não consegue verificar destrói a confiança na campanha inteira.

### 9.1 Elegibilidade

Snapshot imutável no momento do fechamento: contratos **ativos, adimplentes e com app ativo** (instalação vista nos últimos 30 dias). O snapshot vira CSV, o SHA-256 dele é publicado no app, e os números de bilhete são atribuídos em ordem determinística.

### 9.2 Sorteio verificável (commit-reveal + entropia pública)

1. **Antes** do período: publicar no app o `sha256(seed_secreta)` e o regulamento. O seed ainda não é revelado.
2. **Fechamento:** publicar a contagem de participantes e o hash do snapshot.
3. **Sorteio:** número vencedor = `HMAC(seed_secreta, entropia_pública) mod N`, onde a entropia pública é o resultado da Loteria Federal da data — ninguém, nem a empresa, consegue prever ou manipular.
4. **Revelação:** publicar o seed. Qualquer cliente recalcula e confere que o hash publicado no passo 1 bate e que o vencedor é o que saiu.
5. Tudo isso em `raffle_results.proof` e no `audit_log`.

### 9.3 Jurídico — bloqueante

> Distribuição gratuita de prêmios mediante sorteio vinculada a serviço contratado é **promoção comercial** e, no Brasil, depende de **autorização prévia** da Secretaria de Prêmios e Apostas (Ministério da Fazenda), com regulamento, comprovação da origem dos prêmios e prestação de contas. Rodar sem autorização expõe a empresa a multa e à anulação da campanha.
>
> **Ação:** protocolar a autorização **antes** de a campanha ir ao ar. O desenvolvimento pode seguir em paralelo, mas o botão só é liberado com o número da autorização cadastrado no `raffles.rules_md`. Vale também para as campanhas de produtos de parceiros em datas comemorativas.

### 9.4 Comunicação da campanha

O que faz o cliente instalar e manter o app não é o mecanismo, é a clareza. Na tela do sorteio, sempre visível:
- **o prêmio**, com foto e valor;
- **quantos bilhetes eu tenho** e **por quê** ("1 por contrato adimplente + 1 pela indicação convertida");
- **data do sorteio**, em contagem regressiva;
- **o que eu preciso fazer para continuar participando** ("manter as faturas em dia");
- **quem ganhou nos meses anteriores**, com o link da verificação.

---

## 10. Clube de Cupons

**Fluxo:** cliente navega por categoria -> vê a oferta -> resgata -> recebe código único + QR com validade -> compra no parceiro -> parceiro valida no painel/app do parceiro -> baixa do cupom.

- Código = HMAC derivado de `(offer_id, customer_id, nonce)` — impossível de adivinhar, validável off-line pelo parceiro.
- Cota total e cota por cliente aplicadas por **constraint no banco**, não por `if` na aplicação (senão dois toques simultâneos furam a cota).
- **Chat com o parceiro em canal isolado:** o parceiro vê primeiro nome e o código do cupom. Não vê CPF, endereço, telefone nem contrato. Isolamento garantido por RLS.
- Painel do parceiro: ofertas, resgates, taxa de conversão, exportação.
- Onboarding do parceiro com contrato assinado e aceite de termos (prevê o tratamento de dados entre controladores).

---

## 11. Vídeos privados e manual do assinante

- Transcodificação para **HLS** por worker (ffmpeg), múltiplas qualidades para quem está em 4G.
- Acesso por **token assinado de curta duração**, emitido só para contrato ativo; o token carrega `customer_id` e expira em minutos.
- **Marca d'água dinâmica** com o ID da instalação, que inibe redistribuição.
- Sem CDN própria, servir vídeo do datacenter do provedor satura o link de saída. **Recomendação:** mesmo com o restante on-prem, colocar o vídeo atrás de uma CDN (é conteúdo público-para-clientes, não dado sensível) ou dedicar um link separado.
- Manual do assinante: conteúdo em Markdown no CMS, versionado, com busca e "isto resolveu seu problema?" alimentando a base da IA.

---

## 12. Indique e Ganhe

- Código de indicação por cliente (curto, legível: `UPD-J4K9`), com link e compartilhamento nativo.
- O indicado entra com o código; o vínculo é gravado por `doc_hash` (não guardamos o CPF de quem ainda não é cliente).
- Recompensa só após **contrato ativo + primeira fatura paga** — evita fraude de indicação circular.
- Antifraude: bloquear autoindicação (mesmo documento, mesmo endereço, mesmo dispositivo) e limitar indicações por período.
- Tela de acompanhamento: "3 indicações, 1 virou cliente, R$ 50 de crédito na próxima fatura" — visibilidade é o que sustenta o programa.

---

## 13. UI/UX

### 13.1 Princípios

1. **Três toques até o atendimento.** Abrir o app -> escolher o canal -> descrever. Nada de menu dentro de menu.
2. **O app não é um site.** Botões grandes (mín. 48 dp), rótulos em linguagem de cliente, não de NOC: "Minha internet está lenta", não "Diagnóstico de camada física".
3. **Estado sempre visível.** O cliente precisa saber se a mensagem saiu, se o técnico está digitando, quanto falta na fila.
4. **Falhar bem.** Sem rede, a mensagem entra numa fila local e sobe sozinha depois. O cliente nunca perde o áudio que gravou.

### 13.2 Tela inicial

```
┌──────────────────────────────┐
│  Olá, Maria   [protocolo →]  │
│  Plano 500 Mega · Ativo      │
├──────────────────────────────┤
│  ⚠ Instabilidade no seu bairro│  ← banner só quando houver incidente
├──────────────────────────────┤
│  Como podemos ajudar?        │
│  ┌────────┐ ┌────────┐       │
│  │Suporte │ │Financ. │       │
│  └────────┘ └────────┘       │
│  ┌────────┐ ┌────────┐       │
│  │ Vendas │ │  SAC   │       │
│  └────────┘ └────────┘       │
│  ┌────────┐ ┌────────┐       │
│  │Indicar │ │Cancelar│       │
│  └────────┘ └────────┘       │
├──────────────────────────────┤
│  🎁 Sorteio de setembro       │
│  Você tem 2 bilhetes · 12 dias│
├──────────────────────────────┤
│ [Início][Clube][Vídeos][Perfil]│
└──────────────────────────────┘
```

- **Cancelamento não fica escondido.** Esconder gera reclamação em órgão de defesa do consumidor. Ele abre um fluxo de retenção honesto: entender o motivo, oferecer alternativa, e seguir com o cancelamento se o cliente insistir.
- **CNPJ prioritário:** ao identificar CNPJ em suporte ou vendas, o app mostra selo "Atendimento Empresarial" e a fila do atendente marca `priority = 1`. A promessa tem que ser verdadeira — sem atendente dedicado no turno, o selo vira frustração.

### 13.3 Chat

Barra de composição com texto, **áudio segurando o botão** (com visualização de onda e opção de cancelar deslizando), câmera e galeria. Envio otimista com estados claros: enviando / enviado / entregue / lido. Mensagens do sistema ("Seu aparelho foi reiniciado às 14:32") em estilo distinto das do atendente.

### 13.4 Histórico de conversa — decisão do documento original

> "Registros de mensagens: ficar no chat para a empresa; para o cliente só se fizer sentido, ou ele recebe por e-mail o backup da conversa."

Implementação:
- A empresa retém **tudo** pelo prazo legal.
- O cliente vê **os chamados dos últimos 90 dias** no app (o suficiente para "o que eu falei semana passada?").
- Ao fechar o chamado, o app oferece **"receber esta conversa por e-mail"**: gera PDF com protocolo, transcrição e mídias, e envia por link assinado de 7 dias.
- O cliente pode pedir o histórico completo a qualquer momento (é direito de acesso da LGPD, então precisa existir de qualquer forma).

### 13.5 Acessibilidade e design system

- **WCAG 2.2 AA**: contraste 4.5:1, alvos de toque de 48 dp, foco visível, hierarquia de cabeçalhos, rótulos em todo campo.
- Suporte a fonte aumentada do sistema (a base de assinantes tem idosos — testar em 200%).
- `Semantics` do Flutter em ícones e botões, para TalkBack/VoiceOver.
- Áudio **sempre com transcrição** — resolve acessibilidade e alimenta a busca.
- Tema claro e escuro a partir dos tokens já existentes em `noc_theme.dart`, unificados entre app do cliente e console do atendente.
- Modo econômico em 4G: não baixar vídeo nem mídia pesada automaticamente.

---

## 14. Escalabilidade e desempenho

### 14.1 Metas

| Métrica | Alvo |
|---|---|
| p95 de API (leitura) | < 200 ms |
| p95 de entrega de mensagem no chat | < 500 ms |
| Conexões WebSocket simultâneas | 20 000 por nó |
| Disponibilidade mensal | 99,9% (~43 min de indisponibilidade) |
| Tempo de partida a frio do app | < 2 s |

Dimensionamento: para uma base de 30 mil assinantes, o pico realista é de 3% a 5% simultâneos (~1 500 conexões). A arquitetura acima tem folga de uma ordem de grandeza — o objetivo é não precisar redesenhar quando a base dobrar.

### 14.2 Alavancas

- **Stateless em tudo que atende requisição**: escala horizontal por réplica; sessão no Redis, nunca em memória de processo.
- **PgBouncer em modo transaction**: 3 mil conexões de aplicação viram 100 no Postgres.
- **Réplicas de leitura** para relatórios e console; escrita só no primário.
- **Índices parciais** para as filas quentes (já na §4.2) e `BRIN` nas tabelas temporais.
- **Views materializadas** para os painéis gerenciais, atualizadas de 5 em 5 min — nenhum dashboard roda agregação em tabela quente.
- **Cache em camadas**: HTTP (ETag) -> Redis (dados do IXC, 60 s) -> aplicação.
- **Filas com prioridade** (BullMQ): ações do cliente na frente de sincronização em lote.
- **Backpressure**: se a fila do GenieACS passar de N itens, a UI informa espera em vez de aceitar em silêncio.
- **Paginação por cursor** em todas as listagens (nada de `OFFSET` grande).
- No Flutter: `ListView.builder` com janela, cache de imagem em disco, banco local (Drift/Isar) para leitura off-line do histórico.

### 14.3 Alta disponibilidade on-prem

Mínimo viável: 3 nós de aplicação, Patroni com 1 primário + 2 réplicas e failover automático, Redis Sentinel, MinIO com 4 nós em erasure coding, HAProxy em par com VIP (keepalived). Manutenção sem janela: *rolling deploy* com health check e migrations compatíveis com as duas versões (expand / contract).

---

## 15. Observabilidade e operação

- **OpenTelemetry** ponta a ponta (app -> API -> fila -> integração), com `request_id` correlacionando tudo.
- Métricas no Prometheus + Grafana; logs estruturados JSON no Loki; traces no Tempo; erros no Sentry (app e backend).
- **SLOs com orçamento de erro**, alertando por sintoma (taxa de erro, latência, fila crescendo), não por CPU.
- Painéis de negócio na mesma stack: chamados por canal, tempo de primeira resposta, SLA do CNPJ, resgates de cupom, instalações ativas do app.
- **Runbooks** por alerta e plantão definido. Alerta sem runbook é alerta ignorado.
- Backup: pgBackRest (full semanal + incremental diário + WAL contínuo), MinIO replicado, **teste de restauração trimestral com evidência registrada**.
- DR: RPO ≤ 5 min, RTO ≤ 1 h, procedimento escrito e ensaiado.

---

## 16. Engenharia e qualidade

- **Monorepo** (pnpm + Turborepo): `apps/api`, `apps/ws`, `apps/admin`, `apps/mobile` (Flutter), `packages/contracts` (tipos e schemas Zod compartilhados), `packages/ui`.
- **Contrato primeiro**: OpenAPI gerado do Nest; cliente Dart gerado a partir dele. Sem tipo escrito à mão dos dois lados.
- Testes: unitários nas regras de negócio (meta 80% nos módulos de domínio), integração com Testcontainers (Postgres real, nada de mock de banco), e2e nos fluxos críticos (abrir chamado, liberar 48 h, resgatar cupom, sortear), carga com k6 antes do go-live.
- CI: lint -> tipos -> testes -> `npm audit` + Trivy + SAST -> build -> deploy em staging -> smoke. Branch protegida, PR com revisão obrigatória.
- Migrations versionadas e reversíveis; nenhuma alteração destrutiva sem duas etapas.
- Ambientes: dev / staging (dados mascarados, **nunca** cópia crua de produção) / produção.
- Feature flags para ligar módulos por fase e fazer rollout gradual.

---

## 17. Roadmap

Estimativas para um time de 4 a 5 pessoas (2 back, 1 Flutter, 1 infra/SRE meio-período, 1 produto/design meio-período).

| Fase | Duração | Entrega | Critério de aceite |
|---|---|---|---|
| **0 — Fundação** | 2 sem | Monorepo, CI/CD, Patroni, Redis, MinIO, Vault, esquema base, `audit_log`, OTel | Deploy automatizado em staging; restauração de backup testada |
| **1 — Atendimento (MVP)** | 6 sem | Login com OTP, 6 canais, chat em tempo real, mídia, protocolo, prioridade CNPJ, push + fallback SMS, console do atendente | 50 clientes-piloto; p95 de mensagem < 500 ms; leitura de push > 80% |
| **2 — Autoatendimento** | 4 sem | Reboot, senha Wi-Fi, liberação 48 h, speedtest, Meu Wi-Fi, status de serviços | Queda mensurável de chamados de suporte nível 1; 100% das ações no `audit_log` |
| **3 — Conteúdo + IA** | 4 sem | Base de conhecimento, RAG com ferramentas, vídeos privados, manual, planos | ≥ 60% de resolução sem humano no conjunto de avaliação; zero ação sensível sem confirmação |
| **4 — Clube de Cupons** | 5 sem | Parceiros, ofertas, resgate, painel do parceiro, chat isolado | 10 parceiros ativos; isolamento validado por teste de RLS |
| **5 — Sorteios + Indicação** | 4 sem | Sorteio verificável, snapshots, indique e ganhe, campanha | Autorização do sorteio protocolada; verificação pública funcionando |
| **6 — Endurecimento** | 3 sem | Pentest, teste de carga, adequação LGPD, runbooks, DR | Achados críticos e altos corrigidos; k6 no dobro do pico projetado |

**Total: ~28 semanas** até a plataforma completa, com o MVP de atendimento em produção na semana 8.

---

## 18. Riscos

| Risco | Impacto | Mitigação |
|---|---|---|
| Cliente não migra do WhatsApp | Alto | Push confiável + fallback SMS; sorteio e cupons como isca de instalação; QR na fatura; medir instalação ativa semanalmente |
| Sorteio sem autorização legal | Alto | Protocolar antes; botão travado por *feature flag* até o número sair |
| IXC indisponível em horário de pico | Alto | Circuit breaker, cache, fila com repetição; a UI degrada mas o app não cai |
| Poucos parceiros no Clube | Médio | Só lançar a aba com 10 parceiros assinados; começar por um bairro |
| Vídeo saturando o link do provedor | Médio | CDN ou link dedicado; qualidade adaptativa; sem autoplay em 4G |
| IA respondendo valor errado de fatura | Alto | Dado financeiro só por ferramenta; nunca da memória do modelo; avaliação obrigatória por release |
| Operação on-prem sem plantão | Alto | HA real desde a fase 0; runbooks; contrato de suporte para o banco |
| Vazamento de dado de assinante | Crítico | Cifra por campo, RLS, mascaramento, auditoria, pentest, plano de incidente |

---

## 19. Próximos passos (próximas 2 semanas)

1. **Confirmar com o financeiro** as regras da liberação de 48 h (quantidade, carência, bloqueios) — §4.3.
2. **Acionar o jurídico** sobre a autorização do sorteio e sobre os prazos legais de retenção — §6.3 e §9.3.
3. **Levantar o inventário do IXC**: endpoints disponíveis, existência de webhook, limites de requisição.
4. **Revisar e rotacionar segredos** hoje no disco (`IANOC/ianoc-agent/backend/.env`) antes de qualquer commit.
5. **Decidir o destino de `chat/` e `chatbot/`**: o novo app do assinante nasce de `chat/` (já é o app do cliente) e `chatbot/` vira o console do atendente, ou parte para uma base nova reaproveitando componentes. Recomendação: evoluir `chat/`, que já tem áudio, imagem e tema.
6. **Fase 0**: subir o monorepo, o CI e o esquema inicial com `audit_log` desde o primeiro commit — auditoria adicionada depois nunca cobre o passado.
7. **Protótipo navegável** das 6 telas principais para validar com 5 clientes reais antes de codar a fase 1.

---

## 20. Pendências que dependem de decisão do negócio

- Prêmio e periodicidade do sorteio (o valor do prêmio define o esforço de campanha).
- Valor da recompensa do Indique e Ganhe (crédito em fatura x prêmio).
- SLA prometido ao cliente CNPJ e se haverá atendente dedicado.
- Lista inicial de parceiros do Clube e modelo comercial (gratuito, taxa fixa, comissão).
- Prazo de retenção do histórico visível ao cliente (proposta: 90 dias).
- Provedor de SMS para OTP e fallback (custo por mensagem entra no orçamento mensal).
