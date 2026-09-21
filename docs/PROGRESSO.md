# Progresso

> Estado real do projeto. Lido no início de toda sessão, atualizado por `/checkpoint` no fim.
> Regra: só marque como pronto o que você **executou e viu funcionar**.

## Sessão atual

**Concluída:** Sessão 3 — App do assinante em Flutter (21/09/2026)
**Próxima:** Sessão 4 — Autoatendimento + console do atendente (`/sessao-4`)

**Primeiro passo concreto:** autenticação de atendente por HTTP, que ficou faltando
desde a sessão 2 — `POST /auth/staff/login` com Argon2id e TOTP (§6.1). Sem ela,
`GET /tickets/queue` está no ar mas inalcançável: um cliente autenticado só enxerga os
próprios chamados, porque a RLS filtra por `app.customer_id`. O seed já cria 5
atendentes com papéis distintos em `packages/db/src/seed.ts`, com um hash de senha
**de mentira** que precisa ser trocado por Argon2id de verdade.

Depois disso: `IxcAdapter` e `GenieAcsAdapter` atrás da interface, as ações de rede
(reiniciar, trocar senha do Wi-Fi, liberar 48 h) pela fila, e o console em `apps/admin`.

## Situação por sessão

| # | Sessão | Estado | Demonstrável |
|---|---|---|---|
| 1 | Fundação | **pronta** | esquema, RLS, cripto de campo, auditoria encadeada |
| 2 | Atendimento (backend) | **pronta** | OTP, chamado com protocolo, chat, mídia |
| 3 | App do assinante | **pronta** | login, home dos 6 canais, conversa com o backend real |
| 4 | Autoatendimento + console | não iniciada | — |
| 5 | Engajamento | não iniciada | — |
| 6 | IA + demonstração | não iniciada | — |

## Critérios de aceite da sessão 3

| Critério | Resultado |
|---|---|
| `flutter run` conversa com o backend real: login, chamado, texto | **passou** — percorrido no navegador contra API, ws-gw, Postgres e Redis de verdade |
| Recebe resposta pelo WebSocket em tempo real | **passou parcialmente** — ver abaixo |
| Mesmo fluxo em Android físico ou emulador | **não passou** — não há emulador nem aparelho nesta máquina |
| Avião ligado: mensagem pendente sobe sozinha sem duplicar | **passou parcialmente** — coberto por teste de widget, não exercitado com rede real desligada |
| Conta CNPJ mostra o selo empresarial | **passou** — com teste de widget |
| `flutter analyze` sem avisos | **passou** — "No issues found" |

**Sobre o tempo real.** A conversa aberta recebe a mensagem do atendente pelo socket —
`scripts/responder-como-atendente.ts` publica no Redis e a bolha aparece. Mas a **home**
não atualiza o contador de não lidas sozinha, porque o app só assina a sala do chamado
ao abrir o chat. Está registrado como defeito abaixo, com a correção já identificada.

**Sobre o Android.** Não foi possível verificar: esta máquina não tem emulador nem
aparelho conectado. O que existe de plataforma está pronto (o projeto Android veio de
`../chat/`), e o app usa `--dart-define=API_URL/WS_URL` justamente para apontar para o
IP da máquina a partir do aparelho. Precisa ser feito antes da demonstração.

**Sobre a fila offline.** O caminho está implementado e testado em `test/conversa_test.dart`
(mensagem sem rede fica na tela, reenvio não duplica), mas não foi exercitado desligando
a rede de verdade no navegador.

`flutter test`: 24 testes. `pnpm check`: 17 tarefas, 94 testes. Auditoria: 308 eventos,
cadeia íntegra.

## Cortado pela linha de corte

| Item | Motivo | Volta em |
|---|---|---|
| Vídeo no chat | Foto e áudio cobrem o caso de uso do suporte; vídeo custa transcodificação, que já tinha sido cortada na sessão 2 | 6 |
| Transcrição do áudio | §13.5 exige, mas depende da IA | 6 |

Tema escuro e fila offline **não** foram cortados: os dois entraram.

## Defeitos conhecidos

- `[média]` **A home não atualiza o contador de não lidas em tempo real.** O app só
  assina a sala do chamado quando o chat abre, então uma resposta do atendente só
  aparece no contador depois de recarregar a home. A correção é assinar os chamados
  abertos logo após `carregar()`, em `ChamadosEstado`. — `apps/mobile/lib/estado/chamados_estado.dart`
  — visível na demo? **sim**, se a demonstração deixar a home aberta esperando resposta.
- `[média]` **Sem autenticação de atendente por HTTP** (herdado da sessão 2).
  `GET /tickets/queue` está no ar mas inalcançável na prática. É a primeira tarefa da
  sessão 4. — `apps/api/src/tickets/tickets.controller.ts` — visível na demo? não.
- `[baixa]` **Capturas de tela ainda não estão em `docs/demo/`.** As telas foram
  percorridas e conferidas, mas o painel de navegador desta máquina não gravou os
  arquivos. `docs/demo/README.md` tem o passo a passo para gerá-las. — visível na demo?
  não, mas bloqueia o material impresso de aprovação.
- `[baixa]` **Reserva de upload abandonada não é limpa** (herdado da sessão 2).
- `[baixa]` **Varredura antivírus é simulada** (herdado da sessão 2).

## Defeitos encontrados e corrigidos nesta sessão

1. **O cliente HTTP e o canal de eventos eram criados dentro do `build()`.** Cada
   reconstrução fazia instâncias novas, então quem assinava a conversa não era quem
   estava conectado ao servidor: o socket abria, ninguém entrava na sala, e a resposta
   do atendente não chegava — sem erro nenhum na tela. Agora nascem uma vez, em
   `_AppDoAssinanteState`.
2. **A bolha duplicava quando o servidor não devolvia o `idNoApp`.** A saída da fila
   local dependia do eco do servidor; passou a usar o id que o próprio envio gerou.
3. **`Semantics(button: true)` sem `onTap`.** O leitor de tela anunciava "botão", o
   cliente ativava e nada acontecia. Na web o elemento de semântica ainda ficava por
   cima do canvas e engolia o toque. Todos os nós de botão ganharam a ação.
4. **`z.coerce.boolean()` lia a string `"false"` como `true`.** A bandeira que trava o
   sorteio até a autorização legal sair (§9.3) estava ligada. Trocado por leitura
   explícita, com teste.
5. **Faltava CORS na API.** O app web em outra origem recebia falha de rede e mostrava
   "você está sem conexão" com a API no ar do lado. Lista explícita de origens, nunca `*`.
6. **Dois estouros de layout** no cartão de canal e no cabeçalho da home — os dois
   apareciam com título de duas linhas e piorariam com a fonte do sistema aumentada.
7. **O gerador de modelos Dart deduzia nome de classe pelo último segmento de um
   `$ref`**, e gerava uma classe chamada `postgres`. Agora os contratos saem inline e o
   gerador para com erro se encontrar um `$ref`.
8. **`UNIQUE (sha256)` e o `assinatura()` do gerador** — ver detalhes no histórico do
   commit; os dois vinham de comparação estrutural errada.

## Decisões de arquitetura tomadas nesta sessão

- **Os modelos Dart são gerados dos contratos Zod**, não escritos à mão
  (`pnpm gerar:modelos` → `apps/mobile/lib/dados/contratos.g.dart`, 47 classes e 8
  enums). O OpenAPI da sessão 2 tinha 14 rotas e **zero schemas**, porque a validação é
  Zod e não há DTO decorado — então o mesmo registro de contratos agora alimenta o
  `/docs-json` e o Dart. Uma fonte só para as duas pontas.
- **`ensureSemantics()` forçado na web foi descartado.** Nesta versão do Flutter ele
  quebra o roteamento de ponteiro: nenhum toque chega ao canvas. Os `Semantics` que
  escrevemos continuam valendo quando o Flutter detecta o leitor de tela.
- **Fila offline em `SharedPreferences`, não em Drift ou Isar.** São unidades de itens,
  sem consulta nem índice; um banco embarcado traria geração de código e dependência
  nativa — que é justamente o que quebra o `flutter run -d chrome`.
- **O `Armazenamento` virou interface.** O `flutter_secure_storage` fala por canal de
  plataforma, que não existe em teste de widget: a chamada nunca respondia e a suíte
  inteira travava.
- **O endpoint `GET /raffles/current` entrou agora**, para o cartão da home mostrar dado
  do banco (bilhetes e prazo) em vez de número inventado. Só leitura; a mecânica do
  sorteio continua sendo da sessão 5, e `RAFFLE_LIVE=false` mantém o selo DEMO.

## `TODO(negócio)` em aberto

| Assunto | Valor usado enquanto não decidem | Quem decide | Cobra na sessão |
|---|---|---|---|
| SLA prometido ao CNPJ | 5 min; CPF em 60 min | Operação | **já em uso** |
| Retenção do histórico visível ao cliente | 90 dias | Jurídico | **já em uso** |
| Liberação de 48 h: quantidade, carência | 3 por ano, carência de 30 dias | Financeiro | 4 |
| Recompensa do indique-e-ganhe | R$ 50 de crédito | Comercial | 5 |
| Prêmio e periodicidade do sorteio | "1 ano de internet grátis", 12 dias | Diretoria | 5 |

O texto dos seis canais na home é linguagem de cliente e não de NOC ("Minha internet",
não "Suporte técnico"). Vale confirmar com o Comercial antes da demonstração — é a
primeira coisa que o diretor vai ler.

## Bloqueios externos

| Item | Status | Impacto |
|---|---|---|
| Autorização legal do sorteio (§9.3) | não protocolado | `RAFFLE_LIVE=false`; o cartão da home mostra selo DEMO |
| Prazos legais de retenção (Marco Civil / Anatel) | não confirmado | App corta em 90 dias; empresa retém tudo |
| Acesso de homologação ao IXC | não solicitado | Plano e status do contrato na home são adaptador falso, com selo DEMO |
| ClamAV e ffmpeg na infraestrutura | não provisionados | Varredura simulada, sem transcodificação |
| Emulador ou aparelho Android nesta máquina | não disponível | O app não foi verificado fora do navegador |

## Como rodar o que existe hoje

```bash
docker compose up -d
pnpm install && pnpm db:migrate && pnpm db:seed
bash scripts/api-dev.sh && pnpm dev:ws       # api:3000, ws:3001
cd apps/mobile && flutter run -d chrome      # app do assinante

pnpm tsx scripts/documentos-de-demo.ts       # documentos válidos (OTP fixo: 000000)
pnpm tsx scripts/responder-como-atendente.ts <protocolo> "<texto>"
pnpm gerar:modelos                           # regenera o Dart a partir dos contratos
pnpm check                                   # lint + tipos + testes
```

Swagger em http://localhost:3000/docs · Mailpit em http://localhost:8025

## Notas de ambiente

- Imagens do MinIO saíram do Docker Hub; o compose aponta para `quay.io`.
- Colação pt-BR do Postgres vem por ICU.
- `corepack enable` falha sem administrador. Use `npm i -g pnpm@9`.
- `scripts/api-dev.sh` e `scripts/ws-dev.sh` matam a porta antes de subir.
- O painel de navegador só desenha com a janela em primeiro plano; minimizado, a
  captura falha e o toque não chega ao canvas do Flutter.
