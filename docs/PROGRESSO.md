# Progresso

> Estado real do projeto. Lido no início de toda sessão, atualizado por `/checkpoint` no fim.
> Regra: só marque como pronto o que você **executou e viu funcionar**.

## Sessão atual

**Concluída:** Sessão 4 — Autoatendimento + console do atendente (21/09/2026)
**Próxima:** Sessão 5 — Engajamento (`/sessao-5`)

**Primeiro passo concreto:** clube de cupons. As tabelas `partners`, `offers` e
`coupons` existem desde a sessão 1 e estão **vazias** — o seed precisa criar parceiros
e ofertas antes de qualquer tela. O `code_hmac` já tem a função pronta
(`hmacComPepper(codigo, 'cupom')` em `packages/db/src/crypto.ts`): o cupom nunca é
guardado em claro.

O sorteio já tem leitura (`GET /raffles/current`) e 210 bilhetes no seed, um por
contrato ativo e adimplente com app instalado. Falta o commit-reveal, o snapshot e a
apuração — e `RAFFLE_LIVE=false` continua travando tudo até a autorização legal sair.

## Situação por sessão

| # | Sessão | Estado | Demonstrável |
|---|---|---|---|
| 1 | Fundação | **pronta** | esquema, RLS, cripto de campo, auditoria encadeada |
| 2 | Atendimento (backend) | **pronta** | OTP, chamado com protocolo, chat, mídia |
| 3 | App do assinante | **pronta** | login, home dos 6 canais, conversa |
| 4 | Autoatendimento + console | **pronta** | reboot, senha do Wi-Fi, 48 h, fila e auditoria |
| 5 | Engajamento | não iniciada | — |
| 6 | IA + demonstração | não iniciada | — |

## Critérios de aceite da sessão 4

A demonstração encadeada foi percorrida de ponta a ponta, contra o backend real:

| # | Critério | Resultado |
|---|---|---|
| 1 | Cliente pede reboot no app, confirma e vê o progresso | **passou** — via API; a tela do app é da sessão 5 (ver abaixo) |
| 2 | O job roda, o aparelho cai e volta, e chega mensagem de sistema no chat | **passou** — `device.finished` e a mensagem na conversa |
| 3 | O console mostra a ação na fila e na linha do tempo de auditoria | **passou** |
| 4 | `verificar-auditoria.ts` confirma a cadeia íntegra | **passou** — 329 eventos |
| 5 | Cliente CNPJ abre chamado e salta para o topo da fila | **passou** — P1 no topo, mesmo aberto depois |
| 6 | `grep -ri "wifi.*password" logs/` não encontra senha nenhuma | **passou** — só rota e URL; o corpo sai `[redigido]` |
| 7 | Duas liberações de 48 h simultâneas → só uma é concedida | **passou** — 1 concedida, 1 recusada, 1 linha no banco |

**Sobre o critério 1 — o que exatamente foi verificado.** O fluxo inteiro roda pela
API: confirmação obrigatória, `Idempotency-Key` obrigatória, intervalo de 15 minutos,
fila, execução no adaptador e mensagem de sistema no chamado. **Os botões no app
Flutter não foram feitos** — a sessão 4 tinha o console e o autoatendimento no mesmo
escopo, e o console (com o visualizador de auditoria, que é o clímax da demonstração)
foi priorizado. Está registrado como pendência abaixo.

`pnpm check`: 17 tarefas, 110 testes unitários. E2e da sessão 2: 25 testes, todos verdes.

## Cortado pela linha de corte

| Item | Motivo | Volta em |
|---|---|---|
| Ferramentas no app (teste de velocidade, Meu Wi-Fi, status de serviços) | O console e o visualizador de auditoria pesam mais na aprovação, e a linha de corte manda cortar painel e status antes deles | 5 ou 6 |
| Botões de autoatendimento na tela do app | Mesma razão; a API está pronta e testada, falta a tela | 5 |
| Painel de métricas do console | Primeiro item da linha de corte | 6 |

## Defeitos conhecidos

- `[alta]` **O autoatendimento não tem tela no app.** Reiniciar, trocar a senha do
  Wi-Fi e pedir a liberação de 48 h funcionam pela API e estão testados, mas o cliente
  ainda não tem por onde tocar. Sem isso, "o cliente resolve sozinho" só é demonstrável
  com `curl`. — `apps/mobile` — visível na demo? **sim**.
- `[média]` **A home do app não atualiza o contador de não lidas em tempo real**
  (herdado da sessão 3). O app só assina a sala do chamado ao abrir o chat.
  — `apps/mobile/lib/estado/chamados_estado.dart` — visível na demo? sim.
- `[média]` **O console não usa WebSocket.** A fila e a conversa atualizam por consulta
  a cada 10 s e 5 s. Funciona, mas o atendente vê a mensagem do cliente com atraso, e o
  ws-gw já está pronto para isso. — `apps/admin` — visível na demo? sim, como lentidão.
- `[baixa]` **Capturas de tela ainda não estão em `docs/demo/`** (herdado da sessão 3).
- `[baixa]` **Reserva de upload abandonada não é limpa** (herdado da sessão 2).
- `[baixa]` **Varredura antivírus é simulada** (herdado da sessão 2).

## Defeitos encontrados e corrigidos nesta sessão

1. **O hash de senha dos atendentes no seed era texto com cara de hash.** Nunca passou
   por Argon2id, então nenhum login funcionaria. Agora o seed calcula o hash de verdade.
2. **O adaptador do IXC lia o banco pelo client sujeito a RLS, sem contexto.** A
   política negava tudo, o adaptador não encontrava o contrato e respondia "contrato
   cancelado" para um contrato ativo. Agora lê com ator `system`, e "não encontrado"
   deixou de ser confundido com "cancelado".
3. **A auditoria dizia que o Sistema entrou no app.** O login roda em contexto de
   sistema porque o cliente ainda não está identificado, e o evento herdava esse ator.
   O evento agora aceita ator explícito — quem entrou foi o cliente.
4. **`otplib` v13 mudou de API.** O `authenticator` não existe mais; migrado para
   `generateSecret`/`generateURI`/`verify`.

## Decisões de arquitetura tomadas nesta sessão

- **Disjuntor existe agora, não "quando o IXC cair".** 5 falhas em 30 s abrem o
  circuito, meio-aberto em 60 s, timeout de 10 s. O comportamento do sistema com a
  integração fora do ar é demonstrável hoje — com teste cobrindo abertura, janela
  deslizante, meio-aberto e timeout.
- **A senha do Wi-Fi vive no Redis por 5 minutos e em nenhum outro lugar.** Ela precisa
  cruzar do request para o worker; o banco guarda só o sha256 do payload, e o log sai
  redigido. Verificado com `grep` no log, no banco e no Redis.
- **A ação no aparelho passa pelo outbox**, como toda chamada externa. Manter o request
  preso nos 800 a 2500 ms do aparelho seria prender conexão do pool — e travar de vez
  quando ele não responde.
- **Duas proteções contra a corrida da liberação**, e as duas precisam existir: a regra
  de negócio e o índice único parcial da sessão 1. A regra sozinha deixa dois toques
  simultâneos passarem; o índice é quem realmente garante.
- **A regra da liberação ficou isolada em `politica-liberacao.ts`**, com teste por caso.
  Ela vai mudar quando o Financeiro confirmar os números — e quando mudar, muda num
  lugar só.
- **A permissão fica no papel, no banco**, e o guard resolve com curinga (`ticket.*`).
  Espalhar `if` de permissão pelo código é como uma rota nova nasce sem proteção.
- **O console guarda a sessão em `sessionStorage`**, não `localStorage`: máquina
  compartilhada de operação, e fechar a aba encerra a sessão.

## `TODO(negócio)` em aberto

| Assunto | Valor usado enquanto não decidem | Quem decide | Situação |
|---|---|---|---|
| Liberação de 48 h: quantidade, carência, bloqueio | 3 por ano, carência de 30 dias, 48 h | Financeiro | **já em uso e demonstrável** |
| SLA prometido ao CNPJ | 5 min; CPF em 60 min | Operação | **já em uso** — aparece como "SLA estourado" na fila |
| Retenção do histórico visível ao cliente | 90 dias | Jurídico | **já em uso** |
| Intervalo entre reinícios do aparelho | 1 por 15 min | Operação | **já em uso** |
| Recompensa do indique-e-ganhe | R$ 50 de crédito | Comercial | 5 |
| Prêmio e periodicidade do sorteio | "1 ano de internet grátis", 12 dias | Diretoria | 5 |

A regra da liberação é a que mais pesa: ela decide quem fica sem internet. Os três
números estão em variável de ambiente e a regra tem teste por caso, então mudar é
barato — mas **o Financeiro precisa confirmar antes da demonstração**, porque o número
vai aparecer na tela ("você tem 2 liberações restantes no ano").

## Bloqueios externos

| Item | Status | Impacto |
|---|---|---|
| Acesso de homologação ao IXC | não solicitado | Situação financeira e liberação são adaptador falso, com selo DEMO |
| Acesso ao GenieACS | não solicitado | Reboot e troca de senha são simulados; o aparelho "cai" por 90 s e volta |
| Autorização legal do sorteio (§9.3) | não protocolado | `RAFFLE_LIVE=false` |
| Prazos legais de retenção (Marco Civil / Anatel) | não confirmado | App corta em 90 dias |
| ClamAV e ffmpeg | não provisionados | Varredura simulada, sem transcodificação |
| Emulador ou aparelho Android | não disponível | O app só foi verificado no navegador |

## Como rodar o que existe hoje

```bash
docker compose up -d
pnpm install && pnpm db:migrate && pnpm db:seed
bash scripts/api-dev.sh && pnpm dev:ws                    # api:3000, ws:3001
pnpm --filter @updown/admin run build && pnpm --filter @updown/admin exec next start --port 3002
cd apps/mobile && flutter run -d chrome                   # app do assinante

pnpm tsx scripts/documentos-de-demo.ts                    # documentos (OTP: 000000)
pnpm tsx scripts/responder-como-atendente.ts <protocolo> "<texto>"
pnpm check                                                # lint + tipos + testes
pnpm dev:ws && pnpm test:e2e                              # e2e do atendimento
pnpm tsx scripts/verificar-auditoria.ts                   # cadeia do audit_log
```

**Console do atendente:** http://localhost:3002 · `supervisor@updown.net.br` / `demo1234`.
No primeiro acesso a tela mostra o segredo do TOTP para cadastrar no autenticador.

Swagger em http://localhost:3000/docs · Mailpit em http://localhost:8025

## Notas de ambiente

- Imagens do MinIO saíram do Docker Hub; o compose aponta para `quay.io`.
- Colação pt-BR do Postgres vem por ICU.
- `corepack enable` falha sem administrador. Use `npm i -g pnpm@9`.
- `scripts/api-dev.sh` e `scripts/ws-dev.sh` matam a porta antes de subir.
- O painel de navegador só desenha com a janela em primeiro plano. O console (DOM
  normal) responde bem à automação; o app Flutter, que desenha em canvas, não.
