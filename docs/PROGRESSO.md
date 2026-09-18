# Progresso

> Estado real do projeto. Lido no início de toda sessão, atualizado por `/checkpoint` no fim.
> Regra: só marque como pronto o que você **executou e viu funcionar**.

## Sessão atual

**Concluída:** Sessão 1 — Fundação (18/09/2026)
**Próxima:** Sessão 2 — Atendimento no backend (`/sessao-2`)

**Primeiro passo concreto:** criar `apps/api/src/auth/` com o fluxo de OTP —
`POST /auth/otp` (documento → `hashDoc()` de `@updown/db` para achar o cliente,
código para o Mailpit em dev, limite de 5/hora do `.env`) e `POST /auth/otp/verificar`
(devolve JWT de 15 min + refresh rotativo de 30 dias vinculado ao `app_installs.id`).
Duas coisas já prontas que precisam ser usadas desde a primeira rota:
`PipeZod` (`apps/api/src/comum/pipe-zod.ts`) em 100% dos DTOs e `appendAudit()` na
**mesma transação** do login.

**Decisão pendente que bloqueia o código da sessão 2:** nenhuma. A tabela
`idempotency_keys` já existe e o middleware de `Idempotency-Key` pode ser escrito direto.

## Situação por sessão

| # | Sessão | Estado | Demonstrável |
|---|---|---|---|
| 1 | Fundação | **pronta** | esquema, RLS, cripto de campo, auditoria encadeada, `/health` |
| 2 | Atendimento (backend) | não iniciada | — |
| 3 | App do assinante | não iniciada | — |
| 4 | Autoatendimento + console | não iniciada | — |
| 5 | Engajamento | não iniciada | — |
| 6 | IA + demonstração | não iniciada | — |

## Critérios de aceite da sessão 1

| Critério | Resultado |
|---|---|
| `docker compose up -d` | **passou** — 4 contêineres *healthy* |
| `pnpm install && pnpm db:migrate && pnpm db:seed` | **passou** — 11 migrations, 300 clientes em 5,2 s |
| `pnpm check` | **passou** — 17 tarefas, 51 testes verdes |
| `pnpm dev` | **passou** — api:3000, ws:3001, admin:3002 respondendo |
| `curl localhost:3000/health` | **passou** — 200 com Postgres, Redis e MinIO ok |
| `pnpm tsx scripts/verificar-auditoria.ts` | **passou** — cadeia íntegra, saída 0 |
| `\d+ messages` mostra partições | **passou** — 16 partições (2026-06 a 2027-09) |
| `SELECT * FROM customers LIMIT 1` traz `doc_enc` ilegível | **passou** — bytea AES-256-GCM |
| `UPDATE audit_log SET action='x'` é recusado | **passou** — negado para a aplicação e para o dono |

Teste extra, para provar que a verificação não é decorativa: adulteramos um evento
com o gatilho desligado e `verificar-auditoria.ts` apontou o `id` e o motivo, saindo
com código 1. Depois restauramos e a cadeia voltou a fechar.

## Cortado pela linha de corte

Nada. Todos os itens da sessão 1 entraram, inclusive Mailpit, pgvector e Swagger.

## Defeitos conhecidos

Nenhum defeito aberto. Três limitações conhecidas, todas com mitigação registrada:

- `[média]` Quem tem acesso de **dono do banco** consegue `ALTER TABLE audit_log
  DISABLE TRIGGER` e reescrever um evento. O gatilho protege a aplicação, não o DBA.
  A defesa real é a publicação diária do último hash fora do sistema (§5.1 do plano),
  que é trabalho da sessão 6. — `packages/db/migrations/manual/007_auditoria.sql` —
  visível na demo? não.
- `[baixa]` O hash da auditoria não reproduziria para número em notação exponencial
  (`1e21`), porque o JavaScript e o `jsonb` o escrevem diferente. Nenhum campo do
  domínio usa esse formato, e o verificador acusaria se passasse a usar.
  — `packages/db/src/audit.ts` — visível na demo? não.
- `[baixa]` `trust_releases_uma_ativa` garante uma liberação não revogada por contrato,
  mas não a janela de 48 h (o predicado precisaria de `now()`, que não é `IMMUTABLE`).
  A janela é regra de negócio e precisa de teste na sessão 4.
  — `packages/db/migrations/manual/004_autoatendimento.sql` — visível na demo? não.

## Decisões de arquitetura tomadas nesta sessão

- **Migrations em SQL escrito à mão**, aplicadas por `packages/db/src/migrate.ts` e
  registradas com checksum em `_migrations`, cada uma com `.down.sql`. O Prisma
  continua sendo o ORM e gera o client tipado, mas seu DSL não emite particionamento,
  RLS, gatilho de imutabilidade nem coluna `GENERATED`. Está explicado em
  `packages/db/README.md`.
- **Dois papéis de banco.** `updown` (dono) roda migration e seed; `updown_app`
  (`DATABASE_URL_APP`) é quem a API usa e está sujeito à RLS. O dono de uma tabela não
  é filtrado por política — sem essa separação a RLS seria enfeite. Conferido: sem
  contexto, `updown_app` vê 0 clientes; com `app.customer_id`, vê 1 de 300.
- **`uuidv7()` implementado em PL/pgSQL**, porque só o PostgreSQL 18 traz a função
  nativa. Trocar quando migrarmos — a assinatura é a mesma.
- **Validação com Zod, não class-validator.** Os schemas de `packages/contracts` já são
  Zod e servem à API, ao console e ao app; manter duas pilhas seria escrever a mesma
  regra em dois lugares. `PipeZod` faz a ponte com o NestJS.

## `TODO(negócio)` em aberto

Nenhum `TODO(negócio)` novo apareceu no código: a sessão 1 é esquema e infraestrutura,
e os valores sugeridos ficaram no `.env` (`TRUST_RELEASE_MAX_PER_YEAR=3`,
`TRUST_RELEASE_COOLDOWN_DAYS=30`, `CUSTOMER_HISTORY_DAYS=90`, `REFERRAL_REWARD_BRL=50`),
prontos para a regra que os consumir.

| Assunto | Valor usado enquanto não decidem | Quem decide | Cobra na sessão |
|---|---|---|---|
| Liberação de 48 h: quantidade, carência, bloqueios | 3 por ano, carência de 30 dias | Financeiro | 4 |
| Recompensa do indique-e-ganhe | R$ 50 de crédito em fatura | Comercial | 5 |
| SLA prometido ao CNPJ | primeira resposta em 5 min | Operação | 2 |
| Retenção do histórico visível ao cliente | 90 dias | Jurídico | 2 |
| Prêmio e periodicidade do sorteio | sorteio de exemplo na demo | Diretoria | 5 |

## Bloqueios externos

| Item | Status | Impacto |
|---|---|---|
| Autorização legal do sorteio (§9.3 do plano) | não protocolado | Sorteio fica travado por `RAFFLE_LIVE=false` até sair |
| Prazos legais de retenção (Marco Civil / Anatel) | não confirmado com jurídico | Define a retenção real; hoje a partição mensal já permite `DROP PARTITION` |
| Acesso de homologação ao IXC | não solicitado | Se o negócio exigir dado real, custa uma sessão inteira |

## Notas de ambiente (descobertas nesta sessão)

- As imagens do MinIO **saíram do Docker Hub**; o `docker-compose.yml` aponta para
  `quay.io/minio/minio` e `quay.io/minio/mc`.
- A imagem do Postgres não tem o locale `pt_BR.UTF-8` gerado. A colação pt-BR vem por
  **ICU** (`--locale-provider=icu --icu-locale=pt-BR`), que ordena nome com acento
  corretamente na fila do atendente.
- `corepack enable` falha sem permissão de administrador nesta máquina. Instale o pnpm
  com `npm i -g pnpm@9`.
