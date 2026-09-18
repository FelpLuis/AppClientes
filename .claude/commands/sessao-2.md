---
description: Sessão 2 — Atendimento no backend — OTP, JWT, chamados, chat por WebSocket e mídia
---

# Sessão 2 — Atendimento (backend)

Leia `CLAUDE.md`, `docs/PROGRESSO.md` e §6.1, §6.2 e §6.4 de `docs/plano-de-acao.md`.
Confirme que a sessão 1 está verde (`pnpm check` e o verificador de auditoria).

## Objetivo

O núcleo do produto funcionando por API, testável sem nenhuma tela. Quando esta sessão
fecha, o app da sessão 3 vira só a casca.

## Tarefas, nesta ordem

1. **Identidade** (`apps/api/src/auth`)
   - `POST /auth/otp` → recebe documento, encontra o cliente por `doc_hash`, gera OTP.
     Em dev, código fixo `000000` e envio para o Mailpit. **Resposta idêntica quando o
     documento não existe** — senão a rota vira consulta de base de clientes.
   - `POST /auth/verify` → JWT de 15 min + refresh de 30 dias vinculado ao dispositivo.
   - `POST /auth/refresh` com rotação e **detecção de reuso**: token reaproveitado revoga
     a família inteira.
   - Limite de 5 OTP por hora por documento e por IP.
   - Registra em `app_installs` (o "ID do app" que o sorteio usa depois).
   - Auditar: `auth.otp_requested`, `auth.login`, `auth.refresh_reuse_detected`.

2. **RLS de verdade**
   - Middleware que abre a transação com `SET LOCAL app.customer_id`.
   - Teste que prova o isolamento: cliente A consultando o chamado de B recebe 404, não 403
     (403 confirma a existência do recurso).

3. **Chamados** (`apps/api/src/tickets`)
   - `POST /tickets` com canal entre os 6; protocolo `AAAAMMDD-NNNNNN` gerado por sequence
     (sem corrida).
   - **Prioridade:** CNPJ em `vendas` ou `suporte` → `priority = 1`. Regra isolada em
     `PriorityPolicy`, com teste por canal e tipo de documento.
   - Fluxo de retenção em `cancelamento`: registra motivo antes de abrir.
   - `GET /tickets` do cliente (90 dias) e `GET /tickets/queue` do atendente (ordenada por
     prioridade e depois por abertura, usando o índice parcial da sessão 1).
   - `POST /tickets/:id/close` + geração do PDF da conversa e envio por e-mail
     (link assinado de 7 dias) — §13.4 do plano.

4. **Mensagens e tempo real** (`apps/ws`)
   - `POST /tickets/:id/messages`; entrega por WebSocket com adapter Redis.
   - Autenticação do socket por JWT no handshake, **nunca** token na query string.
   - Presença, "digitando", confirmação de leitura.
   - Reconexão com recuperação do que foi perdido por cursor.

5. **Mídia** (§6.4)
   - `POST /media/presign` → URL do MinIO válida por 5 min.
   - `POST /media/confirm` → valida **magic bytes** (não a extensão), tamanho e duração,
     calcula SHA-256, deduplica, enfileira o pós-processamento.
   - Worker: remoção de EXIF, miniatura, transcodificação de áudio.
   - Entrega por URL assinada de 60 s. Nenhum bucket público.

6. **Transversais**
   - `Idempotency-Key` em toda escrita, com registro em Redis por 24 h.
   - Rate limit por rota sensível.
   - `packages/contracts`: schemas Zod compartilhados, fonte única de verdade dos tipos.

## Critérios de aceite

Teste e2e (`apps/api/test/atendimento.e2e-spec.ts`) que faz, contra o Postgres do compose:

1. OTP → login → chamado em `suporte` → protocolo devolvido;
2. envia texto e uma foto (upload real no MinIO);
3. um segundo socket recebe a mensagem em menos de 500 ms;
4. cliente CNPJ abre chamado e **aparece acima** do anterior na fila;
5. cliente B recebe 404 no chamado de A;
6. a mesma requisição repetida com o mesmo `Idempotency-Key` não duplica;
7. `verificar-auditoria.ts` continua íntegro e os eventos esperados estão lá.

## Não faça

Flutter, console, IXC, GenieACS, IA. Sem tela nesta sessão.

## Linha de corte

Corte nesta ordem: PDF da conversa por e-mail, transcodificação de áudio, presença/digitando.
**Nunca corte** OTP, RLS, prioridade CNPJ, protocolo e auditoria.

## Ao terminar

Rode `/checkpoint`.
