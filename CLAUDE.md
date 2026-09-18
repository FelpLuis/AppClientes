# App do Assinante — UpDown Internet

Contexto lido automaticamente em toda sessão do Claude Code. Mantenha curto e verdadeiro.

## O que é

App do assinante de um provedor de internet: atendimento por chat, autoatendimento
(reiniciar aparelho, trocar senha do Wi-Fi, liberar sinal por 48 h), clube de cupons de
comércios locais, sorteios para adimplentes e indique-e-ganhe.

Plano completo: `docs/plano-de-acao.md`. Plano das 6 sessões: `docs/plano-6-sessoes.md`.
Estado atual: `docs/PROGRESSO.md` — **leia antes de começar e atualize antes de terminar.**

## Objetivo imediato

Primeira versão **para aprovação do setor de negócios** em 6 sessões. É uma demonstração
funcional com banco real, não um piloto em produção. Critério de sucesso: um diretor
consegue percorrer o app inteiro e entender o valor sem que ninguém precise explicar.

## Stack

| Camada | Escolha |
|---|---|
| API | NestJS 10 + TypeScript (strict) |
| Banco | PostgreSQL 16 + pgvector, migrations com Prisma |
| Fila / cache | Redis 7 + BullMQ |
| Mídia | MinIO (S3-compatível), URLs pré-assinadas |
| Tempo real | WebSocket (`ws-gw`) com adapter Redis |
| App cliente | Flutter (evolução de `../chat/`) |
| Console do atendente | Next.js 15 + Tailwind |
| Monorepo | pnpm workspaces + Turborepo |

## Estrutura

```
App/
├── apps/api          NestJS — REST + OpenAPI
├── apps/ws           WebSocket gateway
├── apps/admin        Next.js — console do atendente
├── apps/mobile       Flutter — app do assinante
├── packages/contracts  tipos + schemas Zod compartilhados
├── packages/db       Prisma schema, migrations, seed
├── docs/             plano, progresso, roteiro de demo
└── scripts/          bootstrap e verificação
```

## Invariantes — não negociáveis

1. **Toda ação sensível grava em `audit_log`** com `prev_hash`/`hash` encadeados.
   Ações sensíveis: reboot, troca de senha Wi-Fi, liberação de 48 h, resgate de cupom,
   sorteio, leitura de documento desmascarado, login e alteração de permissão.
2. **A senha do Wi-Fi nunca é persistida nem logada.** Só o hash do payload, para auditoria.
3. **Toda escrita aceita `Idempotency-Key`.** Duplo toque não pode gerar duas liberações.
4. **Nenhuma chamada externa (IXC, GenieACS, LLM) dentro do ciclo de request.** Vai para
   fila e o app acompanha por WebSocket.
5. **Documento (CPF/CNPJ) cifrado em repouso** (`doc_enc`) e buscado por `doc_hash` (HMAC).
   Nunca guarde o documento em claro, nem em log, nem em mensagem de erro.
6. **Nenhum `WHERE customer_id` confiado só à aplicação** — RLS ligada nas tabelas de dado
   do assinante.
7. **Nenhum segredo commitado.** `.env` fica fora do git; use `.env.example`.
8. **A IA sugere, o cliente confirma.** Nenhuma ação de rede ou financeira executa sem
   confirmação explícita na tela.

## O que é mock nesta versão (e precisa ficar óbvio)

`IxcAdapter` e `GenieAcsAdapter` são implementações falsas com latência e falha simuladas,
atrás da mesma interface que a versão real vai usar. Trocar por real é implementar a
interface, não reescrever o domínio.

Todo dado simulado aparece na UI com o selo **"DEMO"**. Um diretor nunca pode confundir
fatura de mentira com fatura real.

## Convenções

- Commits em português, no imperativo: `adiciona fila priorizada de tickets`.
- Sem `any`. DTO validado com Zod/class-validator em 100% das rotas.
- Testes: regra de negócio tem teste unitário; fluxo crítico tem e2e. Nada de mock de banco
  — use Testcontainers ou o Postgres do compose.
- Migration sempre versionada e reversível.
- Mensagem de erro para o cliente é em português e sem jargão.

## Comandos

```bash
pnpm dev            # sobe api + ws + admin
pnpm db:migrate     # aplica migrations
pnpm db:seed        # popula dados de demonstração
pnpm test           # testes
pnpm check          # lint + tipos + testes
```

Infra local: `docker compose up -d` (Postgres 5432, Redis 6379, MinIO 9000/9001, Mailpit 8025).

## Pendências do negócio (não invente resposta)

Se uma destas bloquear o código, use o valor sugerido, **marque com `TODO(negócio)` e
registre em `docs/PROGRESSO.md`**:

- Regras da liberação de 48 h (sugestão: 3 por ano, carência de 30 dias).
- Valor da recompensa do indique-e-ganhe (sugestão: R$ 50 de crédito).
- SLA prometido ao cliente CNPJ (sugestão: primeira resposta em 5 min).
- Retenção do histórico visível ao cliente (sugestão: 90 dias).
