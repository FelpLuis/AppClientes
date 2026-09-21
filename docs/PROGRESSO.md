# Progresso

> Estado real do projeto. Lido no início de toda sessão, atualizado por `/checkpoint` no fim.
> Regra: só marque como pronto o que você **executou e viu funcionar**.

## Sessão atual

**Concluída:** Sessão 5 — Engajamento (21/09/2026)
**Próxima:** Sessão 6 — Assistente de IA, seed narrativo e roteiro de demonstração (`/sessao-6`)

**Primeiro passo concreto:** o assistente de IA. A tabela `ai_interactions` existe
desde a sessão 1 e está **vazia**; `pgvector` já está instalado (migration 001). O que
a sessão 6 precisa decidir primeiro é de onde vem o texto da base: o manual do
assinante tem 6 artigos escritos em Markdown (`manual_articles`) e os votos de "isto
resolveu seu problema?" já são gravados com o comentário de quem votou **não** —
é o material de embedding que a sessão 5 deixou pronto de propósito.

A invariante 8 ("a IA sugere, o cliente confirma") já tem precedente em código: toda
ação sensível de autoatendimento exige `confirmado: true` no corpo, e o resgate de
cupom exige `aceitoRegras: true`. A IA não abre exceção.

## Situação por sessão

| # | Sessão | Estado | Demonstrável |
|---|---|---|---|
| 1 | Fundação | **pronta** | esquema, RLS, cripto de campo, auditoria encadeada |
| 2 | Atendimento (backend) | **pronta** | OTP, chamado com protocolo, chat, mídia |
| 3 | App do assinante | **pronta** | login, home dos 6 canais, conversa |
| 4 | Autoatendimento + console | **pronta** | reboot, senha do Wi-Fi, 48 h **com tela no app**, fila e auditoria |
| 5 | Engajamento | **pronta** | clube com baixa no parceiro, sorteio verificável com página pública, indique-e-ganhe, conteúdo |
| 6 | IA + demonstração | não iniciada | — |

## Critérios de aceite da sessão 5

Percorridos contra o backend real, pela API e pelas telas. O roteiro executável é
`scripts/verificar-engajamento.ts` — **63 conferências, 0 falhas**.

| # | Critério | Resultado |
|---|---|---|
| 1 | Resgatar cupom, ver o QR, dar baixa no painel do parceiro, segundo resgate recusado pela cota | **passou** — pela tela, ponta a ponta |
| 2 | Sorteio completo: commit → snapshot → sorteio → revelação, conferido à mão na página pública | **passou** — pelo console, e a conta refeita no navegador |
| 3 | Parceiro autenticado não consegue ler `customers` (RLS) | **passou** — 0 linhas de `customers` e 0 de `contracts` |
| 4 | Indicação convertida credita a recompensa; autoindicação é bloqueada | **passou** — R$ 50 em `referral_rewards`; três formas de autoindicação barradas |
| 5 | Vídeo abre com contrato ativo e é recusado com contrato cancelado | **passou** — 403 com texto em português |
| 6 | `verificar-auditoria.ts` íntegro, com `raffle.draw` e `coupon.redeem` registrados | **passou** — cadeia íntegra (972 eventos na última verificação) |

**Sobre o critério 1.** O cupom foi resgatado pelo app, o painel do parceiro foi aberto
no navegador e o código foi digitado **como o balconista digitaria** — minúscula, sem
hífen, com espaço (`upd g9k0 0sam xb`). A baixa passou, a conversão da oferta foi para
100% e a linha do cupom passou a mostrar "usado em 21/09/2026, 13:37". A segunda baixa
do mesmo código foi recusada com a data da primeira.

**Sobre o critério 2.** Os quatro passos foram executados pelos botões do console, um
de cada vez. A página pública recalculou tudo **no navegador de quem estava olhando**
— `crypto.subtle` do próprio visitante — e os cinco passos fecharam:
`sha256(semente) == commit`, HMAC igual ao publicado, `mod 210` dando o bilhete 81.

`pnpm check`: 17 tarefas, 115 testes unitários. E2e da sessão 2: 25 testes, verdes.
`docker compose ps`: postgres, redis, minio e mailpit saudáveis.
App Flutter: `flutter analyze` limpo, **55 testes** de widget e unidade.

## O que a sessão 5 entregou

### Clube de Cupons (§10)

8 parceiros de categorias diferentes, com oferta publicada cada um. A aba do app abre
em "Ofertas", filtra por categoria, busca por texto e mostra no cartão **quantos cupons
restam** — é o número que faz resgatar hoje em vez de semana que vem.

**A cota mora no banco, não num `if`.** Duas constraints:

- cota total → `offers.emitted_count` com `CHECK (emitted_count <= total_quota)`,
  incrementado pelo gatilho `coupons_cotas`, que trava a linha da oferta;
- cota por cliente → `UNIQUE (offer_id, customer_id, sequencia)`.

Seis resgates **simultâneos** numa oferta de cota 3: 3 emitidos, 3 recusados, 3 linhas
no banco. O serviço checa antes só para dar uma mensagem decente; quem garante é a
constraint.

**O código do cupom nunca é persistido.** `codigo = base32(HMAC(pepper,
oferta:cliente:nonce))`, e o banco guarda `HMAC(pepper, codigo)`. Quem ler a tabela
`coupons` inteira não consegue usar cupom nenhum. Para a tela redesenhar o QR, o
código é **rederivado** — por isso o `nonce` é coluna (ele não é segredo; o pepper é).

### Sorteio verificável (§9)

Quatro passos, nesta ordem, cada um irreversível: **comprometer → fechar → apurar →
revelar**. A ordem é o mecanismo, não burocracia, e o console mostra um botão de cada
vez com o texto do que não poderá ser desfeito.

`bilhete = (HMAC-SHA256(semente, "entropia|lista") mod N) + 1`

A página `/sorteio/:id/verificar` é **pública, sem login**, e refaz a conta no
navegador do visitante. Cada passo tem o "confere" ao lado e o porquê escrito em
português — "se a empresa pudesse trocar a semente depois de ver quem entrou, ela
escolheria o ganhador".

### Indique e Ganhe (§12)

Código curto derivado do cliente (`UPD-J4K9`), link, convite pronto para colar.
Antifraude com teste por caso: mesmo documento, mesmo endereço, mesmo aparelho, já
indicado, já é cliente, limite mensal. **Recompensa só com contrato ativo E primeira
fatura paga** — sem a segunda condição, indicação circular vira dinheiro.

### Conteúdo (§11)

Vitrine de planos com botão que abre chamado em `vendas` (protocolo na hora), 3 vídeos
com token assinado de 5 minutos, manual com 6 artigos e busca em português, e o
"isto resolveu seu problema?" gravando o comentário de quem vota **não**.

## Decisões de arquitetura da sessão 5

- **O parceiro é um terceiro ator, não um atendente.** `partner_users` é tabela
  própria, o JWT carrega `ptn: true` e a RLS o reconhece por `app.partner_id`.
  `app_is_staff()` **não** o inclui — é por isso que ele lê zero linhas de `customers`.
  O primeiro nome que o painel mostra vem de uma transação de sistema separada, com
  `select` de uma coluna, num único ponto do código.
- **O gatilho da cota é `SECURITY DEFINER`, e a razão importa.** `offers` tem RLS que
  só deixa o dono da oferta escrever. Quem emite o cupom é o **cliente**, que não pode
  — e não deve poder — alterar a oferta de um parceiro. Sem `SECURITY DEFINER` o
  contador não sobe e o resgate morre com "oferta não existe".
- **A semente fica cifrada entre o commit e a revelação.** Em claro, qualquer DBA
  simularia o sorteio antes da hora; só o hash impediria a própria empresa de revelar
  depois. Ela **não** entra no `audit_log` do commit — só o hash entra.
- **A trava legal do §9.3 está no caminho da escrita, não só na tela.** `apurar()`
  recusa sorteio valendo sem número de autorização cadastrado. Botão escondido volta
  com um `curl`.
- **`fechar()` não apaga nada.** `updown_app` não tem `DELETE` em tabela nenhuma
  (migration 010), e limpar antes de inserir seria pedir a permissão que transforma
  "congelar a lista" em "refazer a lista".
- **O documento do indicado vira hash na primeira linha do caso de uso.** Ele não vai
  para o banco, nem para o log, nem para a mensagem de erro. A pessoa indicada ainda
  não é cliente e não consentiu com nada.
- **Nenhum link externo abre em WebView.** `LaunchMode.externalApplication`, e o
  contrato marca `abrirNoNavegadorDoSistema` como `true` literal. Uma WebView que
  carrega a sessão do app e navega para fora é a porta mais barata para roubar sessão
  num app de provedor.
- **O convite para avaliar no Google só aparece depois de atendimento resolvido.**
  Quem decide é a API, não a tela. Pedir nota a quem acabou de ficar sem internet é
  como se compra nota 1.

## Defeitos encontrados e corrigidos na sessão 5

1. **Atendente com `mfa_enabled = false` não conseguia entrar — nunca.** O login
   regenerava o segredo do TOTP a cada tentativa: a pessoa cadastrava um código no
   autenticador, voltava, e o servidor já tinha trocado o segredo. Três dos cinco
   atendentes do seed estavam nessa situação desde a sessão 4. A condição agora olha
   para o **segredo**, não para a bandeira; `mfaEnabled` virou consequência da
   primeira verificação bem-sucedida.
2. **A normalização do código de cupom destruía códigos válidos.** `Q` era mapeado
   para `0` junto com `O`, mas `Q` **está** no alfabeto: `UPD-PP99-FQF6-A8` virava
   `UPD-PP99-F0F6-A8` e não era encontrado. Só as letras fora do alfabeto viram
   dígito agora.
3. **A recusa de cota devolvia 500 em vez de 409.** O serviço tentava descobrir qual
   cota estourou com um `SELECT` **dentro da transação que o Postgres já tinha
   abortado**. Agora o tipo de cota sai do próprio erro.
4. **A conversão da indicação perdia a recompensa no caso mais comum.** O IXC manda
   dois eventos em momentos diferentes — "contrato ativado" e, dias depois, "fatura
   paga". A busca só olhava `enviado`/`cadastrado`, então o segundo evento não
   reencontrava a indicação já convertida. `convertido` com `reward: null` entrou na
   busca; o UNIQUE em `referral_rewards.referral_id` impede o crédito dobrado.
5. **A busca do manual devolvia vazio para a pergunta mais óbvia.** `plainto_tsquery`
   liga os termos com `&`: "senha do wifi" exigia os dois, e "Wi-Fi" no texto vira os
   lexemas `wi` e `fi`, que não casam com `wif`. Numa central de ajuda o E não filtra,
   ele esconde. Virou `|`, com `ts_rank` ordenando.
6. **A tela do sorteio dava 500 por causa da RLS — e a RLS estava certa.** A lista de
   ganhadores anteriores fazia `include: { contract: ... }`, mas o contrato do
   ganhador é de **outro cliente** e a política não o devolve. A relação é
   obrigatória no esquema, então o Prisma quebrava com "Field contract is required".
   Não era vazamento: era a barreira funcionando contra código que a ignorava. A
   leitura do nome foi para uma transação de sistema, já reduzida a nome parcial —
   a mesma travessia estreita do primeiro nome no painel do parceiro.
7. **O sorteio da demonstração nascia invisível no app.** O seed o criava em
   `rascunho`, e `rascunho` não é sorteio aberto: a home dizia "nenhum sorteio
   aberto agora" até alguém operar o console. Agora o seed cria a campanha corrente
   já **comprometida** — o §9.4 exige o commit publicado **antes** do período, então
   um sorteio que o cliente vê sem commit contraria o próprio mecanismo — e um
   segundo sorteio em rascunho para o passo "comprometer" ter onde ser demonstrado.
8. **O gerador de modelos Dart emitia código que não compila.** Um valor de enum
   chamado `valor` colide com o campo `final String valor` que todo enum gerado tem —
   e o erro aparecia no arquivo `.g.dart`, longe da causa. O gerador agora recusa com
   a explicação, e o tipo de desconto virou `reais` (que também é um nome melhor ao
   lado de `valorDesconto`).

## Cortado pela linha de corte

| Item | Motivo | Volta em |
|---|---|---|
| Chat com o parceiro (§10) | Primeiro item da linha de corte da sessão 5. O balcão resolve com código e QR; conversa com o parceiro é o que menos pesa na aprovação | 6 ou depois |
| Player de HLS no app | Não há ffmpeg nem arquivo transcodificado (bloqueio externo). A tela mostra o acesso concedido, a marca d'água e o prazo — e diz que o player vem depois. Fingir um player que toca um arquivo inexistente seria mock sem selo | 6 |
| Compartilhamento nativo da indicação | `share_plus` não entrou; o botão copia o convite inteiro para a área de transferência. Funciona no navegador, que é onde a demonstração roda | 6 |
| Exportação do painel do parceiro | Não é critério de aceite e não aparece na demonstração | depois |
| Painel de métricas do console | Herdado da sessão 4 | 6 |
| Ferramentas no app (teste de velocidade, Meu Wi-Fi) | Herdado da sessão 4 | 6 |

## Defeitos conhecidos

- `[média]` **A home do app não atualiza o contador de não lidas em tempo real**
  (herdado da sessão 3). — `apps/mobile/lib/estado/chamados_estado.dart` — visível na
  demo? sim.
- `[média]` **O console não usa WebSocket** (herdado da sessão 4). A fila e a conversa
  atualizam por consulta. — `apps/admin` — visível na demo? sim, como lentidão.
- `[baixa]` **`scripts/verificar-engajamento.ts` exige banco recém-semeado.** Ele
  esgota cota, fecha sorteio e converte indicação — tudo irreversível por definição.
  Rodar duas vezes seguidas acusa falha onde o sistema está certo, então ele **para e
  diz para rodar `pnpm db:seed`** em vez de reabrir cota na marra para si mesmo.
- `[baixa]` **O manual é renderizado como texto, não como Markdown.** O conteúdo usa
  títulos, listas e tabelas simples e continua legível; trazer um pacote de Markdown
  só para negritar palavra é peso no app do cliente.
- `[baixa]` **Capturas de tela ainda não estão em `docs/demo/`** (herdado da sessão 3).
- `[baixa]` **Reserva de upload abandonada não é limpa** (herdado da sessão 2).
- `[baixa]` **Varredura antivírus é simulada** (herdado da sessão 2).

## `TODO(negócio)` em aberto

| Assunto | Valor usado enquanto não decidem | Quem decide | Situação |
|---|---|---|---|
| Liberação de 48 h: quantidade, carência, bloqueio | 3 por ano, carência de 30 dias, 48 h | Financeiro | **em uso e demonstrável** |
| SLA prometido ao CNPJ | 5 min; CPF em 60 min | Operação | **em uso** |
| Retenção do histórico visível ao cliente | 90 dias | Jurídico | **em uso** |
| Intervalo entre reinícios do aparelho | 1 por 15 min | Operação | **em uso** |
| Recompensa do indique-e-ganhe | R$ 50 de crédito, 10 indicações/mês | Comercial | **em uso** — aparece na tela e na fatura |
| Prêmio e periodicidade do sorteio | "1 ano de internet grátis", 12 dias | Diretoria | **em uso** |
| Validade do cupom depois do resgate | 30 dias | Comercial | **em uso** — aparece no cupom |
| Texto de venda dos planos | 3 frases por faixa de velocidade, no código | Comercial | vira coluna em `plans` quando escreverem |

O número do indique-e-ganhe agora **aparece na tela do cliente** ("R$ 50,00 de
crédito") e vira lançamento em `referral_rewards`. Mudar depois da demonstração é
mudar uma variável de ambiente, mas quem já viu R$ 50 na tela vai cobrar R$ 50.

## Bloqueios externos

| Item | Status | Impacto |
|---|---|---|
| Acesso de homologação ao IXC | não solicitado | Situação financeira, liberação e conversão de indicação são adaptador falso, com selo DEMO |
| Acesso ao GenieACS | não solicitado | Reboot e troca de senha são simulados |
| **Autorização legal do sorteio (§9.3)** | **não protocolado** | `RAFFLE_LIVE=false` **e** `raffles.simulated = true`. A página pública diz "SIMULAÇÃO" em letra grande, e a API recusa apurar valendo sem o número da autorização |
| Contrato e aceite de termos com os 8 parceiros | fictícios | O clube inteiro é demonstração. Parceiro real exige contrato assinado e aceite de tratamento de dados entre controladores (§10) |
| ffmpeg e CDN para vídeo | não provisionados | Sem transcodificação e sem arquivo HLS; o app mostra o acesso concedido, não o vídeo |
| Prazos legais de retenção (Marco Civil / Anatel) | não confirmado | App corta em 90 dias |
| ClamAV | não provisionado | Varredura simulada |
| Emulador ou aparelho Android | não disponível | O app só foi verificado no navegador |

## Como rodar o que existe hoje

```bash
docker compose up -d
pnpm install && pnpm db:migrate && pnpm db:seed
bash scripts/api-dev.sh && bash scripts/ws-dev.sh          # api:3000, ws:3001
pnpm --filter @updown/admin run build && pnpm --filter @updown/admin exec next start --port 3002
cd apps/mobile && flutter run -d chrome                    # app do assinante

pnpm tsx scripts/documentos-de-demo.ts                     # documentos (OTP: 000000)
pnpm tsx scripts/responder-como-atendente.ts <protocolo> "<texto>"
pnpm tsx scripts/verificar-engajamento.ts                  # roteiro da sessão 5, executável
pnpm totp supervisor@updown.net.br                         # código do 2º fator, sem autenticador
pnpm tsx scripts/verificar-auditoria.ts                    # cadeia do audit_log
pnpm gerar:modelos                                         # classes Dart a partir dos contratos
pnpm check                                                 # lint + tipos + testes (nao cobre Flutter)
cd apps/mobile && flutter analyze && flutter test           # app do assinante
pnpm test:e2e                                              # e2e do atendimento (exige o ws no ar)
```

**Console do atendente:** http://localhost:3002 · `admin@updown.net.br` (ou
`supervisor@`, `suporte@`, `financeiro@`, `vendas@`) / `demo1234`.
No primeiro acesso a tela mostra o segredo do TOTP para cadastrar no autenticador —
ou use `pnpm totp <e-mail>`, que decifra o segredo em memória e imprime o código.
Quem não quer cadastrar segredo de demonstração no próprio celular usa `pnpm totp`,
que decifra o segredo do banco e imprime o código de 30 s (recusa `NODE_ENV=production`).
O sorteio fica em **/sorteios** (permissão `raffle.*`, que o admin e o supervisor têm).

**Painel do parceiro:** http://localhost:3002/parceiro/entrar ·
`pizzaria-dom-vito@parceiro.updown.net.br` / `parceiro123`.
Os oito e-mails seguem o padrão `<nome-do-parceiro-em-kebab>@parceiro.updown.net.br`.

**Verificação pública do sorteio:** `http://localhost:3002/sorteio/<id>/verificar` —
sem login, de propósito.

Swagger em http://localhost:3000/docs · Mailpit em http://localhost:8025

## APK de teste no celular

```bash
cd apps/mobile
flutter build apk --release \
  --dart-define=API_URL=http://192.168.1.80:3000 \
  --dart-define=WS_URL=ws://192.168.1.80:3001/ws
```

Troque `192.168.1.80` pelo IP da máquina que sobe a API na rede local (`ipconfig`).
O `.apk` sai em `apps/mobile/build/app/outputs/flutter-apk/app-release.apk` (57 MB),
assinado com a chave de depuração — serve para instalar à mão, não para a loja. O
celular precisa alcançar a máquina: mesma rede e as portas 3000/3001 liberadas no
firewall do Windows.

Duas coisas que o primeiro build de release ensinou:

- **`android:usesCleartextTraffic="true"` no manifesto.** A demonstração fala `http`
  sem certificado; Android 9+ bloqueia texto claro e o app mostraria "você está sem
  conexão" com o backend no ar do lado. Tem `TODO(segurança)` no manifesto.
- **`dependency_overrides` do `record`.** O `record` 5.2.1 fixa `record_linux <1.0.0`,
  e a 0.7.2 não implementa a interface que android e web já exigem — o build de
  release não compila (`hasPermission` e `startStream` mudaram de assinatura). O par
  `record_linux: 1.3.1` + `record_platform_interface: >=1.5.0 <1.6.0` fecha. Sai
  quando subirmos o `record` para 7.x. `flutter run -d chrome` nunca tropeçou nisso:
  o alvo web não compila a implementação de linux.

## Notas de ambiente

- Imagens do MinIO saíram do Docker Hub; o compose aponta para `quay.io`.
- Colação pt-BR do Postgres vem por ICU.
- `corepack enable` falha sem administrador. Use `npm i -g pnpm@9`.
- `scripts/api-dev.sh` e `scripts/ws-dev.sh` matam a porta antes de subir.
- **Depois de mudar código da API, rode `bash scripts/api-dev.sh`.** O processo no ar
  segue com o `dist` velho em memória, e a tela mostra o comportamento antigo — um
  selo de cupom apareceu como "Brinde" por isso, e não por defeito de código.
- **`prisma generate` falha com `EPERM` se a API estiver no ar.** O `.dll` do engine
  fica travado pelo processo. Pare a API antes de `pnpm db:migrate`.
- O painel de navegador só desenha com a janela em primeiro plano. O console (DOM
  normal) responde bem à automação; o app Flutter, que desenha em canvas, não.
- **`CORS_ORIGENS` só libera as portas 5000 e 3002.** O app servido em qualquer outra
  porta recebe "Você está sem conexão".
- **`flutter run -d web-server` não desenha nada** enquanto o serviço de depuração não
  conecta. Para verificar no navegador sem IDE, use `flutter build web --release` e
  sirva `build/web` numa porta liberada no CORS.
