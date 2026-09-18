# App do Assinante — UpDown Internet

App do assinante de um provedor de internet: atendimento por chat, autoatendimento,
clube de cupons, sorteios e indique-e-ganhe.

Esta e a versao de **demonstracao para o setor de negocios**, com banco real e
integracoes falsas. Nao e piloto em producao.

## Comecar do zero

```powershell
.\scripts\bootstrap.ps1 -ComDados
```

O script confere pre-requisitos, gera o `.env` com chaves fortes, sobe a infra do
`docker compose` e aplica migrations e seed.

## Dia a dia

```bash
pnpm dev            # api (3000) + ws (3001) + admin (3002)
pnpm check          # lint + tipos + testes
pnpm db:migrate     # aplica migrations pendentes
pnpm db:seed        # recarrega os dados de demonstracao
pnpm tsx scripts/verificar-auditoria.ts   # confere a cadeia do audit_log
```

| Servico | Onde |
|---|---|
| API + Swagger | http://localhost:3000 · http://localhost:3000/docs |
| WebSocket | ws://localhost:3001/ws |
| Console do atendente | http://localhost:3002 |
| MinIO (console) | http://localhost:9001 |
| Mailpit | http://localhost:8025 |

## Estrutura

```
apps/api             NestJS — REST + OpenAPI
apps/ws              gateway WebSocket
apps/admin           Next.js — console do atendente
apps/mobile          Flutter — app do assinante (sessao 3)
packages/contracts   tipos e schemas Zod compartilhados
packages/db          esquema, migrations, cripto de campo, auditoria
docs/                plano, progresso, roteiro de demonstracao
scripts/             bootstrap e verificacao
```

## Onde ler antes de mexer

- `CLAUDE.md` — invariantes que nao se negociam.
- `docs/PROGRESSO.md` — o que esta pronto de verdade.
- `packages/db/README.md` — por que as migrations sao SQL escrito a mao.
