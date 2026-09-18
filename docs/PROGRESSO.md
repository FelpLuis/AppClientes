# Progresso

> Estado real do projeto. Lido no início de toda sessão, atualizado por `/checkpoint` no fim.
> Regra: só marque como pronto o que você **executou e viu funcionar**.

## Sessão atual

**Concluída:** Sessão 2 — Atendimento no backend (18/09/2026)
**Próxima:** Sessão 3 — App do assinante em Flutter (`/sessao-3`)

**Primeiro passo concreto:** criar `apps/mobile/` a partir de `../chat/` e ligar a tela de
login em `POST /auth/otp` → `POST /auth/verify`. O contrato já está tipado em
`packages/contracts/src/auth.ts` — o app manda `documento` (só dígitos) e `aparelho`
(impressão estável do aparelho, mínimo 8 caracteres), e recebe `accessToken` (15 min),
`refreshToken` (30 dias) e `appInstallId`. Em desenvolvimento o código é sempre `000000`
e também chega no Mailpit (http://localhost:8025).

Para testar o app contra a API: `pnpm tsx scripts/documentos-de-demo.ts` imprime CPFs e
CNPJs válidos da base de demonstração.

**Duas coisas que o app precisa respeitar desde a primeira tela:**
- o refresh é **rotativo**: guarde sempre o último `refreshToken` recebido e nunca
  reenvie um já usado — o servidor derruba a sessão inteira ao detectar reuso;
- toda escrita aceita `Idempotency-Key`; o app deve gerar uma por ação do usuário, para
  que o duplo toque não abra dois chamados.

## Situação por sessão

| # | Sessão | Estado | Demonstrável |
|---|---|---|---|
| 1 | Fundação | **pronta** | esquema, RLS, cripto de campo, auditoria encadeada, `/health` |
| 2 | Atendimento (backend) | **pronta** | login por OTP, chamado com protocolo, chat em tempo real, mídia |
| 3 | App do assinante | não iniciada | — |
| 4 | Autoatendimento + console | não iniciada | — |
| 5 | Engajamento | não iniciada | — |
| 6 | IA + demonstração | não iniciada | — |

## Critérios de aceite da sessão 2

O e2e é `apps/api/test/atendimento.e2e-spec.ts` — 25 testes contra o Postgres, o Redis,
o MinIO e o ws-gw do compose. Rodar com `pnpm dev:ws && pnpm test:e2e`.

| # | Critério | Resultado |
|---|---|---|
| 1 | OTP → login → chamado em `suporte` → protocolo devolvido | **passou** — `20260918-NNNNNN` |
| 2 | Envia texto e uma foto (upload real no MinIO) | **passou** — presign, PUT direto, confirm |
| 3 | Segundo socket recebe a mensagem em menos de 500 ms | **passou** |
| 4 | CNPJ abre chamado e aparece **acima** do anterior na fila | **passou parcialmente** — ver abaixo |
| 5 | Cliente B recebe 404 no chamado de A | **passou** — 404 em ler, listar e responder |
| 6 | Mesma requisição com o mesmo `Idempotency-Key` não duplica | **passou** — e corpo diferente dá 409 |
| 7 | `verificar-auditoria.ts` íntegro e eventos esperados presentes | **passou** — 165 eventos, cadeia fecha |

**Sobre o critério 4 — o que exatamente foi verificado.** A prioridade é conferida ponta
a ponta por HTTP (o chamado do CNPJ volta com `prioridade: 1`, o do CPF com `3`), e a
ordenação da fila é exercitada chamando `TicketsService.fila()` com um ator `staff`
contra o Postgres real. **A fila não foi percorrida por HTTP** porque não existe
autenticação de atendente ainda — ela é da sessão 4. A ordenação, o índice parcial e o
mascaramento do documento testados são exatamente os que o console vai usar.

Além dos sete, o e2e cobre: recusa de arquivo cujo conteúdo não bate com o tipo
declarado, pós-processamento da mídia (varredura, EXIF, miniatura), limite de 5 OTP por
hora, rotação de refresh com detecção de reuso, confirmação de leitura e fechamento com
envio da conversa por e-mail.

`pnpm check`: 17 tarefas, 89 testes unitários verdes.

## Cortado pela linha de corte

| Item | Motivo | Volta em |
|---|---|---|
| Transcodificação de áudio | Depende de `ffmpeg`, que não está no compose. O áudio sobe, é validado por magic bytes e fica disponível no formato original — só não é normalizado. | Sessão 6, junto com a transcrição que o §13.5 exige por acessibilidade |

Nada mais foi cortado: PDF da conversa por e-mail e presença/digitando entraram.

## Defeitos conhecidos

- `[média]` **Não existe autenticação de atendente por HTTP.** `GET /tickets/queue` está
  no ar e funciona, mas hoje só um ator `staff` construído em código chega nela — um
  cliente autenticado recebe apenas os próprios chamados, porque a RLS filtra por
  `app.customer_id`. Senha Argon2id + TOTP são o §6.1 e são a primeira tarefa da sessão 4.
  — `apps/api/src/tickets/tickets.controller.ts` — visível na demo? não.
- `[baixa]` **Reserva de upload abandonada não é limpa.** Um `POST /media/presign` sem
  `confirm` deixa a linha em `pending` para sempre (6 no banco agora, todas de teste).
  Precisa de um job de expurgo por `created_at`. — `apps/api/src/midia/midia.service.ts` —
  visível na demo? não.
- `[baixa]` **A varredura antivírus é simulada.** `VarreduraService` recusa EICAR e
  assinatura de executável, mas não há ClamAV no compose. Está marcado como mock no
  próprio arquivo, como o `IxcAdapter`. — `apps/api/src/workers/varredura.service.ts` —
  visível na demo? não.
- `[baixa]` **O worker roda no mesmo processo da API.** Correto para a demonstração
  (um comando sobe tudo), errado para produção: uma imagem grande em processamento
  concorre com o atendimento. Separar é mudar o `main.ts`, não o desenho — o outbox e a
  fila já estão prontos. — `apps/api/src/workers/outbox.relay.ts` — visível na demo? não.

## Defeitos encontrados e corrigidos nesta sessão

Seis, quatro deles achados pelo próprio e2e. Ficam registrados porque são o tipo de erro
que volta:

1. **A revogação por reuso de refresh era desfeita.** O `throw` do 401 acontecia dentro
   da transação, então o Prisma fazia rollback da revogação da família e do evento de
   auditoria junto. O controle de segurança existia e não fazia nada: o token clonado
   continuava valendo. Agora a transação sempre fecha e o 401 é lançado fora dela.
2. **Todo erro de validação podia virar 500.** O filtro usava `instanceof ZodError`. Com
   duas cópias do zod resolvidas pelo pnpm — uma para `@updown/contracts`, outra para a
   API — a comparação dá falso. Agora o erro é reconhecido pela forma (`name` mais
   `issues`), com teste.
3. **`@UsePipes` no método validava o ator como se fosse o corpo.** O pipe se aplica a
   todos os argumentos do handler, inclusive `@AtorAtual()`, e o cliente recebia
   "campo obrigatório" sobre um campo que mandou certo. Os pipes passaram para o
   parâmetro, e o `PipeZod` agora acusa o uso errado com erro de programação.
4. **`UNIQUE (sha256)` em `media_objects` impedia a deduplicação que deveria servir.**
   A tabela tem uma linha por anexo, não por arquivo: dois clientes mandando o mesmo
   print são dois anexos com o mesmo conteúdo. Migration 013 troca por índice comum.
5. **Mídia recusada era apagada fisicamente** — e a aplicação nem tem permissão de
   `DELETE` (§4: exclusão lógica). Agora vira `scan_status = 'rejected'` com o motivo,
   que também é a prova de que alguém tentou.
6. **Config lida em decorator derrubava a API na partida.** Mesma armadilha da sessão 1:
   decorator é avaliado no import, antes de `carregarConfig()`. O `@LimiteDeTaxa` passou
   a aceitar função, e a armadilha está documentada no topo de `config.ts`.

## Decisões de arquitetura tomadas nesta sessão

- **Resposta do OTP idêntica para documento que existe e que não existe**, inclusive o
  destino, que é uma frase constante. Distinguir os dois casos transformaria a rota em
  consulta de base de assinantes.
- **Autorização viaja no envelope do evento.** A API publica `{ para: { customerId },
  evento }` no Redis; o ws-gw entrega comparando com a identidade do JWT do socket.
  Assim o gateway não precisa de acesso ao Postgres, e assinar uma sala é declaração de
  interesse, não permissão.
- **Token do socket no handshake**, por header `Authorization` ou pelo subprotocolo
  `bearer` (navegador). Nunca em query string, que aparece em log de proxy e histórico.
- **Outbox transacional** para toda chamada externa: o caso de uso grava em `outbox` na
  mesma transação, e o relay (`FOR UPDATE SKIP LOCKED`) publica no BullMQ depois.
- **Protocolo por função do banco**, com `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`
  sobre um contador diário. Sequence não reinicia sozinha, e reiniciar na virada do dia
  abriria justamente a corrida que se quer evitar. O dia é o de São Paulo, não o UTC.
- **SWC no Vitest.** O esbuild não emite `design:paramtypes`, e a injeção de dependência
  do NestJS depende desse metadado — sem isso todo construtor chega com argumentos
  `undefined` e o erro aparece longe da causa.
- **`prisma generate` saiu do `build`.** No Windows ele falha sempre que algum processo
  tem o client carregado (o motor é uma DLL aberta). Passou para o `migrate` e para o
  `postinstall`.

## `TODO(negócio)` em aberto

| Assunto | Valor usado enquanto não decidem | Quem decide | Cobra na sessão |
|---|---|---|---|
| SLA prometido ao CNPJ | 5 min (`SLA_CNPJ_MINUTOS`); CPF em 60 min | Operação | **já em uso** |
| Retenção do histórico visível ao cliente | 90 dias (`CUSTOMER_HISTORY_DAYS`) | Jurídico | **já em uso** |
| Liberação de 48 h: quantidade, carência, bloqueios | 3 por ano, carência de 30 dias | Financeiro | 4 |
| Recompensa do indique-e-ganhe | R$ 50 de crédito em fatura | Comercial | 5 |
| Prêmio e periodicidade do sorteio | sorteio de exemplo na demo | Diretoria | 5 |

Dois desses saíram do papel nesta sessão: o SLA já carimba `sla_due_at` em todo chamado
e aparece como `slaEstourado` na fila, e a retenção de 90 dias já corta a listagem do
cliente. Se o negócio mudar os números, é uma variável de ambiente — mas os chamados já
criados mantêm o prazo com que nasceram.

## Bloqueios externos

| Item | Status | Impacto |
|---|---|---|
| Autorização legal do sorteio (§9.3 do plano) | não protocolado | Sorteio travado por `RAFFLE_LIVE=false` até sair |
| Prazos legais de retenção (Marco Civil / Anatel) | não confirmado com jurídico | Hoje o app corta em 90 dias e a empresa retém tudo; a partição mensal permite `DROP PARTITION` quando o prazo for definido |
| Acesso de homologação ao IXC | não solicitado | Se o negócio exigir dado real, custa uma sessão inteira |
| ClamAV e ffmpeg na infraestrutura | não provisionados | Varredura é simulada e áudio não é transcodificado |

## Como rodar o que existe hoje

```bash
docker compose up -d
pnpm install && pnpm db:migrate && pnpm db:seed
pnpm dev                                  # api:3000, ws:3001, admin:3002
pnpm tsx scripts/documentos-de-demo.ts    # documentos válidos para login
pnpm check                                # lint + tipos + testes unitários
pnpm dev:ws && pnpm test:e2e              # os 7 critérios da sessão 2
pnpm tsx scripts/verificar-auditoria.ts   # cadeia do audit_log
```

Swagger em http://localhost:3000/docs · Mailpit em http://localhost:8025

## Notas de ambiente

- As imagens do MinIO **saíram do Docker Hub**; o compose aponta para `quay.io`.
- A colação pt-BR do Postgres vem por **ICU** (a imagem não tem `pt_BR.UTF-8` gerado).
- `corepack enable` falha sem administrador nesta máquina. Use `npm i -g pnpm@9`.
- `scripts/api-dev.sh` e `scripts/ws-dev.sh` matam a porta antes de subir. Sem isso é
  fácil testar contra o processo antigo e achar que o código novo está no ar —
  aconteceu duas vezes nesta sessão.
