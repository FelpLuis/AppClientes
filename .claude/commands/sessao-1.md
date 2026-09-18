---
description: Sessão 1 — Fundação — monorepo, infra local, esquema Postgres e auditoria encadeada
---

# Sessão 1 — Fundação

Leia `CLAUDE.md`, `docs/plano-de-acao.md` (§4, §5, §6) e `docs/PROGRESSO.md` antes de agir.

## Objetivo

Deixar de pé a infraestrutura e o **esquema definitivo do banco**. Este é o único trabalho
irreversível das 6 sessões: esquema errado aqui vira migration dolorosa depois. Nada de UI
nesta sessão.

## Tarefas, nesta ordem

1. **Monorepo**
   - pnpm workspaces + Turborepo. Pacotes: `apps/api`, `apps/ws`, `apps/admin`,
     `packages/contracts`, `packages/db`.
   - TypeScript strict em tudo. ESLint + Prettier. `.gitignore` cobrindo `.env`, `node_modules`,
     `dist`, `.turbo`.
   - Scripts na raiz: `dev`, `build`, `check`, `db:migrate`, `db:seed`, `test`.

2. **Infra local** — `docker-compose.yml` já existe na raiz; valide que sobe e conecte a ele.
   Postgres 16 com pgvector (5432), Redis 7 (6379), MinIO (9000/9001), Mailpit (8025).

3. **Esquema Prisma** em `packages/db` — implemente §4 de `docs/plano-de-acao.md`:
   `customers`, `contracts`, `plans`, `app_installs`, `staff_users`, `roles`, `tickets`,
   `messages`, `media_objects`, `device_actions`, `trust_releases`, `partners`, `offers`,
   `coupons`, `raffles`, `raffle_snapshots`, `raffle_entries`, `raffle_results`, `referrals`,
   `videos`, `video_views`, `consents`, `ai_interactions`, `audit_log`, `outbox`.
   - `uuid v7` como PK. `timestamptz` sempre.
   - Prisma não cria partição nem RLS: escreva **SQL manual** em
     `packages/db/migrations/manual/` para o particionamento mensal de `messages`, os
     índices parciais, as políticas de RLS e o `REVOKE UPDATE, DELETE ON audit_log`.
   - Crie as partições dos próximos 12 meses e um job de criação antecipada.

4. **Cripto de campo** em `packages/db/src/crypto.ts`
   - `encryptField` / `decryptField` com AES-256-GCM.
   - `hashDoc` com HMAC-SHA256 e *pepper* separado da chave de cifra.
   - Chaves vêm de env (na demo) com a interface pronta para o Vault depois.
   - Teste unitário: ida e volta, e documentos iguais gerando o mesmo hash.

5. **Auditoria encadeada** em `packages/db/src/audit.ts`
   - `appendAudit(tx, evento)` calculando `hash = sha256(prev_hash || payload canônico)`.
   - **Grava na mesma transação do negócio** — se a regra falha, a auditoria não fica órfã.
   - Serialização canônica estável (chaves ordenadas), senão o hash não reproduz.
   - `scripts/verificar-auditoria.ts`: relê a cadeia inteira e falha se algum elo quebrar.

6. **Seed** (`packages/db/src/seed.ts`), determinístico com semente fixa
   - 300 clientes: 270 CPF e 30 CNPJ; ~15% inadimplentes; planos de 300/500/700 Mega.
   - Contratos coerentes com os clientes, instalações de app para ~80%.
   - 5 atendentes com papéis distintos.
   - Documentos válidos gerados por algoritmo (não use CPF real de ninguém).

7. **API Nest** (`apps/api`)
   - Bootstrap, config validada por Zod na partida (falha cedo se faltar env),
     `GET /health` checando Postgres, Redis e MinIO, Swagger em `/docs`,
     logger estruturado JSON com `request_id`, tratamento global de erro que **nunca**
     vaza documento nem stack para o cliente.

## Critérios de aceite

Tudo isto tem que passar antes de encerrar:

```bash
docker compose up -d
pnpm install && pnpm db:migrate && pnpm db:seed
pnpm check                              # lint + tipos + testes verdes
pnpm dev                                # api sobe
curl localhost:3000/health              # 200 com os 3 serviços ok
pnpm tsx scripts/verificar-auditoria.ts # cadeia íntegra
```

Confira também: `\d+ messages` mostra partições; `SELECT * FROM customers LIMIT 1` traz
`doc_enc` ilegível; `UPDATE audit_log SET action='x'` é recusado.

## Não faça

Tela, endpoint de negócio, integração externa, autenticação. Isso é da sessão 2.

## Linha de corte

Se o tempo apertar, corte nesta ordem: Mailpit, pgvector (voltam na sessão 6), Swagger,
volume do seed (60 clientes bastam). **Nunca corte** o esquema, a RLS, a cripto de campo
ou a auditoria encadeada.

## Ao terminar

Rode `/checkpoint`.
