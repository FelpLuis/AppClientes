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

**Mudança fora de sessão (25/09/2026):** a grade "Como podemos ajudar?" (os 6 cartões
de canal) saiu da home do app, junto com `cartao_canal.dart` e `dialogo_abertura.dart`.
O app não abre conversa nova pela home; conversas já abertas seguem acessíveis em
"Suas conversas em aberto". O backend (`POST /tickets`) não mudou. Indique e ganhe
continua no Perfil; **Cancelar** ficou sem nenhum caminho no app.

**Mudança fora de sessão (03/10/2026) — chat do app no Webchat do Opa!Suite (etapa 1):**

- Pedido: o chat do app entrar no Webchat do Opa (atendente responde no Opa).
- **A API pública do Opa não abre atendimento como cliente** (lida em 03/10, 40 rotas).
  O caminho é o Webchat → "Integrar aplicativo próprio": o Opa pede a nossa "API de envio
  de mensagens" (URL que ele chama com a mensagem do atendente). O assistente do Opa diz
  que o app manda a mensagem do cliente por `/recebemensagem`, mas em
  `opasuite.updown.com.br` essa rota responde 302 → `/auth/login` (igual a rota
  inexistente; as rotas reais da API respondem 400 sem token). Hipótese: ela nasce
  quando a integração é salva.
- Feito: `POST|GET /integracoes/opa/mensagens/:chave` (`apps/api/src/opa/`). Só **guarda**
  o que o Opa mandar no Redis (`opa:entrada:amostras`, 50 últimas, 7 dias, cabeçalhos sem
  credencial) e loga só os nomes dos campos. Chave errada = 404; `OPA_CHAVE_ENTRADA` vazia
  = 503. A chave sai dos logs (`redigirUrl`). `instalar.sh` herda a variável.
- O chat do app **continua indo ao NOC**; nada muda para o cliente nesta etapa.
- Verificado: tipos, lint, 32 testes (4 novos em `opa/chave.test.ts`).
- **No ar (03/10, 10:50)**, pacote `/root/updown-deploy-2026-10-03-opa` (commit `e34685f`).
  SSH do `.14` agora é na **porta 2225** (a 22 recusa). Chave gerada no servidor em
  `/etc/updown/api.env` (cópia anterior em `api.env.antes-do-opa`). Fumaça de fora:
  chave errada 404, GET certo 200, POST certo 200 com a amostra no Redis (apagada
  depois); a chave não aparece no `journalctl`, só `[redigido]`.

**Etapa 2 (mesmo dia) — app ⇄ Opa ligado.** Decisões do usuário: **Opa e NOC juntos** e
**no canal `UPDOWN` do site** (`6abd624bfe49f085ce460eb5`; recomendei canal próprio).

- O que se aprendeu com as chamadas reais: o corpo é `{customerService, message}` e o
  `x-signature` é o **token segurança em claro**. Chegam também as conversas do site e
  até de contatos de WhatsApp (43 de 49) — tudo do canal, não só do app.
- A área `/api/v1/webchat/*` recusa o "token autenticação" em 11 formatos (401). O que
  funciona é o **protocolo do widget** (socket.io 4.8, `opa.js`): o servidor entra como
  visitante, um por chamado (`idWebPage = updown-app-<chamado>`, nome
  "Fulano · App <protocolo>"), e reconectar com o `opa_user` guardado cai no mesmo
  atendimento. Conferido contra o Opa: UPD2026367833 e um segundo teste, ambos encerrados.
  **Não é API documentada**: se o Opa mudar o widget, quebra (`opa/webchat.ts`).
- App → Opa: só o que o **cliente** escreve (`enviarAoOpa`, fila `updown-opa`,
  concorrência 1, 8 tentativas; o que o Opa já confirmou fica em `opa:enviadas:<chamado>`
  para a repetição não duplicar). Anexo vira aviso em texto. Encerrar no app, no console
  ou no NOC encerra lá.
- Opa → app: `OpaService` acha o chamado por `opa_contato_id` (ou `opa_atendimento_id`),
  grava como resposta do atendente com o nome, toca no celular e **espelha no NOC**. O
  que não é do app é ignorado sem guardar nada. As amostras do Redis saíram.
- Migration **024** (`opa_contato_id`, `opa_user`, `opa_atendimento_id` em `tickets`).
- **Etapa 3 (mesmo dia, pedido do usuário): encerramento pelo Opa e anexos de verdade.**
  - Encerrar no Opa: `VigiaDoOpa` lê a cada minuto `GET /api/v1/atendimento/:id` (API
    documentada, `OPA_TOKEN`) dos chamados abertos que estão lá; `status: "F"` fecha o
    chamado ("Atendimento encerrado por <atendente>."), toca no celular e fecha no NOC.
    Conferido: `AG` → `F` com `fim` preenchido ao encerrar.
  - Anexo app → Opa: `mensagem` com `tipo: 'midia'` e data URL, só depois de liberado pelo
    worker de mídia (sem EXIF); acima de 10 MB (limite do widget) vai um aviso em texto.
  - Anexo Opa → app: o arquivo vem em `message.objeto` (`_id`, `signature`, `tipo`,
    `local`) e é baixado de `/atendente/services/download/down/<id>?signature=` (o
    endereço do widget). Assinatura errada lá responde **200 com JSON**: quem pega é a
    conferência de magic bytes. Tipo que o app não aceita vira aviso em texto.
  - Sonda contra o Opa (UPD2026367871, encerrado): PNG pelo socket e PNG pela REST
    `mensagem/send` (base64), os dois baixados de volta com `89504e47`.
- **Limitações:** resposta do console/NOC **não** aparece no Opa (lá o app só fala como
  cliente); o encerramento no Opa chega ao app em até ~1 min; o robô do canal do site
  pergunta "Já é nosso cliente?" também para quem vem do app. Achado de segurança do Opa: o socket anônimo
  recebe `dashboards-manager-monitoring` com dados de outros clientes — avisar o Opa.
- Verificado: tipos, lint, **282** testes; a classe do socket rodada contra o Opa.
  **Não verificado:** e2e e migration local (Docker parado).

**Opa parou de receber o chat do app (07/12/2026) — o Opa mudou o widget:**

- Sintoma no `.14`: "envio ao Opa falhou — Opa não confirmou a mensagem a tempo".
- Causa (conferida contra `opasuite.updown.com.br`, `opa.js` atual): o widget agora fala
  no namespace **`/webchat`** e a identidade do visitante é **`opa_session`** (evento e
  query), não mais `opa_user`; `set_id_opa_user` sumiu. Na raiz o Opa responde e
  desconecta (`41`). Sonda por polling, atendimento **UPD2026434383** (encerrado): no
  `/webchat` a confirmação `Message(id, 'enviada', {id_user})` e o `dadosLogin.nomeUsuario`
  seguem iguais. A coluna `tickets.opa_user` passa a guardar o `opa_session`.
- O e2e do Opa agora derruba conexão na raiz, como o Opa: com o código antigo, 4 de 6 falham.
- Junto, dois erros do mesmo log: o vigia do encerramento rodava fora de `comContexto`
  ("Sem contexto de requisicao") e nunca fechou chamado; e `POST /tickets/:id/conexao`
  dava 400 porque o app manda `avisos: null` (contrato agora aceita `null`; teste novo).
- **Publicar no `.14`** para valer: pacote montado no servidor reaproveitando o
  `/etc/updown/api.env` (os passos estão na conversa de 07/12).
- **Os tokens do Opa (segurança, autenticação e a chave da URL) foram colados no chat em
  07/12: trocar no Opa e no `api.env`.**

**Conferido no `.14` (07/12/2026, fim do dia):** app 0.3.12 + API `5858805` — o cliente
manda pelo app, a mensagem chega ao Opa, e a resposta do atendente aparece na conversa
aberta sem reabrir. O ws-gw aceitou o handshake `bearer` pelo `wss://api.updown.com.br/ws`
(teste com token de 2 min gerado no servidor). Os primeiros testes falharam por causa do
deploy: o Redis (6380) e o ws-gw reiniciaram às 14:33–14:34, e o evento de quem respondeu
nesse intervalo não volta pelo socket (só ao reabrir a conversa ou na próxima religada do app).

**Chat do app em tempo real de verdade (07/12/2026, APK 0.3.12+15):**

- Pedido: a resposta chegava, mas só aparecia ao reabrir a conversa. Três causas no app:
  1. O WebSocket guardava o token do login (15 min): toda reconexão depois disso era
     recusada pelo gateway e o app ficava sem tempo real até ser reaberto. Agora
     `conectar` recebe `api.tokenParaSocket`, que lê o `exp` do JWT e renova antes.
  2. Sem heartbeat: no 4G a conexão morre calada. `ping` a cada 20 s (o gateway já
     respondia `pong`); sem resposta até o próximo, derruba e reabre. `conectado` só
     dispara quando o gateway aceita (antes disparava antes do handshake).
  3. O "ao voltar, busca o que perdeu (`?desde=`)" do comentário não existia: a conversa
     agora faz `buscarOQueFaltou()` a cada religada, sem piscar a tela.
- Junto: **refresh sem rede não desloga mais** (só recusa do servidor desloga) — o socket
  renova na religada, que no 4G é justamente quando falta rede.
- Verificado: `flutter analyze` limpo, `flutter test` 151/151 (4 novos em
  `tempo_real_test.dart`), APK 60,2 MB. **Falta ver no aparelho.**
- Pendente: `Ambiente.versaoApp` ainda diz `0.3.7` (não acompanha o `pubspec`).

**Resposta do Opa não chegava ao app (07/12/2026, depois do deploy do `/webchat`):**

- A ida funcionou no `.14` ("mensagens entregues ao Opa"), mas **nenhuma chamada** chegou a
  `integracoes/opa/mensagens` — nem as do robô, que em 03/10 vinham por ela. Com o widget
  novo o Opa entrega a resposta **pelo socket** (`Message(id, 'recebida', msg)`, mesmos
  campos: `_id`, `id_atend.nome`, `mensagem`, `objeto`, `destinatario` = contato).
  Conferido em UPD2026434415; reconectar com o `opa_session` mais novo volta ao mesmo
  atendimento `in-chat`.
- Novo `ConexoesDoOpa` (`opa/conexoes.ts`): um socket aberto por chamado em andamento no
  Opa; o worker manda por ele (não abre outro) e ele fica ouvindo. Resposta → mesmo
  `OpaService.aplicar` da rota (dedupe e anexos iguais), em fila por chamado (o Opa repete
  a mensagem; duas juntas duplicavam). `finished` → fecha o chamado na hora. A cada 30 s
  reabre o que caiu e pede o histórico (`get_mensagens_atendimento_web_chat`). Guarda cada
  `opa_session` novo. Grava o atendimento ao receber (o robô responde antes do worker).
  shortcut: um mapa por instância — com mais de uma API, travar no Redis.
- A rota da "API de envio" continua no ar, caso o Opa volte a chamá-la.
- e2e do Opa 8/8 (robô e atendente pelo socket, repetição sem duplicar, encerrar pelo
  Opa); `pnpm check` e e2e 103/103. **Não verificado:** resposta de atendente de verdade.
- **UPD2026434415** (teste) ficou aberto no Opa: encerrar pelo painel.

**Conferência geral (07/12/2026) — tudo rodado de novo, com o Opa ponta a ponta:**

- Pedido: todas as funcionalidades funcionando e o chat ligado ao Webchat do Opa!Suite.
  A ligação já existia (etapas 1–3 acima); faltava **prova automática** do caminho inteiro.
- Novo `apps/api/test/opa.e2e-spec.ts` (6 testes): um servidor socket.io local fala o
  protocolo do widget e o cliente real (`SessaoDoWebchat`) conecta nele. Cobre: 1ª mensagem
  do chamado chega ao Webchat como o visitante `updown-app-<chamado>` com o protocolo no
  nome; a seguinte volta ao mesmo visitante; resposta do atendente (rota da "API de envio")
  aparece no app com o nome, uma vez só, e não ecoa ao Opa; chave/assinatura errada = 404;
  conversa do site é ignorada; encerrar no app encerra lá. `socket.io` entrou como devDependency.
- Corrigido o teste `chat-do-noc` "áudio anexado no NOC": contava também o áudio do
  **cliente** do teste anterior (mesmo chamado). O código estava certo; o filtro agora é por
  `remetente === 'staff'`.
- Verificado neste ambiente (Postgres 16 + pgvector e Redis locais, S3 de teste no lugar do
  MinIO, SMTP de teste no lugar do Mailpit — o Docker Hub não abre daqui): migrations + seed,
  `pnpm check` (**354** unitários), `pnpm test:e2e` **101/101**, `pnpm build`, e no app
  `flutter analyze` sem erro nem aviso e `flutter test` **146/146** (Flutter 3.50.2).
- **APK 0.3.11+14 (07/12)**: `flutter build apk --release` com Flutter **3.47.1** (o do
  `.metadata`; o 3.50 recusa o AGP 9.1.0), `API_URL=https://api.updown.com.br` e
  `WS_URL=wss://api.updown.com.br/ws` (conferidos no `libapp.so`). 60,2 MB, chave de
  depuração. E2e rerodado com banco zerado: 101/101.
- **Publicação no `.14` não feita** desta sessão: a porta SSH 2225 recusa daqui e a chave
  `ianoc_deploy` não está no container. Fazer da máquina de deploy com
  `deploy/servidor/empacotar.sh` (migration 024 junto).
- **Não verificado:** contra o Opa de verdade nesta rodada (as chaves `OPA_*` ficam só em
  `/etc/updown/api.env` no `.14`), nem no aparelho. As etapas 2–3 do Opa precisam estar no
  deploy do `.14` — o pacote `-opa` de 03/10 é da etapa 1 (commit `e34685f`).

**Mudança fora de sessão (02/10/2026) — home enxuta e "Status da minha conexão":**

- **Home** ficou só com: saudação + nome do assinante (sem o ícone de usuário), selo
  empresarial no CNPJ, situação da conexão e plano, a grade de atalhos e as campanhas
  ativas. Saíram da home: "Suas conversas em aberto" (o atalho Atendimento mantém o
  contador de não lidas), "Sua conexão" (Meu Wi-Fi, Downdetector, velocidade),
  "Vantagens" (sorteio) e o rodapé de auditoria. `CartaoDoDowndetector` e
  `CartaoDeVelocidade` (`rede/cartoes_da_home.dart`) ficaram sem uso na home.
- **Atalhos novos** (agora 10): **Status da minha conexão** (turquesa) e **Verificar
  Downdetector** (magenta, abre `TelaServicos`).
- **Tela `TelaMinhaConexao`** (`rede/tela_minha_conexao.dart`): o "Meu Wi-Fi" no topo
  (Wi-Fi da UpDown / outra rede / 4G) e os dados da rede em uso. Wi-Fi: nome, sinal em
  palavras + dBm, faixa e canal, velocidade do link, IP local, gateway, máscara, IPv6,
  BSSID. Dados móveis: operadora, 4G/5G, sinal (barras + dBm), roaming. Os dois: IP
  público (pelo servidor de velocidade). Só entra o que o sistema contou. O nome do
  Wi-Fi sem permissão de localização vira botão "Permitir e ver o nome" — a tela nunca
  pede sozinha. Sinal fraco/regular mostra dica. Relê sozinha quando o celular troca de rede.
- Android: método novo `detalhes` no canal `br.com.updown/rede` (`MainActivity.kt`),
  sem permissão nova (WifiManager + `TelephonyManager.signalStrength`; geração só no
  Android 10+). Leitor em `dados/detalhes_da_rede.dart`.
- Verificado: `flutter analyze` limpo, **141** testes (7 novos em
  `minha_conexao_test.dart`, 3 da home trocados), `flutter build apk --debug` ok.
  **Falta ver no aparelho** os valores reais de sinal/faixa/operadora.

**Mudança fora de sessão (30/09/2026) — tela "Caiu para todo mundo?" com status real dos apps:**

- Pedido: tela como o "Downdetector" do modelo, com os logos e o status de cada app.
  **Não** lemos o Downdetector: sem API gratuita, com verificação anti-robô, e contornar
  isso fere os termos de uso e republica dado da Ookla (decisão com o usuário em 30/09).
- **Status real, de duas fontes**, montado por `ChecadorDeServicos` (`apps/api/src/
  servicos/`) a cada minuto, fora do ciclo de request (invariante 4), com trava no Redis
  para uma instância só verificar:
  - `checagem`: GET em WhatsApp, Instagram, YouTube, Netflix, Google, Facebook, TikTok e
    Steam, de dentro da nossa rede. Resposta < 500 = no ar. Fora do ar = 3 falhas
    seguidas; instável = falhou agora, 2+ falhas em 10 min ou 4x mais lento que o normal
    dele. Rodada em que ≥ 70% falha junto é descartada (é a nossa saída, não os apps) e a
    tela diz isso.
  - `oficial`: Statuspage público do Discord e da Epic Games (`/api/v2/status.json`).
  - Conferido desta máquina em 30/09: os 8 sites responderam (71–479 ms) e as duas páginas
    oficiais disseram `none`.
- Rota `GET /services/status` só lê o painel do Redis (15 min de validade; sem ele, tudo
  "sem dados"). Contratos `StatusDeServico`/`PainelDeServicos`; `sem_dados` é o primeiro
  valor da enum para um valor novo nunca virar "online" num app antigo.
  `CHECAGEM_DE_SERVICOS=false` desliga (servidor sem saída para a internet); em teste
  fica desligado sempre. 16 testes unitários da regra (`avaliacao.test.ts`).
- App: `TelaServicos` (resumo colorido, lista com os logos das marcas via `simple_icons`,
  selo que pulsa em instável/fora, folha com o porquê e "Ver reclamações no
  Downdetector" no navegador do sistema). O cartão da home mostra 6 logos com o ponto de
  status e leva à tela; o Atendimento também tem o atalho.
- **"Online" virou "Respondendo"** (30/09, pedido do usuário): o Google aparecia "Online"
  no app com o Downdetector amarelo. As duas medidas são diferentes (nossa checagem ×
  reclamações), e o app não pode afirmar o contrário do Downdetector. O selo, o resumo
  ("Todos respondendo"), a linha de cada app ("Respondeu em N ms à UpDown") e o cartão da
  home passaram a dizer o que de fato foi medido. A folha explica a diferença, e o botão
  geral virou "Ver reclamações no Downdetector", com destaque. Ler o site do Downdetector
  ou driblar o anti-robô foi **recusado de novo**. Refletir o amarelo de lá só é possível
  com o Downdetector Explorer (pago, Ookla); fica como TODO(negócio).
- TODO(conferir): caminhos do Downdetector de Facebook, Discord, Steam e Epic seguem o
  padrão do site, mas não foram abertos (anti-robô). Conferir tocando no app.
- **Ícones mais vivos no app todo**: `IconeEmCaixa` virou selo em degradê com ícone branco
  e sombra da própria cor; cada ferramenta/assunto com o seu matiz; atalhos da home com o
  ícone em bolha, ícone grande esmaecido no canto e leve afundar ao toque.
- Verificado: API 266 testes, tipos e lint limpos; app `flutter analyze` limpo, 115
  testes (5 novos da tela). Visual conferido no navegador a 375 px com painel de mentira.
  **Para chegar ao celular:** deploy da API (o `.14` precisa de saída HTTPS para esses
  domínios) e APK novo.

**Mudança fora de sessão (29/09/2026) — visual novo do app, a partir das referências do negócio:**

- **Home**: topo navy de ponta a ponta (saudação, situação da conexão, plano) com
  **grade de 8 atalhos coloridos** — Resolver sozinho, Faturas e pagamento,
  Atendimento (com contador de não lidas), Clube de Cupons, Velocidade, Planos e
  serviços, Sorteios, Indique e ganhe. Nenhum atalho abre conversa nova (a decisão de
  25/09 continua valendo): "Atendimento" leva à aba. Os cartões "Resolver sozinho" e
  "Faturas" viraram atalhos; abaixo ficam "Sua conexão" (Meu Wi-Fi, Downdetector,
  velocidade) e "Vantagens" (sorteio).
- **Entrada**: fundo azul da marca com os "U" do logo em traço neon, **desenhado em
  código** (`fundo_da_entrada.dart`, sem imagem no pacote), "Seja bem-vindo(a)!",
  rótulos acima dos campos, "MOSTRAR" na senha e botão em pílula ciano. Sem o ícone
  redondo, como pedido. O rodapé do modelo dizia "ONLINE"; saiu, porque a tela não
  confere nada e o indicador seria falso.
- **Tema**: azul de ação `#1463F3` no lugar do índigo nos botões e ícones do tema claro,
  barra superior e barra inferior em navy nos dois temas, `GrupoDeMenu`/`ItemDeMenu`
  para listas (o Perfil já usa). Cores dos atalhos conferidas para texto branco
  (≥ 4.5:1).
- Verificado: `flutter analyze` limpo, **107** testes (2 atualizados para o layout
  novo), home, entrada e Perfil conferidos no navegador a 375 px. **Falta ver no
  aparelho** (barra de status clara sobre o topo navy).
- **Segunda passada (mesmo dia): o modelo em todas as telas.**
  - Tema: barra superior com título centralizado e "<", botões contornados em azul,
    filtros em pílula, abas em pílula, folhas de baixo e diálogos arredondados, `Card`
    com sombra macia. Componentes novos em `comum/widgets.dart`: `CabecalhoDaAba`,
    `CartaoTocavel`, `IconeEmCaixa`, `SeloDeSituacao`, `TituloDeSecao`.
  - Abas Atendimento, Clube, Vídeos e Perfil abrem com o topo navy, como a home
    (o casco não põe mais SafeArea em cima).
  - Atendimento: cartão "Falar com um atendente" e "Resolva sem esperar" (reiniciar,
    Wi-Fi, desbloqueio). **Sem "online agora"**: o app não sabe se há atendente.
  - Conversa: avatar da UpDown no topo e ao lado das mensagens do atendente; as do
    cliente em azul-claro; campo em pílula.
  - Faturas: a fatura em aberto em destaque ("Fatura de outubro/2026", valor grande,
    PIX e boleto) e as pagas em "Histórico de pagamentos", na mesma tela.
  - Planos: "Seu plano hoje" com selo Ativo, planos com ícone colorido e preço/mês.
  - Clube: faixa roxa "Mais vantagens para você!", abas e filtros em pílula.
  - Selo DEMO agora opaco: o translúcido sumia sobre o navy.
  - Conferido no navegador (claro e escuro) com dados de mentira: Início, Atendimento,
    Conversa, Nova conversa, Clube, Vídeos, Perfil, Faturas, Planos, Ferramentas,
    Velocidade e a folha do Wi-Fi. Não conferidas na tela (só herdam o tema): Sorteio,
    Indicação, Trocar senha, Artigo, Vídeo, cupom e liberação de 48 h.

**Mudança fora de sessão (25/09/2026) — campanhas da home e console novo:**

- **Cartão "Campanhas ativas" na home do app**, logo abaixo da saudação: carrossel de
  imagens publicadas pelo painel — sorteio em andamento, marketing e aviso de
  manutenção. Some quando não há nada no ar. Toque pode abrir o sorteio, o Clube ou
  um link `https://` (navegador do sistema). Tabela `campaigns` (migration 018, fora
  da RLS: não é dado do assinante), permissão nova `campaign.write`, rotas
  `staff/admin/campaigns` (painel) e `content/campaigns` (app).
- A imagem sobe do navegador direto para o MinIO por URL assinada (JPG/PNG/WebP, até
  5 MB, 16:9 sugerido). Publicar confere que ela chegou **e** que é imagem pelos
  magic bytes. Situação (rascunho/agendada/no ar/encerrada) é calculada, não gravada.
- **Console com a identidade do NOC** (tokens de `Topologia-NOC.github.io`): lateral
  #171c64 com menu agrupado, barra #01017a, tema escuro padrão com alternância para
  claro, nova página **Visão geral** (`/`) com indicadores e atalhos, login
  redesenhado. As telas antigas herdam o visual pelos nomes de variável antigos.
- Verificado: `campanhas.e2e-spec.ts` 8/8 contra Postgres + MinIO; 7 testes unitários;
  3 testes de widget no app; `flutter analyze` limpo; migration 018 aplicada,
  desfeita e reaplicada.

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

## Defeitos conhecidos

- ~~Contador de não lidas sem tempo real~~ e ~~console sem WebSocket~~ — fechados em
  28/09/2026 (entrada "Chat no app ligado à fila do console").
- `[baixa]` **O "digitando" só vai do cliente para o console, não o contrário.** O
  gateway não sabe de quem é o chamado para endereçar o aviso do atendente, e
  perguntar ao banco é o que ele não faz. Caminho: rota na API que publica o aviso.
  — `apps/ws/src/main.ts`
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
| Texto de venda dos planos | os 4 benefícios do site | Comercial | **resolvido** — o Comercial escreve no console (Planos e preços), migration 019 |
| Velocidade de subida dos planos | metade da descida (o site não informa) | Comercial | **pendente** — corrigir no console quando confirmarem |
| Faixas de IP da rede UpDown (`REDE_UPDOWN_CIDRS`) | vazio — o "Meu Wi-Fi" diz só Wi-Fi ou 4G | Operação | **pendente** — sem a lista, o app não separa "Wi-Fi de casa" de "Wi-Fi do vizinho" |
| Velocidade "chegando" no teste do app | ≥ 80% do contratado no download | Comercial / Jurídico | **em uso** — só texto na tela, medido pelo Wi-Fi |
| Qual papel atende qual departamento | admin e supervisor: todos; suporte: suporte; financeiro: financeiro; vendas: vendas + indicações. Cancelamento (retenção) e SAC ficaram só com o supervisor | Operação | **em uso** — `roles.channels`, migration 016 |

O número do indique-e-ganhe agora **aparece na tela do cliente** ("R$ 50,00 de
crédito") e vira lançamento em `referral_rewards`. Mudar depois da demonstração é
mudar uma variável de ambiente, mas quem já viu R$ 50 na tela vai cobrar R$ 50.

## Bloqueios externos

| Item | Status | Impacto |
|---|---|---|
| Acesso de homologação ao IXC | não solicitado | Situação financeira, liberação e conversão de indicação são adaptador falso, com selo DEMO |
| Migração das ONUs para o ACS novo | **em andamento** | DNS de `acs.updown.com.br` no `.14` desde 23/09/2026. Troca de senha e reboot **confirmados pelo app, de fora da rede**, na ONU de teste (190.111.111.6) às 14:34–14:40. Falta: acompanhar a frota chegando e o painel web das ONUs |
| **Autorização legal do sorteio (§9.3)** | **não protocolado** | `RAFFLE_LIVE=false` **e** `raffles.simulated = true`. A página pública diz "SIMULAÇÃO" em letra grande, e a API recusa apurar valendo sem o número da autorização |
| Contrato e aceite de termos com os 8 parceiros | fictícios | O clube inteiro é demonstração. Parceiro real exige contrato assinado e aceite de tratamento de dados entre controladores (§10) |
| ffmpeg e CDN para vídeo | não provisionados | Sem transcodificação e sem arquivo HLS; o app mostra o acesso concedido, não o vídeo |
| Prazos legais de retenção (Marco Civil / Anatel) | não confirmado | App corta em 90 dias |
| ClamAV | não provisionado | Varredura simulada |
| Emulador ou aparelho Android | não disponível | O app só foi verificado no navegador |

## Entrada: credencial do IXC no app, MFA desligado no console (21/09/2026)

Pedido do negócio, para a demonstração ser percorrida sem fricção. As duas mudanças
enfraquecem autenticação de propósito e estão marcadas com `TODO(segurança)` no
código, nas duas pontas.

**No app, o assinante entra com a credencial da Central do Assinante.** Documento e
senha — os mesmos do cadastro do IXC, sem segunda base de senha para o provedor
manter. O OTP por e-mail saiu da tela (a rota `/auth/otp` continua na API e é o
caminho natural do "esqueci minha senha"; o e2e da sessão 2 usa ela).

- **A senha é cópia, não consulta.** A invariante 4 proíbe chamar o IXC dentro do
  ciclo de request, e login é o request mais síncrono que existe. A sincronização
  traz a credencial para o Postgres — como já traz nome, endereço e plano — e a
  conferência é local. Com o IXC fora do ar o assinante continua entrando, que é
  justamente quando ele mais precisa abrir chamado.
- **`central_password_hash` é Argon2id; a senha em claro nunca toca disco nosso.**
  `central_login` fica em claro porque é a chave de busca do login.
- **Documento inexistente gasta o mesmo tempo de CPU que assinante de verdade.**
  Sem o hash de equalização, a rota responderia na hora para quem não existe e em
  ~50 ms para quem existe: o relógio entregaria quem é cliente, com a resposta
  dizendo sempre a mesma coisa. Tem teste comparando as duas respostas.
- **A recusa entra no `audit_log`** (`auth.login_failed`), sem a senha em lugar
  nenhum — nem em claro, nem em hash. Rajada de senha errada é o desenho de força
  bruta, e silêncio não vira alerta.
- Migration `015_credencial_da_central_ixc`, reversível. Ela também tira o `UPDATE`
  de `customers` do papel `updown_app`: quem escreve credencial é a sincronização,
  que roda como dono. Revogar só as colunas novas não teria efeito — privilégio de
  tabela não se divide por coluna.

**No console, `STAFF_MFA=false`.** A senha basta e a segunda etapa não aparece. O
caminho do TOTP continua inteiro atrás da chave: com `STAFF_MFA=true` tudo volta,
inclusive o cadastro no primeiro acesso e o `pnpm totp`. O `audit_log` do login
passou a gravar `mfa: true|false` — sem isso a cadeia não distinguiria acesso com e
sem segundo fator, e a pergunta "quem entrou sem MFA?" não teria resposta.

Conta curta da demonstração: usuário `admin`, senha `admin`, papel `admin`. O campo
continua sendo `email` na tabela; o contrato passou a aceitar identificador sem
arroba, e o `<input>` deixou de ser `type="email"` — o navegador recusava `admin`
antes de a requisição sair.

**TODO(segurança) — o que precisa acontecer antes de qualquer ambiente
compartilhado:** `STAFF_MFA=true`, apagar a conta `admin`/`admin`, e trocar
`central123` pela senha real de cada assinante, vinda da sincronização com o IXC.

### Clientes reais do IXC (21/09/2026)

O negócio decidiu usar a base real do provedor, com **todos os clientes ativos**, e
conferir a senha **no IXC a cada login** — não uma cópia local. Está no ar:
`ixc.updown.com.br/webservice/v1`, com o mesmo token que o coletor do
`Topologia-NOC.github.io` já usa. `IXC_MODE=real`.

**Espelho (`pnpm ixc:sincronizar`, `--aplicar` para gravar).** 12.932 clientes e
14.611 contratos lidos do IXC; **8.399 clientes ativos com documento válido e 9.744
contratos** gravados em `customers`/`contracts`, com documento cifrado e busca por
`doc_hash`. A base sintética do seed (300 clientes) continua ao lado, intacta — o
`ixc_id` do seed não colide com o do ERP.

**Login (`central.real.ts`).** O app consulta o IXC a cada entrada. É exceção
consciente ao §3.3 do plano ("nenhuma chamada externa no ciclo de request"): com o
IXC fora do ar, ninguém entra. Mitigação: 6 s de tempo limite
(`IXC_LOGIN_TIMEOUT_MS`), disjuntor próprio e 503 com texto em português — nunca
"senha errada", que acusaria de errado quem digitou certo.

O que este IXC ensinou, e que nenhuma suposição teria acertado:

- **`cnpj_cpf` é guardado formatado** (`505.036.808-18`). A busca por dígitos não
  achava nada. Agora a primeira tentativa é pelo texto formatado, e a segunda, com
  `like` sobre os dígitos, cobre base que grava cru.
- **Consulta sem resultado volta sem a chave `registros`** — não é erro, é zero. O
  `IxcHttp` tratava a ausência como falha, e o login respondia **503** ("tente de
  novo") para documento inexistente, quando a resposta certa é "não confere". Um
  manda tentar de novo; o outro, não.
- **A senha da Central vem em texto puro pela API.** Não é escolha nossa e não dá
  para consertar daqui; o que dá é não piorar — ela não é gravada, não entra em log
  e não entra no `audit_log`. A bandeira `senha_hotsite_md5` manda quando o valor
  está em md5; sem ela, a forma decide. `conferirSenhaDoIxc` tem teste próprio: 7
  casos, incluindo o que garante que `Senha123` **não** entra como `senha123` — a
  primeira versão normalizava os dois lados e jogava fora a diferença de caixa de
  toda senha da base.
- **`0000-00-00` é data preenchida.** O MySQL do IXC grava data vazia assim, e
  "preenchido" era o que decidia contrato cancelado: a base inteira entrava como
  cancelada, e o `new Date()` quebrava a gravação.
- Quatro documentos aparecem em mais de um cliente do IXC (cadastro duplicado). O
  espelho fica com o último, porque o documento é a chave de login. Não é defeito
  do espelho; é cadastro duplicado no ERP, e vale arrumar lá.

**Escrita no IXC continua fora.** `IXC_MODE=real` vale só para leitura e login. A
liberação de 48 h — que é ESCRITA no ERP de quem fatura — segue no mock de
propósito: ela entra com decisão escrita, auditoria e idempotência, não de carona
numa troca de modo.

Verificado contra o IXC de verdade: CPF real com senha errada responde **401** em
~0,5 s e o log registra `senha da central nao confere` (prova de que o cliente foi
achado e a comparação rodou); CPF inexistente responde **401 igual**; o corpo sai
`[redigido]` no log. O caminho de sucesso só pode ser conferido por quem tem uma
senha real — não entrei na conta de assinante nenhum para testar.

**Com `IXC_MODE=real`, a base sintética não entra mais** (`central123` só vale no
modo `mock`): o clube, o sorteio e os chamados de demonstração estão amarrados aos
300 clientes do seed, e cliente real ainda não tem bilhete nem cupom. Para
percorrer o roteiro da demonstração, volte para `IXC_MODE=mock` e reinicie a API.

**Pendência de negócio:** retenção e descarte do cadastro real nesta máquina de
desenvolvimento depois da demonstração. `TODO(negócio)`.

Verificado contra o backend real: login do app com senha certa, senha errada e
documento inexistente (as duas recusas com a mesma resposta); console entrando em
uma etapa com `admin`/`admin`; `grep central123 /tmp/api.log` sem ocorrência (o
corpo sai `[redigido]`); cadeia de auditoria íntegra em 979 eventos.

`pnpm check`: 17 tarefas, **122** testes. E2e: **31** (25 da sessão 2 + 6 novos).
App Flutter: `flutter analyze` limpo, **59** testes.

## Entrada: o administrador gerencia as contas do console (22/09/2026)

Pedido do negócio. O console ganhou a aba **Usuários** (`/usuarios`): criar conta,
trocar papel, suspender e reativar, redefinir senha, zerar o segundo fator e remover.
Até aqui, cadastrar atendente era `INSERT` na mão no Postgres.

**`staff.read` vê, `staff.write` mexe.** A divisão já existia desde o seed da sessão 4
— o supervisor tem `staff.read`, o administrador tem `*` — e é ela que deixa o
supervisor conferir quem tem acesso sem poder se promover. Quem não tem `staff.read`
não recebe a aba nem a rota (403).

**O que separa isto de um CRUD**, e cada item tem teste:

- **Alterar papel ou suspender corta a sessão que já estava aberta.** O token do
  console dura 8 h e **carrega as permissões dentro dele**: sem o corte, "suspenso"
  seria um rótulo no banco por mais oito horas, e rebaixar de `admin` para `suporte`
  não tiraria o `*` de quem estava com a aba aberta. O corte é um carimbo por
  atendente no Redis (`staff:revogado:<id>`, TTL igual ao do token) e o `JwtAuthGuard`
  recusa token emitido antes dele — uma leitura por requisição de atendente.
  Redis fora do ar **fecha** o console, e é a direção certa: ele já é dependência
  dura da API (OTP, idempotência, limite de taxa).
- **A senha nunca é lida, logada nem devolvida.** Só o Argon2id vai ao banco. O
  `audit_log` do `staff.password_reset` guarda o **motivo** (obrigatório, como a
  justificativa de `doc.reveal`) e não a senha — nem em claro, nem em hash: hash na
  cadeia é material de ataque offline para quem puder lê-la.
- **Ninguém deixa o console sem administrador.** Mexer no próprio papel ou no próprio
  acesso é 403 (corrigir o próprio nome, não — isso é cadastro, não poder), e
  rebaixar/suspender/remover a última conta que administra é 409. A contagem olha
  para a **permissão**, não para a chave `admin`: um papel com `staff.*` administra
  tanto quanto o chamado "Administrador", e amarrar a regra ao nome protegeria a
  palavra em vez da capacidade.
- **Remoção é lógica.** `updown_app` não tem `DELETE` em tabela nenhuma (migration
  010) e a conta aparece em `tickets.assigned_to` e em cada elo que gerou. Apagar a
  linha transformaria a linha do tempo em "Desconhecido respondeu ao chamado". O
  e-mail fica reservado, e a recusa de recadastro **diz isso** em vez de "tente de
  novo".
- **Um evento de auditoria por natureza de mudança** (`staff.role_changed`,
  `staff.status_changed`, `staff.password_reset`, `staff.mfa_reset`,
  `staff.user_created`, `staff.user_removed`, `staff.user_renamed`) — e não um
  `staff.user_updated` guarda-chuva. Quem procura "quem virou administrador este mês"
  precisa de uma ação para filtrar, não de um JSON para ler linha a linha.

**A tela não edita as permissões de um papel, de propósito.** A lista é acoplada ao
código (`@ExigePermissao('doc.reveal')`); campo livre criaria papel que não autoriza
nada — ou que autoriza tudo por erro de digitação. Cada linha mostra as permissões
que o papel carrega, porque "Supervisor de atendimento" não diz que a pessoa lê o
documento de qualquer cliente; `doc.reveal` diz.

**Duas notas sobre a trava do último administrador.** Ela é a *segunda* barreira: com
o banco coerente, quem chama a rota é um administrador ativo e já conta como "o outro
que sobrou", então a regra de não mexer em si mesmo bastaria. Ela existe para quando
essa premissa não vale — alguém suspende contas por fora (um `UPDATE` no Postgres, um
script) e quem está com o console aberto segue com token válido. O e2e monta
exatamente esse estado. E o casamento de permissão (`permite`) saiu do `PapelGuard`
para `@updown/contracts`: o guard e esta tela precisam da **mesma** resposta, e duas
cópias divergem no dia em que alguém mudar uma só.

`TODO(segurança)` que continua de pé: a conta `admin`/`admin` e `STAFF_MFA=false`
seguem como estão para a demonstração. Esta tela não os cria nem os perpetua — ela é
justamente por onde a conta de demonstração será apagada e as reais criadas.

Verificado contra o backend real, pelo navegador: entrei com `admin`/`admin`, criei
"Marina Prado" como suporte, suspendi (a tela respondeu "está suspenso e foi
desconectado agora"), removi com a confirmação que explica o que não volta, e a conta
sumiu da lista. No banco: `staff.user_created` → `staff.status_changed` →
`staff.user_removed`, com `deleted_at` preenchido e o e-mail sem a senha em lugar
nenhum. Cadeia de auditoria íntegra em **1268** eventos.

`pnpm check`: 17 tarefas verdes — **122** testes na API, mais **7 novos** em
`@updown/contracts` (o casamento de permissão, que mudou de casa).
E2e: **42** (31 anteriores + 11 novos em `contas-do-console.e2e-spec.ts`).

## Entrada: o papel passa a ter departamento (22/09/2026)

Pedido do negócio: "os papéis de acesso dos atendentes devem permitir ver e interagir
com seus devidos departamentos, clientes e atendimento."

Até aqui o papel respondia **o que** a pessoa pode fazer e nada respondia **com quem**.
Quem tinha `ticket.read` lia a fila inteira: o atendente de vendas abria a conversa de
cobrança de qualquer assinante, e o de suporte lia o pedido de cancelamento que a
retenção ainda estava trabalhando. Não é desconfiança da pessoa — é minimização
(§6.3): não se oferece o dado que o trabalho não pede.

**O departamento é o canal do chamado** (`tickets.channel`), o mesmo vocabulário dos
seis botões da home do app. Não criamos tabela de departamento ao lado: dois nomes
para a mesma coisa divergem no dia em que alguém cadastrar "Cobrança" e o canal
continuar `financeiro`. A coluna é `roles.channels text[]` (migration **016**), nasce
com `{*}` — toda conta existente continua enxergando o que enxergava — e tem `CHECK`
contra o mesmo vocabulário do `CHECK` de `tickets.channel`, porque `suportte` no banco
apareceria como "a fila sumiu" e não como erro.

**Duas barreiras, como manda a invariante 6.** A aplicação monta o `WHERE channel IN
(...)` (e o índice `tickets_fila_por_canal` existe para ele); a RLS refaz a conta no
banco a partir de `app.staff_channels`, que a unidade de trabalho define em toda
transação junto de `app.customer_id`. A política de `tickets` deixou de ser "é staff,
então vê tudo", e a de `messages` perdeu o atalho que liberava o atendente **sem nem
olhar o chamado**. Conferido no Postgres, como `updown_app`: escopo `*` vê 52
chamados; `suporte`, 28; `financeiro,cancelamento`, 16; escopo vazio, nenhum. Cliente e
worker (`system`) não perderam nada.

**Escopo vazio nega tudo, e isso é a escolha.** O token do console dura 8 h e carrega
as permissões dentro dele; o token emitido antes desta mudança não traz departamento e
por isso não abre fila nenhuma até a pessoa entrar de novo. O contrário — ausência
valendo por "todos" — seria liberar por omissão, que é exatamente o acesso que esta
entrada fecha.

**As recusas foram escolhidas uma a uma:**

- **Filtrar a fila por departamento alheio: 403 com o nome** ("Seu perfil não atende
  Financeiro. Você atende: Suporte."). Lista vazia faria a pessoa abrir chamado
  interno achando que era defeito; "não é com você" faz procurar quem atende.
- **Chamado de outro departamento: 404**, na leitura e no envio de mensagem. Mesma
  doutrina do chamado de outro cliente — 403 confirmaria que aquele chamado existe.
- **Ficha do cliente (linha do tempo e `doc.reveal`): 403**, e a **mesma** resposta
  para cliente inexistente. Duas respostas diferentes transformariam a rota em consulta
  de "este CPF é cliente daqui?". O vínculo é o atendimento: quem tem chamado num
  departamento seu é seu cliente. Não inventamos carteira de clientes — isso é
  decisão da Operação, não do código.

`doc.reveal` responde "pode ver documento?"; o departamento responde "de quem". O
financeiro revelava o CPF de assinante que nunca falou com o financeiro — a linha do
tempo de auditoria, que junta login, chamado, ação no aparelho e liberação de sinal, é
a visão mais completa que o console tem de uma pessoa, e passou a exigir vínculo. Essa
rota roda SQL cru e `audit_log` não tem canal para a RLS recortar: ali a checagem da
aplicação é a **única** barreira, e por isso vem antes da consulta.

De quebra, `/tickets/queue` ganhou `@SoAtendente()`. A rota não exigia papel nenhum:
qualquer token válido a alcançava, e o assinante recebia os próprios chamados no
formato da tela de outra pessoa.

**O console mostra o departamento** em vez de deixar descobrir: a fila oferece só os
filtros que a API aceitaria e diz "Seu departamento: Suporte"; a tela de contas mostra
"Atende Vendas, Indique e ganhe" ao lado das permissões, escreve "Atende todos os
departamentos" para `{*}` e **avisa em vermelho** quando um papel está sem
departamento — senão a pessoa entra, encontra a fila vazia e conclui que não há
chamado, quando o que não há é acesso. Trocar o papel continua sendo o que move alguém
de departamento: já corta a sessão aberta e já deixa elo no `audit_log`, que agora
registra `departamentos` no antes e no depois.

`pnpm -r lint` e `pnpm -r test` verdes: **177** testes unitários (5 novos em
`@updown/contracts`, incluindo o que trava "lista vazia ≠ todos").
E2e: **57 de 58** — 16 novos em `departamento-do-atendente.e2e-spec.ts`. O único
vermelho é de dados, não de código: as contas `suporte@`/`financeiro@` do seed estão
com `deleted_at` preenchido neste banco local (removidas hoje às 08:49, antes desta
mudança), então `contas-do-console.e2e-spec.ts` não consegue entrar com elas.
`pnpm db:seed` devolve o cenário.

## Entrada: adaptador GenieACS real, por TR-069 (22/09/2026)

**O que estava errado.** A troca da senha do Wi-Fi dizia "pronto" e não trocava
senha nenhuma. Não era defeito no fluxo — fila, outbox, auditoria, WebSocket e
mensagem no chamado funcionavam. Era que o token `GENIE_ACS` estava fixo no
`GenieAcsMock`, com `useExisting`, e **não existia implementação real**. O
`GENIEACS_MODE` do `.env` era lido num lugar só, para carimbar DEMO na tela de
estado do aparelho; ele não escolhia adaptador. Qualquer valor ali dava no mesmo.

**O que passou a existir.**

- `genieacs.http.ts` — cliente do NBI (porta 7557). Três regras dentro:
  o corpo da tarefa **nunca** entra em log (é por ele que a senha viaja), o `_id`
  do aparelho vai codificado na URL, e **202 não é sucesso**. O NBI responde 202
  quando aceitou a tarefa mas não alcançou o aparelho; tratar isso como 200 é
  reproduzir o defeito de origem com outra roupa. Vira `aparelho_offline`.
- `genieacs.real.ts` — `status`, `reiniciar` e `trocarSenhaDoWifi` por TR-069,
  atrás da mesma `GenieAcsPort`. O domínio não mudou uma linha.
- `integracoes.module.ts` — fábrica por `GENIEACS_MODE`, como já era com `CENTRAL`.
- Dois tipos novos em `FalhaDeIntegracao`: `aparelho_offline` e
  `aparelho_desconhecido`. Existem porque a resposta ao cliente é outra — "confira
  se o aparelho está ligado" pede uma ação dele; "estamos instáveis" pede que ele
  espere. Confundir os dois manda o cliente esperar por algo que não muda sozinho.

**A ponte de identidade, que era o problema mais difícil.** O GenieACS não conhece
contrato, e `contracts` não guarda serial, MAC nem login. O caminho é
`contratoId → contracts.ixc_contract_id → radusuarios.login (IXC) → _id no ACS`,
com o resultado no Redis por uma hora. Por isso `GENIEACS_MODE=real` **exige**
`IXC_MODE=real`, e a partida recusa a combinação errada: sem o IXC, toda troca de
senha morreria em "não achamos seu aparelho", e diagnosticar isso com a API no ar
custa uma tarde.

O caminho definitivo é outro e está anotado como `TODO(negócio)`: marcar o aparelho
no GenieACS com o id do contrato no provisionamento e buscar pela tag. Vira um salto
só e para de depender do IXC — mas mexe no provisionamento do provedor.

**Os parâmetros da senha são descobertos, não adivinhados.** Mesmo só com ZTE, a
senha do Wi-Fi não mora no mesmo lugar em todo firmware (`KeyPassphrase` direto,
`PreSharedKey.1.KeyPassphrase` ou os dois), e o GenieACS recusa a
tarefa **inteira** quando um parâmetro não existe no aparelho. O adaptador lê a
árvore antes e só manda o que existe e aceita escrita. Uma tarefa só, com as duas
faixas dentro: duas tarefas poderiam deixar senha nova em 2,4 GHz e velha em 5 GHz,
que é pior que não ter trocado nada. `GENIEACS_WLAN_INSTANCIAS=1,5` mantém as redes
de convidado fora disso.

O sinal óptico vem **desligado** (`GENIEACS_CAMINHO_SINAL` vazio). Na ZTE o caminho
costuma ser `X_ZTE-COM_WANPONInterfaceConfig.RXPower`, e o `.env.example` traz ele
comentado — mas a unidade varia por firmware, e número errado com cara de certo é
pior que número nenhum. `TODO(negócio)`: comparar o valor bruto com o RX da OLT para
a mesma ONU antes de ligar.

**Ajustes para o parque só ZTE (22/09/2026).** O provedor usa exclusivamente ZTE, e
isso mudou três coisas:

- **Tirou um defeito.** A primeira versão aceitava `PreSharedKey` como parâmetro de
  senha. Ele é a chave WPA derivada — 64 dígitos hexadecimais, não a frase do
  cliente. Mandar a frase para lá faz a ONU recusar com falha 9007 e o GenieACS
  derrubar a tarefa inteira, as duas faixas junto. Agora só `KeyPassphrase` recebe a
  senha; a ONU deriva a chave sozinha. Há teste travando isso.
- **Prefixo com hífen.** O da ZTE é `X_ZTE-COM_`, que o `[A-Z0-9_]` anterior deixava
  de fora em silêncio.
- **Mais índices de WAN.** A ZTE cria um `WANConnectionDevice` por serviço
  (gerência, internet, voz, IPTV), e a de internet pode nascer na 3 ou na 4. A busca
  pelo PPPoE agora varre de 1 a 8 em `WANDevice.1`.

O mock também passou a mostrar só modelos ZTE (F660, F670L, F680, F6600P): a
demonstração não pode exibir marca que o provedor não usa.

`pnpm lint` e `pnpm typecheck` verdes; **138** testes unitários na API, 16 deles em
`genieacs.real.test.ts`. Um desses testes já pagou o próprio custo: pegou que
`PreSharedKey` é, em TR-098, nome de *container* e de parâmetro ao mesmo tempo, e que
decidir pelo nome fazia o adaptador escrever no container e nunca chegar na senha,
um nível abaixo. Quem decide agora é a forma do nó (`_value` presente), não o nome.

**O que continua pendente.** `GENIEACS_MODE` fica em `mock` até chegar a URL do NBI.
Enquanto estiver assim, o cartão de sucesso do app ainda diz "A senha nova já está
valendo" sem selo DEMO — o selo só existe no cartão de estado do aparelho. Com o
modo em `mock`, isso continua sendo uma promessa que ninguém cumpriu.

## Entrada: GenieACS próprio no servidor 190.111.110.14 (23/09/2026)

**Por que.** O ACS em que as ONUs estão hoje (`acs.updown.com.br` → `31.57.174.89`)
deixa o NBI só no loopback e não aceita SSH daqui. A API do app não tinha como chegar
nele, e é por isso que reboot e troca de senha continuavam simulados.

**O que foi instalado no `.14`** (Ubuntu 22.04, container LXC, junto do `noc.service`
e do Caddy que já estavam lá — nenhum dos dois foi alterado além do bloco novo no Caddy):

- MongoDB 7.0 com autenticação, só em `127.0.0.1:27017`. Usuário `acs`, banco `genieacs`.
- GenieACS (master, 1.3.0-dev) em `/opt/acs/genieacs`, usuário de sistema `acs`,
  unidades `acs-cwmp`, `acs-nbi`, `acs-fs`. Ambiente em `/etc/acs/acs.env`, logs em
  `/var/log/acs`. **Fora de `/opt/noc` de propósito**: lá mora a Topologia, e o
  `install.sh` do kit faz `chown -R` na pasta inteira.
- Caddy: bloco `http://190.111.110.14, http://acs.190-111-110-14.sslip.io` publicando
  `/tr069` (CWMP) e `/fs/`. **http puro**: ONU ZTE não segue redirecionamento para https.
  Backup do Caddyfile anterior em `/etc/caddy/Caddyfile.antes-do-acs.*`.
- Preset `noc-portal-refresh` do kit (`tools/seed-acs.mjs`): mantém o login PPPoE
  atualizado, que é por onde o adaptador acha a ONU do contrato.

Conferido com o `cpe-sim.mjs` do kit pela URL pública: 14 aparelhos simulados fizeram
Inform e foram registrados; depois foram apagados. O ACS está vazio.

**Como a API alcança o NBI.** A 7557 não sai do loopback. Da máquina da API:

```bash
ssh -i ~/.ssh/ianoc_deploy -N -L 7557:127.0.0.1:7557 root@190.111.110.14
```

e `GENIEACS_BASE_URL=http://127.0.0.1:7557` (já está no `.env`). Sem o túnel no ar, o
modo real responde "instável".

**Atualização do mesmo dia.** O DNS de `acs.updown.com.br` foi movido para o `.14` na
HostGator, e o Caddy passou a aceitar esse nome em http. ONU de teste: `190.111.111.6`
(F670L, PPPoE `gabriel.vinte.vn`, contrato IXC 14277).

- **Pedido de conexão exige credencial.** A ZTE nunca devolve `ConnectionRequestPassword`
  ao ACS, então o GenieACS tentava em branco e levava `Incorrect connection request
  credentials` — a ação só sairia no próximo Inform. Corrigido com
  `cwmp.connectionRequestAuth = AUTH("ACSUpdown", "<senha>")` na coleção `config`.
  **Nesta versão (1.3-dev) um caminho de parâmetro dentro de `AUTH()` chega vazio**; o
  usuário tem de ser literal. Depois disso: pedido de conexão com 200 em 0,5 s.
- `GENIEACS_MODE=real` ligado. Pelo adaptador real, o status da ONU de teste veio do
  aparelho (online, F670L). `ssid` vem `null`: o preset não mantém o Wi-Fi fresco, de
  propósito.

**O que falta, na ordem (original):** (1) decidir como as ONUs chegam ao `.14` — ver pendências;
(2) com uma ONU de teste informando lá, trocar `GENIEACS_MODE=real`, reiniciar a API e
testar status, reboot e senha; (3) só depois, a autenticação dos CPEs
(`deploy/mongo/02-auth-cpe.js` do kit).

## Entrada: painel web do ACS com contas e perfis (23/09/2026)

São **dois painéis**, cada um com os mesmos três perfis:

1. **noc-portal** (Next.js, código em `C:\projetoNOC\TR70\TR070\noc-portal`) — é o que
   responde em `https://acs.updown.com.br` ("Entrar · UpDown Internet"). Ganhou a tela
   `/painel/usuarios` e o perfil entra na sessão; ver o README de lá, seção "Perfis da
   equipe no painel". Testado localmente (build + API); **falta publicar no `.14`**.
2. **genieacs-ui** — `deploy/acs/painel.sh` sobe a unidade `acs-ui` (`127.0.0.1:3100`, a
   3000 é da API). Contas e perfis são os do próprio GenieACS (Admin → Users /
   Permissions), com três perfis criados pelo script.

A 1ª execução (23/09, 18h) subiu o `acs-ui` e criou a conta `admin`, mas publicou o painel
em `https://acs.updown.com.br`, que já era do noc-portal — ficou sem efeito. O script
agora usa `painel-acs.updown.com.br` (precisa de registro A na HostGator) e remove o
bloco antigo do Caddyfile.

| Perfil | Pode |
|---|---|
| `administrador` | tudo, inclusive criar contas e editar perfis |
| `edicao` | operar ONUs (tarefas, reboot, parâmetros, tags, presets, provisions, arquivos); lê views e config; não vê contas nem perfis |
| `visualizacao` | só leitura; não manda tarefa nem edita nada |

**Ordem de propósito:** com `users` vazia, o `/init` do genieacs-ui deixa qualquer um
criar `admin/admin`. O script cria o administrador (senha perguntada, hash igual ao do
GenieACS) **antes** de subir o painel.

## Entrada: app no ar pela internet, em api.updown.com.br (23/09/2026)

O backend saiu do PC (`192.168.1.80`) e foi para o `190.111.110.14`, ao lado do
GenieACS. O APK novo fala com `https://api.updown.com.br` e `wss://api.updown.com.br/ws`
e funciona de qualquer rede.

**Sem Docker, de propósito.** O servidor é um LXC não privilegiado no Proxmox; o runc não
consegue ajustar `net.ipv4.ip_unprivileged_port_start` lá dentro e nenhum contêiner
roda (os da Evolution API já estavam parados por isso). Tudo nativo, tudo em `127.0.0.1`:

| Peça | Serviço | Porta |
|---|---|---|
| Postgres 16 + pgvector (cluster próprio; o 18 da 5432 é de outro sistema) | `postgresql@16-updown` | 5433 |
| Redis 7 (repositório oficial; o 6.0 do Ubuntu é velho para o BullMQ) | `redis-server` | 6380 |
| MinIO (binário tirado da imagem do quay.io — `dl.min.io` responde 410) | `minio` | 9100 |
| API / ws-gw | `updown-api` / `updown-ws` | 3000 / 3001 |

Caddy publica `api.updown.com.br` (`/ws*` → 3001, resto → 3000) e `midia.updown.com.br`
(→ MinIO; as URLs pré-assinadas são desse host). DNS na HostGator, registros A.

**Produção de verdade, porque agora é internet:** `NODE_ENV=production` (o código fixo
`000000` de OTP deixa de valer e o Swagger some), `STAFF_MFA=true`, e API/WS escutam
só no loopback — `HOST`/`WS_HOST` novos; o padrão continua `0.0.0.0` no desenvolvimento.
Conferido de fora: HTTPS válido, `/health` com as três dependências, WS recusa sem token,
`000000` recusado, senha errada da Central recusada pelo IXC, 3000/3001/5433/6380/9100
fechadas. Status da ONU de teste pelo adaptador real, rodando no servidor: online.

**Como atualizar:** `bash deploy/servidor/empacotar.sh <pasta-fora-do-repo>` (sem
`--com-dados`: o banco do servidor passa a ser o de verdade), enviar a pasta para
`/root/updown-deploy/` e rodar `bash /root/updown-deploy/instalar.sh`. O instalador é
idempotente e nunca restaura banco nem mídia por cima de dado existente.

**Três coisas que o deploy ensinou:**
- `zod-to-json-schema` era importado por `contracts` sem estar declarado desde a
  sessão 1 — funcionava por estar solto no `node_modules` local. Declarado.
- `EnvironmentFile` do systemd não tira comentário do fim da linha; o `api.env` é gerado
  limpo pelo `empacotar.sh`.
- `tar` do Windows grava uid 197613; extraído como root num LXC, falha. Empacota com
  `--owner=0` e extrai com `--no-same-owner`.

**Atenção:** a partir daqui existem **dois bancos** — o do PC e o do servidor, que
divergem. O de verdade é o do servidor.

## Entrada: troca de senha falhava em ONU recém-chegada ao ACS (23/09/2026)

**Sintoma.** Pelo app, "Não conseguimos completar agora" na ONU de teste. Log:
`nenhum parametro de senha do Wi-Fi encontrado na arvore do aparelho`.

**Causa.** O adaptador só lia a árvore que o ACS **já tinha**. O preset de leitura deixa
o Wi-Fi de fora de propósito, então num ACS novo — ou em qualquer ONU que acabou de
migrar — o ramo `WLANConfiguration` simplesmente não existia. No ACS antigo funcionava
porque alguém já tinha lido o Wi-Fi antes.

**Correção.**
- Sem caminho de senha conhecido, o adaptador pede à ONU (`refreshObject`) **só as
  instâncias configuradas** (`GENIEACS_WLAN_INSTANCIAS`, 1 e 5), uma de cada vez, e olha
  de novo. Medido na F670L: uma instância leva 0,5–1,5 s; o ramo inteiro (8 instâncias)
  passou de 6 s na primeira leitura e o NBI desistiu com 202. Instância que a ONU não
  tem (aparelho de uma faixa) é pulada.
- Cada passo (achar, ler, atualizar, gravar) roda no disjuntor separado: somados, não
  cabem nos 10 s de uma operação.
- `timeout` explícito no `connection_request` (`GENIEACS_TIMEOUT_MS` − 1,5 s). O padrão
  do NBI é 3 s.
- **202 agora tira a tarefa da fila.** Antes, o 202 virava erro para o cliente mas a
  tarefa ficava guardada no ACS e rodava no próximo informe — o app dizia "não deu certo"
  e minutos depois a senha mudava sozinha.

**Confirmado pelo app às 14:34 e 14:40:** senha trocada nas duas faixas (4 parâmetros:
`KeyPassphrase` e `PreSharedKey.1.KeyPassphrase` em cada uma) e reboot, com auditoria
`device.wifi_password`/`device.reboot`/`device.finished` encadeada.

A ONU de teste já tem o ramo no ACS (2,4 GHz "Star Labs" na instância 1, 5 GHz na 5,
ambas com `KeyPassphrase` e `PreSharedKey.1.KeyPassphrase` graváveis). 143 testes na API,
5 novos para isto.

## Entrada: Wi-Fi com nome e senha atuais no app (23/09/2026)

A folha "Trocar a senha do Wi-Fi" virou **"Nome e senha do Wi-Fi"**: mostra o nome de cada
faixa e a senha atual (escondida até o cliente tocar em mostrar) e deixa trocar os dois.

- **`GET /devices/:contrato/wifi`** lê na ONU na hora (`refreshObject` das instâncias 1 e 5
  antes de ler — o cliente pode ter trocado pelo próprio roteador). `Cache-Control: no-store`,
  30 por hora. A F670L devolve `KeyPassphrase` na leitura; aparelho que devolver vazio
  aparece como "O aparelho não informa a senha".
- **Ler a senha é ação sensível**, como revelar documento: `device.wifi_read` na auditoria,
  com quem e quando — nunca o valor. A senha passa pela API e não é gravada nem logada
  (`senha` já estava na redação de log).
- **`POST /devices/:contrato/wifi-password`** aceita `novaSenha`, `novoSsid24` e `novoSsid5`,
  pelo menos um. Tudo numa tarefa `setParameterValues` só; se faltar ou for somente leitura
  qualquer parâmetro pedido, recusa a mudança inteira. Só nome vira ação `wifi_ssid`
  (`device.wifi_ssid` na auditoria, com o nome — não é segredo). O APK anterior, que manda
  só `novaSenha`, continua funcionando.
- O app só envia o que mudou (mandar o mesmo nome derrubaria o Wi-Fi à toa).

Conferido no servidor, na ONU de teste: 2,4 GHz "Star Labs" e 5 GHz "Star Labs 5G", senha
de 9 caracteres nas duas. API: 147 testes (+4). App: 61 testes (+2), `flutter analyze` limpo.

## Entrada: desbloqueio de confiança de verdade no IXC (23/09/2026)

**Decisões do negócio:** o IXC manda nas regras (prazo e limite do parâmetro de desbloqueio
de confiança); o app mostra se o contrato está bloqueado e só oferece o desbloqueio nesse
caso; chamada direta dentro do request, exceção ao §3.3 como o login da Central (o app
espera a resposta na tela — nada de APK novo por causa do fluxo).

**O teste que ensinou.** `POST /webservice/v1/desbloqueio_confianca {"id":"14277"}` (sem
`ixcsoft: listar`) respondeu `{"type":"success","message":"O CONTRATO FOI DESBLOQUEADO COM
SUCESSO POR 1 DIA..."}` em 5,3 s — **com o contrato ativo**. O IXC não recusa: marcou
`desbloqueio_confianca_ativo=S`, `nao_bloquear_ate=2026-09-24` e
`dt_ult_des_bloq_conf=2026-09-23` (era 17/07). Desfazer no IXC: pendente, pela tela do
contrato (a API edita com o registro inteiro e o classificador barrou a leitura).

**O que passou a existir.**
- `ixc.acoes.ts` — a ÚNICA escrita no IXC. Nunca repete sozinha (tempo esgotado não diz se
  executou). Mensagem do IXC sai de CAIXA ALTA para frase normal.
- `ixc.real.ts` (`IXC_LIBERACAO_MODE=real`, separado do `IXC_MODE` do login):
  situação lida na hora (`cliente_contrato.status_internet` CM/CA/FA = bloqueado; títulos
  em aberto por `grid_param`); desbloqueio **só se o contrato estiver bloqueado no IXC**,
  relido imediatamente antes; prazo = `nao_bloquear_ate` (fim do dia, São Paulo);
  idempotência 24 h no Redis e trava por contrato contra dois aparelhos ao mesmo tempo.
- Serviço: a regra do app roda **antes** do IXC. Antes rodava depois — uma recusa do app
  chegaria com o desbloqueio já feito e o recurso do cliente gasto. A cópia local do
  contrato é atualizada a cada consulta (o 14277 estava `bloqueado` aqui e ativo no IXC).
- Regra: contrato não bloqueado não recebe desbloqueio ("a internet já está liberada").
- **Defeito antigo corrigido:** o índice `trust_releases_uma_ativa` só olha `revoked_at`, e
  nada preenchia o campo no vencimento — depois da primeira liberação, nenhuma outra
  passava. Vencidas agora saem do índice com `reason='venceu'` e continuam contando no ano.
- Saldo ganhou `bloqueado` e `simulado`; o app mostra "Contrato bloqueado"/"Internet
  liberada", o botão só com bloqueio, DEMO só quando simulado, e o texto deixou as "48 h".

Servidor com `IXC_LIBERACAO_MODE=real` (via `empacotar.sh`); o `.env` do PC fica em mock.
API 155 testes (+8), app 63 (+2). **Pendente:** anular a liberação simulada de 14:42 no
banco do servidor (comando com o usuário) e desfazer o desbloqueio do 14277 no IXC.

## Entrada: faturas, 2ª via do boleto e PIX no app (23/09/2026)

Tela nova **"Faturas e pagamento"** (atalho na home e no "Resolver sozinho"): faturas em
aberto primeiro (vencida em vermelho), depois as 6 pagas mais recentes. Em aberto:
**Pagar com PIX** (QR desenhado no aparelho + copia e cola), **Ver boleto** (PDF) e
**Copiar código** (linha digitável, só dígitos). Paga não oferece nada para pagar.

**IXC, conferido no título 516361 do contrato 14277:**
- lista: `fn_areceber` por `id_contrato`, sem canceladas (`grid_param` status != C);
- PDF: `get_boleto {"boletos":id,"atualiza_boleto":"N","tipo_boleto":"arquivo","base64":"S"}`
  → base64 de `%PDF-1.7` (42 KB, 0,2 s). `atualiza_boleto=N`: não recalcula nem registra;
- PIX: `get_pix {"id_areceber":id}` → `pix.qrCode.qrcode` (BR Code `000201…`, 192 car.).
  Pode registrar a cobrança PIX no banco se o título ainda não tiver — é o que o cliente pediu.
  Em `ixc.cobranca.ts`, fora do `IxcHttp` (que só lista).

**Segurança.**
- **Dono da fatura conferido** antes de gerar boleto ou PIX (`fn_areceber.id_contrato` tem
  de ser o do contrato do cliente; paga e cancelada recusadas; id não numérico nem chega
  ao IXC). Sem isso, trocar o número baixaria o boleto de outro cliente. Recusa **fora**
  do disjuntor — dentro, cinco números errados abririam o circuito para todos.
- PDF por **link curto**: `GET .../boleto-link` grava um código aleatório no Redis (5 min) e
  devolve `https://api.updown.com.br/boletos/<código>`; rota pública, o navegador do
  sistema abre. Sem plugin de arquivo, sem PDF guardado no app, sem dado pessoal na URL.
- **`trust proxy` = loopback** no `main.ts`. Sem ele, atrás do Caddy todo pedido chegava
  como 127.0.0.1: o limite por IP era um balde só para todos os clientes (6 trocas de
  Wi-Fi por hora na cidade inteira) e a auditoria gravava o IP do proxy. Valia para
  todas as rotas desde o deploy.

Mock com 3 faturas DEMO, PDF "NÃO PAGUE" e PIX que banco nenhum aceita. API 160 testes
(+5), app 66 (+3). Conferido no servidor com o IXC real: lista, PDF, PIX e recusa da
fatura de outro contrato.

## Entrada: Downdetector e teste de velocidade na home (23–24/09/2026)

Pedido do negócio: a home mostra, nesta ordem, **Downdetector, teste de velocidade,
resolver sozinho, faturas e o sorteio em vigência**. Os canais de atendimento descem
para depois deles, e continuam a três toques.

**Downdetector: o site de verdade, aberto no navegador.** O cartão "Caiu para todo
mundo?" abre o `downdetector.com.br` e traz atalhos para as páginas de WhatsApp,
Instagram, YouTube, Netflix, Google, TikTok, Pix e Free Fire (`/fora-do-ar/<serviço>/`,
caminhos conferidos na página inicial do site em 24/09/2026). É o que o cliente mais
confunde com "a internet caiu".
- **O app não mostra dado do Downdetector, e isso é limite externo.** Não há API
  gratuita. O site bloqueia leitura automática (verificação anti-robô), e contornar
  isso fere os termos de uso. Dado dentro do app só com o **Downdetector Explorer**,
  serviço pago da Ookla, que depende de contrato.
- **A UpDown não tem página no Downdetector** (resposta do negócio em 24/09).
- Os links ficam no app e **não vêm da API**: o cartão precisa funcionar justamente
  quando alguma coisa está fora do ar. Abrem no navegador do sistema
  (`LaunchMode.externalApplication`), nunca em WebView (§11). Há teste que intercepta
  o canal do plugin e confere o endereço e `useWebView: false`.
- Em 23/09 existiu uma versão com status próprio, feita dos relatos dos assinantes
  (tabela `outage_reports`, migration 017). O negócio preferiu o Downdetector: a 017
  foi **desfeita no banco local e apagada** antes de chegar ao servidor. Não há
  migration pendente.

**Teste de velocidade.** `GET /velocidade/ping`, `GET /velocidade/download?bytes=`
(até 25 MB, bloco aleatório e respeitando o `drain`) e `POST /velocidade/upload`
(`application/octet-stream`, conta e descarta; acima de 25 MB responde 413 antes de
ler o corpo). Todas **exigem login**: rota pública de 25 MB é amplificador de banda.
O app usa 4 pedidos paralelos no download e 3 no upload, descarta o 1º segundo
(partida lenta do TCP) e ajusta o tamanho do pedido para ~0,5 s. O resultado aparece
**ao lado do contratado** (lido de `GET /contracts`) e, abaixo de 80%, explica o Wi-Fi
e oferece reiniciar. O último resultado fica **só no aparelho** (`SharedPreferences`),
que é onde a home o mostra. Mede até `api.updown.com.br`, dentro da rede do provedor.

**Sobre o upload no navegador:** no painel de navegador desta máquina, até o `fetch`
puro do próprio navegador ficou em ~80 Mbps de upload, enquanto o servidor aguentou
**3,3 Gbps** (Node, 3 em paralelo). O limite é do navegador embutido, e não do app nem
da API. O APK usa `dart:io`, que não passa por isso.

Verificado no navegador, em tela de celular, com a API em `IXC_MODE=mock`: home na
ordem pedida, teste de velocidade completo, último resultado voltando depois de
recarregar a página e o cartão do Downdetector. App **76** testes (10 neste arquivo:
`downdetector_e_velocidade_test.dart`), `flutter analyze` limpo. `pnpm check` verde.
Para chegar ao celular basta o deploy normal da API (rotas de velocidade) e um APK novo.

## Entrada: painel do administrador do app em app.updown.com.br (24/09/2026)

Pedido: um painel onde o administrador **sobe os vídeos e controla indicações,
sorteios, descontos e o clube de benefícios**. Decisões do negócio: domínio
`app.updown.com.br`, **MP4 direto** (sem HLS) e **login só por senha**.

É o mesmo console Next.js (`apps/admin`), com abas novas filtradas pela permissão do
papel. Rotas em `/staff/admin/*` (`apps/api/src/administracao/`), cada área com a sua:
`content.write`, `club.write`, `referral.write`, `raffle.write`. O administrador tem
todas (`*`).

- **Vídeos.** Cadastrar, subir o MP4 e a capa, publicar e despublicar. O arquivo vai do
  navegador **direto para o MinIO** por URL assinada (PUT, 1 h, até 2 GB), sem passar
  pela API. A duração é lida do próprio MP4 no navegador. O vídeo nasce com 1 s
  provisório, porque o banco exige duração > 0. **Não publica sem o arquivo.** O app
  recebe uma URL assinada e individual do MP4 e toca com o player nativo
  (`tela_video.dart`, `video_player`), com marca d'água da instalação que muda de canto
  a cada 12 s. A coluna `hls_key` guarda o caminho do MP4: o nome ficou da época do HLS.
- **Clube e descontos.** Parceiros (CNPJ cifrado + HMAC, mostrado mascarado), usuários do
  painel do parceiro (Argon2id), ofertas % / R$ / brinde com limite e validade.
  Suspender o parceiro **pausa as ofertas publicadas dele**. Só publica oferta de
  parceiro ativo.
- **Indicações.** Lista com filtro, recusar com motivo, marcar a recompensa como
  creditada com o nº do lançamento no IXC (só quando está `aprovado`). O crédito em si
  continua manual no IXC.
- **Sorteios.** "Novo sorteio" (título, prêmio, regras, datas, nº de autorização, valendo
  ou demonstração). Edição **só em rascunho**: depois do commit, o sorteio é verificável
  e não muda.
- **Nada é apagado.** O papel `updown_app` não tem DELETE nessas tabelas, de propósito.
  Tirar do app é despublicar, pausar ou encerrar. Tudo grava no `audit_log`.

**Deploy (`deploy/servidor/`).** O instalador faz o build do painel com
`NEXT_PUBLIC_API_URL=https://api.updown.com.br`, sobe `updown-admin` em 127.0.0.1:3002 e
adiciona `app.updown.com.br` ao Caddy. Também sobe o `max_size` de `midia.updown.com.br`
de 110 MB para 2100 MB e põe a origem do painel no `CORS_ORIGENS`. `STAFF_MFA=false` em
produção, por decisão do negócio. **Por isso a senha da conta `admin` (da demonstração)
tem de ser trocada antes do primeiro acesso**, com `senha-do-painel.sh admin` no servidor:
senha sem eco, mínimo 12 caracteres, mesmo Argon2id da API, corta as sessões abertas.
Essa troca vai direto no banco, **fora da cadeia do `audit_log`**. As seguintes passam
pela tela "Usuários".

API 166 testes (+6 de regra do painel, depois de a entrada acima tirar os do status próprio), app 76, `next build` do painel ok. Conferido
ponta a ponta na API local: cadastrar, recusa sem arquivo, envio assinado, publicar,
parceiro, oferta e sorteio. **As telas do painel não foram vistas no navegador**: entrar
exigiria digitar senha.

## Entrada: dados de demonstração apagados da produção (28/09/2026)

Pedido do negócio: a fila de `app.updown.com.br` mostrava os chamados do seed. O banco
do servidor `.14` foi limpo de **tudo o que o seed criou em 21/09 às 14:11**: os 300
clientes sintéticos (`ixc_id` 100000–100299) com contratos, chamados (91), mensagens,
mídia, cupons, bilhetes e sessões; os 8 parceiros com ofertas e usuários; os 3 sorteios;
os 3 vídeos de exemplo; os 3 planos fictícios; e as 5 contas `@updown.net.br`.

Ficou: 8.395 clientes do IXC, contas `admin` e `@updown.com.br`, papéis, os 6 artigos do
manual e o `audit_log` inteiro (append-only; eventos antigos citam ids que não existem
mais, e isso é esperado). Backup de antes: `/root/backups/updown-antes-limpeza-demo-20260928.dump`.

**Consequência:** o roteiro de demonstração não roda mais no servidor. Ele depende do
seed, e o seed se recusa a rodar com `NODE_ENV=production`. Demonstração, só no banco do PC.
Os arquivos de mídia dos chamados demo (21) continuam no MinIO, órfãos.

## Como rodar o que existe hoje

```bash
docker compose up -d
pnpm install && pnpm db:migrate && pnpm db:seed
bash scripts/api-dev.sh && bash scripts/ws-dev.sh          # api:3000, ws:3001
pnpm --filter @updown/admin run build && pnpm --filter @updown/admin exec next start --port 3002
cd apps/mobile && flutter run -d chrome                    # app do assinante

pnpm tsx scripts/documentos-de-demo.ts                     # documentos (senha da central: central123)
pnpm ixc:explorar                                          # que campos o IXC devolve (so leitura)
pnpm ixc:sincronizar                                       # espelha o IXC; --aplicar grava
pnpm tsx scripts/responder-como-atendente.ts <protocolo> "<texto>"
pnpm tsx scripts/verificar-engajamento.ts                  # roteiro da sessão 5, executável
pnpm totp supervisor@updown.net.br                         # código do 2º fator, sem autenticador
pnpm tsx scripts/verificar-auditoria.ts                    # cadeia do audit_log
pnpm gerar:modelos                                         # classes Dart a partir dos contratos
pnpm check                                                 # lint + tipos + testes (nao cobre Flutter)
cd apps/mobile && flutter analyze && flutter test           # app do assinante
pnpm test:e2e                                              # e2e do atendimento (exige o ws no ar)
```

**Console do atendente:** http://localhost:3002 · usuário **`admin`**, senha
**`admin`**. Com `STAFF_MFA=false` (o padrão desta versão) a senha basta e não há
segunda etapa. As contas por papel continuam existindo — `supervisor@`, `suporte@`,
`financeiro@`, `vendas@`, `admin@updown.net.br`, todas com `demo1234`.
O sorteio fica em **/sorteios** (permissão `raffle.*`, que o admin e o supervisor têm).
As contas do console ficam em **/usuarios**: o supervisor vê a lista (`staff.read`),
só o administrador altera (`staff.write`). Trocar papel ou suspender **desconecta a
pessoa na hora**, mesmo com a aba dela aberta.

**A fila é do departamento do papel** (migration 016): `admin` e `supervisor` veem
todos os canais; `suporte@` vê só suporte; `financeiro@`, só financeiro; `vendas@`,
vendas e indicações. Para demonstrar o recorte, entre com `admin` e com `suporte@`
lado a lado — a mesma fila, dois tamanhos. Quem já estava logado precisa **entrar de
novo**: o token antigo não carrega departamento e, por isso, não abre fila nenhuma.

Com `STAFF_MFA=true` o segundo fator volta inteiro: a primeira etapa mostra o segredo
do TOTP para cadastrar no autenticador, e `pnpm totp <e-mail>` imprime o código de
30 s para quem não quer cadastrar segredo de demonstração no próprio celular.

**App do assinante:** login = CPF/CNPJ e senha da Central do Assinante, conferidos
sempre no IXC (o `central123` do seed deixou de valer em 24/09/2026). `pnpm tsx scripts/documentos-de-demo.ts` lista os documentos.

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
  --dart-define=API_URL=https://api.updown.com.br \
  --dart-define=WS_URL=wss://api.updown.com.br/ws
```

Troque `192.168.1.80` pelo IP da máquina que sobe a API na rede local (`ipconfig`).
O `.apk` sai em `apps/mobile/build/app/outputs/flutter-apk/app-release.apk` (57 MB),
assinado com a chave de depuração — serve para instalar à mão, não para a loja. O
celular precisa alcançar a máquina: mesma rede e as portas 3000, 3001 e 9000 (mídia)
liberadas no firewall do Windows. Numa PowerShell **como administrador**:

```powershell
New-NetFirewallRule -DisplayName "UpDown demo" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3000,3001,9000 -RemoteAddress LocalSubnet -Profile Any
```

`-RemoteAddress LocalSubnet` mantém a exposição dentro da rede local. Para desfazer:
`Remove-NetFirewallRule -DisplayName "UpDown demo"`.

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
- **`CORS_ORIGENS` é lista explícita, agora no `.env` e no `.env.example`.** Inclui
  `localhost:5000`, `127.0.0.1:5000`, `localhost:3002` e os mesmos em `192.168.1.80`.
  O app servido em qualquer outra origem recebe "Você está sem conexão" — o navegador
  barra antes de sair, então nem aparece log na API.
- **O build web não funciona servido por IP em `http` puro.** `http://192.168.1.80:5000`
  não é contexto seguro, então `crypto.subtle` é `undefined` e o `flutter_secure_storage_web`
  estoura antes de sair qualquer requisição — a tela fica girando e nada chega na API.
  `localhost` é contexto seguro por definição e por isso engana: o mesmo build passa no PC
  e trava no celular. Para aparelho, use o APK; para navegador remoto, precisa de `https`.
- **`S3_ENDPOINT` decide o host das URLs pré-assinadas de mídia.** Com `localhost:9000` o
  celular tenta buscar a foto nele mesmo e a mídia do chat falha, mesmo com a API certa.
  Aponte para o IP da rede (`http://192.168.1.80:9000`) — a API alcança do mesmo jeito.
- **A placa de rede vem classificada como "Pública" no Windows.** O firewall bloqueia
  entrada por padrão e nenhuma regra libera 3000/3001/9000, então o celular não alcança a
  máquina nem com tudo certo do lado do app. Precisa de regra explícita, com administrador.
- **`flutter run -d web-server` não desenha nada** enquanto o serviço de depuração não
  conecta. Para verificar no navegador sem IDE, use `flutter build web --release` e
  sirva `build/web` numa porta liberada no CORS.

## Entrada: fim dos adaptadores falsos (24/09/2026)

Pedido do negócio: remover todos os mocks. Como os três adaptadores reais já existiam e
estavam no ar no servidor, o trabalho foi apagar o caminho falso e as chaves que o escolhiam.

- **Apagados** `central.mock.ts`, `ixc.mock.ts` e `genieacs.mock.ts`. `IntegracoesModule`
  liga cada porta ao real com `useExisting`; não há mais fábrica por modo.
- **Saíram do `config`**: `IXC_MODE`, `IXC_LIBERACAO_MODE`, `GENIEACS_MODE` e os três
  `MOCK_*`. A partida agora **recusa subir** sem `IXC_BASE_URL`, `IXC_TOKEN` e
  `GENIEACS_BASE_URL` (teste em `config.test.ts`).
- **`simulado` responde sempre `false`.** O campo fica nos contratos porque o APK instalado
  exige a chave; o selo DEMO dessas telas simplesmente não aparece mais. O selo fixo do
  cartão do contrato na home (que dizia que o IXC era falso) foi removido.
- **Atenção — o PC agora escreve no IXC de produção.** Antes, o `.env` local deixava o
  desbloqueio de confiança no mock. Sem mock, um desbloqueio pedido pelo app rodando
  contra a API local desbloqueia o contrato de verdade.
- **A base sintética do seed não entra mais pelo app** (`central123` era do `CentralMock`).
  Os 300 clientes do seed continuam existindo para chamados, clube e sorteio, mas o login
  é sempre conferido no IXC. O e2e da Central saiu: ele conferia senha contra o seed, e
  teste automático não pode consultar cadastro real. O do console continua.
- **Não mexido, de propósito:** a varredura de mídia (`varredura.service.ts`) não é
  adaptador falso — recusa EICAR e executável de verdade —, mas também não é antivírus;
  ClamAV continua não provisionado. O sorteio `simulado` é trava legal (§9.3), não mock.

API: 169 testes (+3), `tsc` e `eslint` limpos, sobe localmente com `/health` 200.
App: `flutter analyze` limpo, 75 testes.

## Entrada: o administrador inclui, edita e exclui tudo, papéis inclusive (24/09/2026)

Pedido do negócio. Decisões tomadas com o usuário: **excluir tira da tela e do app, a
linha fica no banco**; e **papel com conta não se exclui** — a tela pede para mover as
pessoas antes.

**Papéis de acesso** (`/usuarios`, seção "Papéis de acesso"): novo, editar (nome,
permissões, departamentos) e excluir. Rotas `POST/PATCH/DELETE /staff/roles[/:chave]`,
com `staff.write`. `PapeisService`:
- permissões **só do `CATALOGO_DE_PERMISSOES`** (`@updown/contracts`), em caixas de
  marcar; `*` e `<prefixo>.*` de prefixo existente continuam aceitos. Coringa de área
  aparece como a área toda marcada e é salvo por extenso;
- editar grava `staff.role_updated` (antes e depois) e **corta a sessão de todas as
  contas do papel**;
- não deixa o console sem administrador: tirar `staff.write` só passa com alguém ativo,
  em outro papel, que administre; e ninguém tira isso do próprio papel (403);
- excluir: 409 dizendo quantas contas ainda usam o papel (ativas e suspensas). A chave
  fica reservada — o `audit_log` cita o papel por ela.

**Exclusão no painel**, sempre lógica e com elo na auditoria:
| O quê | Rota | Efeito |
|---|---|---|
| Vídeo | `DELETE /staff/admin/videos/:id` | sai do painel e do app (despublica) |
| Parceiro | `DELETE /staff/admin/partners/:id` | leva junto ofertas e acessos ao painel dele; sessões do parceiro cortadas |
| Acesso do parceiro | `DELETE /staff/admin/partner-users/:id` | não entra mais; sessão cortada |
| Oferta | `DELETE /staff/admin/offers/:id` | sai do app e do painel; **cupom já emitido continua valendo** |
| Indicação | `DELETE /staff/admin/referrals/:id` | sai do painel e do app de quem indicou; não converte mais; a antifraude continua contando com ela |
| Sorteio | `DELETE /staff/admin/raffles/:id` | sai do app e do console; **a página pública de verificação continua no ar** |

Migration **017** (`deleted_at` em roles, videos, offers, partner_users, raffles e
referrals), reversível. Aplicada no banco local; **falta no servidor** (próximo deploy).

**Defeito fechado de carona:** o token do painel do parceiro não tinha corte de sessão —
bloquear o acesso deixava a pessoa dando baixa em cupom por até 8 h. O `JwtAuthGuard`
agora confere o mesmo carimbo de revogação do atendente para o parceiro, e bloquear,
excluir acesso ou excluir parceiro corta na hora.

API: 178 testes (+9, incluindo `papeis.service.test.ts`), contracts 14 (+2). E2e novo
`papeis-e-exclusao.e2e-spec.ts`: **7 de 7** contra o Postgres local. `pnpm check` verde.

**Os e2e antigos do console não rodam neste banco local** (`contas-do-console`,
`departamento-do-atendente`, `central-e-console`): eles entram com `admin`/`admin`, e a
senha da conta `admin` local foi trocada (último `staff.login_failed`: motivo `senha`).
O e2e novo cria o próprio administrador e não depende disso. Os antigos voltam com
`pnpm db:seed` ou adotando o mesmo padrão.

`schema.prisma` passou pelo `prisma format` — a diferença inclui realinhamento de colunas.

## Entrada: "Meu Wi-Fi" — o cliente está no Wi-Fi ou no 4G? (25/09/2026)

Pedido do documento do negócio (Ferramentas: "meu WiFi, pra identificar se o cliente
está no 4G"). Cartão novo **no topo da home**, acima do Downdetector: é a pergunta que
vem antes das outras — teste de velocidade no 4G mede o pacote de dados, e reiniciar o
aparelho não adianta para quem nem está no Wi-Fi.

**Duas fontes, porque cada uma sabe metade.**

- **O sistema** diz Wi-Fi, cabo, dados móveis ou nada (`connectivity_plus`, que já
  estava no `pubspec` e não era usado). Sem permissão de localização: o nome da rede
  (SSID) exigiria, e o nome não prova nada — o cliente troca.
- **A API** diz se o pedido saiu da rede da UpDown: `GET /velocidade/origem` confere
  `req.ip` (já resolvido pelo `trust proxy` do Caddy) contra `REDE_UPDOWN_CIDRS`.
  Responde só `naRedeDaUpdown` — **não devolve o IP**. Faixa digitada errada impede a
  API de subir.

**Decisões:** Wi-Fi ganha de dados móveis quando o Android relata os dois (troca em
curso); **no navegador o tipo não é confiável** e o cartão diz "não deu para saber" em
vez de afirmar Wi-Fi; falha da API ou faixas vazias viram "não sei", **nunca** "outra
rede" (mandaria o cliente em casa procurar defeito que não existe); resposta atrasada
de uma rede antiga é descartada (contador de rodada). No 4G o cartão oferece "Ver meu
aparelho da UpDown", e a tela do teste de velocidade avisa que está medindo o pacote
de dados.

`TODO(negócio)`: a Operação precisa entregar os blocos públicos **e os pools de CGNAT
e redes internas** — quem está dentro da rede pode chegar em `api.updown.com.br` (no
`.14`, também dentro) com endereço interno, sem NAT.

`pnpm check`: 17 tarefas verdes, 188 testes na API (10 novos: `rede-da-updown.test.ts`
e config). App: `flutter analyze` limpo, **84** testes (11 novos em
`meu_wifi_test.dart`). **Não verificado em aparelho** (sem Android aqui) nem com a API
no ar — a rota não foi chamada de verdade ainda.

## Entrada: troca da senha de acesso pelo app (25/09/2026)

Pedido: o assinante trocar a senha de entrada no app. **A senha do app é a da Central
do Assinante no IXC**, então trocar é **gravar no cadastro do cliente no ERP** —
decisão tomada por escrito com o responsável em 25/09/2026: uma senha só para app e
Central, gravada no IXC (a alternativa, senha própria do app no Postgres, foi
descartada por criar a segunda base de senhas que a entrada de 21/09 evitou).

**Rota `POST /auth/password`** (assinante logado; `senhaAtual`, `senhaNova`;
`Idempotency-Key` obrigatória; 5 por hora). Tela nova em Perfil → "Trocar senha".

- **A senha atual é exigida mesmo com sessão aberta**: aparelho desbloqueado na mão
  de outro não troca a senha do dono. Errada vira **403**, não 401 — o app trata 401
  como sessão vencida, renovaria e repetiria a conferência no IXC.
- **O PUT do IXC substitui o registro inteiro.** O adaptador (`central.real.ts`)
  lê o cadastro, manda **todos** os campos de volta com só a `senha` trocada — no
  mesmo formato da guardada (texto, md5 ou sha1) — e **relê para confirmar**: o que
  prova a troca é a senha nova conferir, não o IXC dizer "sucesso".
- Tempo esgotado no PUT não diz se gravou; a releitura decide. Se a releitura
  mostrar uma senha que não é nem a nova nem a antiga, **a antiga é regravada**. Sem
  releitura possível, o cliente ouve "não conseguimos confirmar", nunca "deu certo".
- Trava por cliente no Redis: dois aparelhos trocando juntos não viram dois PUTs.
- Depois da troca, **as sessões dos outros aparelhos caem**; a deste continua. O
  access token de 15 min dos outros ainda vale até vencer (o guard do assinante não
  consulta revogação) — o refresh já não renova.
- `audit_log`: `auth.password_changed` (sessões encerradas) e
  `auth.password_change_failed` (`senha_atual`, `incerta` ou o tipo da falha do IXC).
  Nenhuma das senhas, nem em hash. `senhaAtual`/`senhaNova` entraram na redação de log.
- Chamada externa dentro do request: exceção consciente à invariante 4, como o
  login e a liberação de 48 h — o cliente precisa saber na hora se a senha nova vale.

`TODO(negócio)`: política de senha. Aplicada a sugestão: 8 a 32 caracteres, sem
espaço, com letra e número, fora de uma lista de óbvias.

Testes: 10 unitários do adaptador (`central.troca-de-senha.test.ts`, IXC falso que
substitui o registro no PUT como o real), e2e novo `troca-de-senha.e2e-spec.ts`
**7 de 7** contra o Postgres/Redis locais (só a porta da Central trocada), 5 de
widget no app. `pnpm check` verde (205 testes na API); `flutter analyze` limpo, 92
testes no app.

**Não verificado contra o IXC de verdade.** Falta rodar uma troca num cliente de
teste do IXC — é o que confirma que o token tem permissão de `PUT cliente` e que o
IXC aceita o registro devolvido como veio da listagem.

## Entrada: chat no app ligado à fila do console (28/09/2026)

Pedido: "faça a parte do chat no aplicativo e conecte esse chat com a fila de
atendimento". A tela de conversa existia desde a sessão 3, mas desde 25/09 o app não
tinha por onde **começar** uma conversa, e o console só enxergava chamado novo na
consulta seguinte (10 s na fila, 5 s na conversa).

**App — aba nova "Atendimento"** (segunda da barra: Início · Atendimento · Clube ·
Vídeos · Perfil). Conversas em andamento e encerradas (90 dias), com situação ("Na
fila", "Em atendimento", "Esperando você", "Encerrada"), última mensagem e não lidas.
O selo de não lidas saiu do Início e foi para esta aba. **Nova conversa** em dois
passos na mesma tela: o assunto — que é o departamento, e portanto a fila do console
onde a conversa cai — e a primeira mensagem, que vai junto com a abertura.

- Assuntos: Minha internet (suporte, com atalho para reiniciar o aparelho antes),
  Financeiro, Mudar de plano (vendas), Elogio/sugestão/reclamação (SAC, exige o tipo)
  e **Cancelar o serviço** (exige o motivo, e diz na tela que nada é cancelado sem
  confirmação). Com isso **Cancelar volta a ter caminho no app** — ele tinha ficado sem
  nenhum em 25/09. Indique e ganhe fica no Perfil.
- `Idempotency-Key` nasce com a tela, não com o toque: "tentar de novo" depois de rede
  caída repete a mesma chave e não abre dois chamados. Antes, `ChamadosEstado.abrir`
  gerava uma chave por chamada.
- Conversa encerrada pelo atendente troca o compositor pelo aviso **na hora** (a tela
  lê o estado da lista, não o que abriu a tela) e oferece "Começar outra conversa".

**Gateway (`apps/ws`) aceita o console.** Token de atendente (`stf`) entra pelo mesmo
subprotocolo `bearer, <jwt>`; o do parceiro (`ptn`) é recusado. O atendente **não
assina sala**: recebe todo evento dos departamentos do papel (`can` do token), porque a
fila precisa do chamado novo antes de alguém abri-lo. Para isso o envelope do Redis
ganhou `para.canal`, preenchido pela API (`EventosService`; quem não tem o canal na
mão — worker do aparelho, liberação — paga uma leitura por chave primária). Evento sem
canal (digitando e presença, que nascem no socket do cliente) vai só ao atendente que
está com aquela conversa aberta. O corte de sessão da API vale aqui também: conta
revogada recebe 401 no handshake, e o socket aberto cai (código 4401) na volta
seguinte do vigia (30 s) ou quando o token vence.

**Console.** Fila e conversa assinam o socket e mostram "Ao vivo" / "Sem tempo real".
A consulta periódica virou rede de segurança (60 s com o socket no ar, 10 s/5 s sem).
Chamado novo toca um bipe curto e põe `(n)` no título da aba quando ela está em
segundo plano. A conversa ganhou cabeçalho (protocolo, departamento, situação),
"cliente digitando", confirmação de leitura ("enviada"/"lida"), marca como lidas as
mensagens do cliente ao abrir (é o que acende o "lida" no app e zera o contador da
fila) e o botão **Encerrar atendimento**, com nota opcional ao cliente.

**Defeitos fechados de carona:**

1. **A publicação do chamado aberto/fechado saía de dentro da transação.** O próprio
   serviço de mensagens já dizia por quê não pode; com o console ao vivo virou
   defeito visível — o evento chegava e a leitura da fila ainda não via o chamado.
   Agora sai depois do commit (há e2e que lê o chamado logo após o evento).
2. **Sair de uma conversa no app fazia `desassinar`** da sala que a home assina para o
   contador: a resposta seguinte do atendente não chegava a lugar nenhum até recarregar
   a lista. A sala agora é do app; conversa encerrada é que sai da sala.
3. **Mensagem chegando na conversa aberta contava como não lida** e acendia o selo com
   o cliente olhando a resposta.
4. **Erro de hidratação na `/fila`** (desde 22/09): o selo de departamento lia o
   `sessionStorage` durante o render.

Verificado: `pnpm check` 17/17 (API 205, gateway **14** — 7 novos de roteamento por
departamento, contracts 14). E2e novo `fila-ao-vivo.e2e-spec.ts` **3 de 3** contra
Postgres/Redis e o ws-gw no ar, junto com os **25** de `atendimento.e2e-spec.ts`
(verdes). App: `flutter analyze` limpo, **99** testes (7 novos em
`atendimento_test.dart`). No navegador, com a API e o ws-gw locais: fila filtrada em
Vendas vazia e "Ao vivo"; um cliente do seed abriu conversa pelo `POST /tickets` e ela
entrou na fila sem recarregar; resposta pelo console mudou a situação para "Em
atendimento". A conta de atendente usada na verificação foi desativada e revogada.

**Não verificado:** o app Flutter desenhando a aba nova em aparelho ou navegador (o
login do app exige senha real do IXC). A aba e a tela nova estão cobertas pelos testes
de widget. **Deploy:** exige API, ws-gw e painel novos juntos e um APK novo — o
`NEXT_PUBLIC_API_URL` do build do painel já dá o endereço do socket
(`wss://api.updown.com.br/ws`, que o Caddy já encaminha). `NEXT_PUBLIC_WS_URL` existe
para sobrepor, se um dia morarem em hosts diferentes.

## Entrada: mídia no chat — console vê e envia, e o áudio do app não fecha mais (28/09/2026)

Relato do teste com o APK 0.3.4: "o chat no console não carrega os anexos enviados
pelo app; gravar áudio fecha o app; o console tem que ter as mesmas opções de mídia".

**Por que o console não mostrava anexo — duas causas.** (1) A bolha só escrevia
"N anexo(s)": nunca desenhou foto, áudio nem PDF. (2) O anexo nasce `pending` e só ganha
URL depois da varredura no worker, mas **ninguém avisava** quando isso acontecia: a
mensagem chegava com "preparando" e ficava assim até recarregar. Agora o worker de mídia,
ao liberar, **republica a mesma mensagem** pelo socket (`MensagensService.republicar`,
depois do commit). App e console juntam por `id`, então ela atualiza em vez de duplicar —
e o contador de não lidas do app ignora mensagem já contada.

**Por que o áudio fechava o app.** O compositor gravava Opus com `path: ''`. No navegador
o caminho é ignorado; no Android o gravador abria um arquivo sem nome e o app caía. Faltava
também `RECORD_AUDIO` no manifesto. Agora: AAC num `.m4a` da pasta temporária (nome fixo —
a gravação seguinte sobrescreve, a pasta não acumula voz do cliente), falha de microfone
vira aviso em vez de queda, e soltar o botão durante o pedido de permissão descarta a
gravação. **Defeito irmão, no navegador:** o app declarava `audio/ogg` para tudo, o Chrome
grava WebM e o servidor recusava por tipo divergente. O tipo agora sai dos primeiros bytes
da gravação (`mimeDoAudio`).

**E a bolha de áudio do app não tocava** — era só o desenho do botão. Agora toca
(`just_audio`, que já estava no projeto), com progresso e pausa. PDF e vídeo abrem no app
do sistema (nunca WebView, §11). URL assinada vencida (60 s) recarrega a conversa.

**Servidor.**
- AAC do Android chega num MP4 (`ftypmp42`) que pela assinatura é "vídeo". `mimeFinal`
  mantém o `audio/` declarado quando a família do contêiner confere — antes, a voz ficaria
  gravada como `video/mp4`. Reconhece também `iso5`/`iso6` (Safari) e `dash`.
- **Anexo do atendente.** O upload usava o `customerId` do token, que o atendente não tem:
  o arquivo nasceria "de ninguém" (`clientes/null/…`). Agora o presign do atendente exige
  `chamadoId`, confere o chamado **pelo departamento do papel** (404 fora dele, 400 se
  encerrado) e o arquivo nasce do cliente da conversa — mesma retenção, mesmo prefixo.
  `reservarParaMensagem` compara com o dono do chamado, não com o ator.

**Console.** A conversa mostra foto (abre em tamanho real), áudio e vídeo com player e PDF
como link. Compositor com **clipe** (foto JPG/PNG/WebP, vídeo MP4, PDF, áudio — mesmos
limites da API, conferidos antes de subir) e **microfone** (clique para gravar, "Enviar
áudio"/"Cancelar"; WebM, Ogg ou MP4 conforme o navegador). O texto digitado vai como
legenda do anexo.

Verificado: `pnpm check` 17/17 (API **210**, +5 de áudio em `magic-bytes.test.ts`). E2e
`fila-ao-vivo` **5 de 5** (+2: PDF do atendente com a URL chegando ao app depois do worker,
áudio AAC gravado como `audio/mp4`, recusa de outro departamento) junto com os 25 do
atendimento. App: `flutter analyze` limpo, **103** testes (+4 em `audio_test.dart`). No
navegador: foto enviada por um cliente do seed carregou do MinIO na conversa do console, e
o compositor mostra clipe e microfone. **Não verificado:** gravação real no aparelho
Android (sem aparelho aqui) e o microfone do console (a automação não concede microfone).

**Nota:** foto corrompida faz o `sharp` falhar no worker e o anexo fica "preparando" para
sempre — comportamento anterior a esta entrada, visto durante a verificação.

## Entrada: planos iguais ao site e editáveis pelo console (28/09/2026)

**Pedido.** O app tem de apontar para o site certo (`https://www.updowntelecom.com.br`)
e a vitrine tem de ter os planos de lá; o Comercial atualiza pelo console.

- **Link.** `URL_SITE` passa a ser `https://www.updowntelecom.com.br` (padrão e
  `.env.example`). A vitrine devolve `urlDoSite` (`…/planos`) e a tela "Planos e
  serviços" ganhou "Ver os planos no site da UpDown", no navegador do sistema.
  **No servidor, conferir se o `.env` tem `URL_SITE` antigo** — ele vence o padrão.
- **Planos do site:** Plus 600 Mega R$ 99,90 · Prime 850 Mega R$ 119,90 · Turbo 1 Giga
  R$ 139,90 · Wi-Fi Casa Toda 1 Giga R$ 159,90 ("com 3 roteadores"). No seed e, para
  bancos que já existem, em `scripts/planos-do-site.sql` (renomeia os 3 planos de demo —
  os contratos seguem nas mesmas linhas — e cria o Wi-Fi Casa Toda). Aplicado no banco
  local. `TODO(negócio)`: subida = metade da descida.
- **Migration 019:** `plans.subtitle`, `plans.highlights text[]` e `plans.ordem`. As
  frases de venda saíram do código (`destaquesDoPlano`) e vêm do banco.
- **Console → Planos e preços** (`/planos`, permissão nova `plan.write`; o admin tem `*`):
  cadastrar, editar nome/preço/velocidade/subtítulo/benefícios/ordem, tirar da vitrine e
  excluir (lógico). Toda escrita vai ao `audit_log` com o antes e o depois.
- **App:** subtítulo no cartão e velocidade como o site escreve ("1 Giga", não "1000 Mega").

Verificado: tipos de API e console limpos, `flutter analyze` limpo na tela, API **210**
unitários, e2e novo `planos.e2e-spec.ts` **4 de 4** (console → vitrine, preço com antes
e depois no `audit_log`, tirar da vitrine/excluir, 400 e 403). **Não verificado no
navegador:** a senha do admin no banco local não é mais a do seed, e o login não foi
adivinhado.

## Entrada: áudio gravava e não enviava (28/09/2026)

**Causa.** Ao começar a gravar, o compositor trocava a barra inteira pela barra de
gravação, e o botão do microfone saía da árvore no meio do gesto. O `GestureDetector`
era descartado, o `onLongPressEnd` nunca chegava e `_soltar()` não rodava: gravava até
os 10 min e não enviava nada.
**Correção.** O botão do microfone (com chave) fica fixo à direita; só a parte da
esquerda alterna entre campos de texto e barra de gravação. O botão fica vermelho ao
arrastar para cancelar.
Verificado: `flutter analyze` limpo e `audio_test.dart` 4 de 4. **Falta testar no
aparelho** (segurar, soltar, conferir a bolha de voz no console).

## Entrada: cabeçalho da home com a conexão e o plano (28/09/2026)

O documento mascarado saiu do cabeçalho ("Bom dia, Fulano"). No lugar, a situação da
conexão e o plano do contrato:

- **Conexão online** (verde), **Sem sinal na fibra (LOS)** (vermelho), **Aparelho sem
  energia** (âmbar) ou **Aparelho sem conexão** (vermelho, motivo desconhecido).
- **Plano UpDown 300 Mega**, de `GET /contracts`.

`GET /devices/:id/status` ganhou `situacao` (`online | sem_sinal | sem_energia |
offline`). O ACS só sabe "falou comigo há pouco ou não": LOS e falta de energia derrubam
a ONU igual para ele. Quem distingue é a OLT (fase `LOS`/`DyingGasp` na ZTE), e o motivo
é lido do módulo fibra do IXC (`apps/api/src/integracoes/ixc.fibra.ts`), só quando a ONU
está fora do ar, com tempo limite de 4 s e caindo para `offline` em qualquer falha.

`TODO(negócio)`: **desligado até alguém confirmar no IXC** qual campo do cadastro de
fibra traz o status da ONU e com quais valores. Preencher `IXC_FIBRA_CAMPO_STATUS` (e
`IXC_FIBRA_TABELA`, padrão `radpop_radio_cliente_fibra`) no `.env` do servidor. Conferir
com uma ONU tirada da tomada (esperado: sem energia) e outra com a fibra solta (LOS).
Enquanto vazio, a home mostra só online / sem conexão.

**Correção (mesmo dia):** o plano aparecia como "Plano UpDown" porque o `ixc:sincronizar`
nunca preenchia plano no contrato. Migration 020 cria `contracts.ixc_plan_name`, a
sincronização grava `cliente_contrato.contrato` (sem os `*` do fim, como o portal do NOC)
e `GET /contracts` devolve esse nome. **No servidor:** `pnpm db:migrate` e depois
`pnpm ixc:sincronizar --aplicar`. O status travava em "Verificando" quando o app falava
com uma API sem `situacao`: o campo virou opcional (o app cai no `online`) e qualquer
falha de leitura agora vira "Não deu para consultar a conexão agora".

**Deploy (28/09/2026, 15:30):** o pacote das 14:54 saiu com `api.env` vazio (falha no
passo do node do `empacotar.sh`) e o instalador gravou esse vazio em `/etc/updown/api.env`;
os serviços seguiram de pé porque o instalador parou antes de reiniciar. Reposto o
`api.env` do pacote das 13:33, instalador rodado de novo: migration 020 aplicada, `/health`
ok. `ixc:sincronizar --aplicar`: 9.777 de 9.798 contratos com `ixc_plan_name`. Os dois
scripts agora recusam `api.env` sem as chaves obrigatórias.

## Entrada: favicon da marca (28/09/2026)

Favicon novo, redesenhado do símbolo da UpDown (o "u/n" ciano com as quatro setas roxas),
em forma cheia para continuar legível a 16 px. Console: `apps/admin/public/favicon.svg` e
`favicon.ico` no `metadata.icons` (antes, um recorte torto de `marca/updown-symbol.png`).
App web: `web/favicon.png` refeito e `favicon.svg`. Swagger (`/docs`): o mesmo SVG
embutido em `main.ts` como data URI, porque a API não serve estático. O mesmo arquivo foi
aplicado no NOC (Topologia), `chat`, `chatbot`, IANOC e no ACS (GenieACS e noc-portal).

**Deploy (29/09/2026):** só o console. `layout.tsx` e `public/favicon.*` copiados para
`/opt/updown/app/apps/admin`, build do admin (`NEXT_PUBLIC_API_URL=https://api.updown.com.br`)
e `updown-admin` reiniciado; backup em `/opt/updown/admin-backup-202609290808`. O Swagger
com o favicon entra no próximo deploy completo (a API não foi recompilada).

## Entrada: fila do app ligada ao chat do NOC (29/09/2026)

Os chamados do app entram no chat do NOC (`whatsapp.html`, a mesma caixa do WhatsApp e
do Opa!Suite) como o canal **`updown_app`**, com o selo "App UpDown". O atendente pega da
fila do setor, responde e encerra por lá; o cliente vê tudo no app. O console próprio do
app continua funcionando, e o que se escreve nele também vai para o NOC.

- **App → NOC:** abrir chamado, mensagem do cliente, mensagem do console do app, avisos
  de sistema (liberação de sinal, ações no aparelho) e encerramento pelo app. Tudo pelo
  outbox (`noc.espelhar`), numa fila BullMQ própria (`updown-noc`) que só a instância com
  o NOC configurado consome, com 8 tentativas e recuo. Cada envio leva o chamado inteiro
  e o NOC descarta mensagem repetida pelo id. Vai nome, telefone e `ixcId` (o NOC vincula
  ao `cliente_cadastro` por ele); **nunca o documento**.
- **NOC → app:** `POST /integracoes/noc/eventos` — `mensagem.nova` (com o nome do
  atendente, que aparece no app em `remetenteNome`), `conversa.assumida` e
  `conversa.encerrada`. Idempotente pelo id da mensagem do NOC. Grava `message.send`,
  `ticket.assign` e `ticket.close` no `audit_log` com `origem: noc`. O que vem do NOC não
  volta para o NOC.
- **Autenticação:** HMAC-SHA256 do corpo cru com segredo compartilhado e timestamp
  (janela de 5 min), nos dois sentidos. Vetor fixo em `noc/assinatura.test.ts`, repetido no
  comentário do `worker.js` do NOC.
- **Setores** (`noc/espelho.ts`): suporte → HELPDESK (`atendimento`), financeiro →
  financeiro, vendas e indicações → comercial, SAC e cancelamento → SAC.
  `TODO(negócio)`: confirmar para onde vão indicações e cancelamento (retenção).
- **Lado do NOC** (`Topologia-NOC.github.io`, já no commit `2513e0f`): `POST
  /api/updown-app/eventos`, envio do atendente despachado para o app em `omniSendText`,
  aviso ao app ao assumir/atribuir/encerrar, selo na lista e mensagens de erro na tela. As
  rotas do app antigo (`/api/client/*`) não enxergam as conversas `updown_app`.
- **Limitação:** anexos. Do app para o NOC chega só o aviso "📎 anexo — veja no console
  do app"; do NOC para o app, imagem é recusada com mensagem clara
  (`IMAGEM_NAO_CHEGA_AO_APP`). Se o app estiver fora do ar quando o atendente encerra no
  NOC, a conversa fecha lá e o chamado fica aberto aqui (fica no log do NOC).

Verificado: API **225** unitários, e2e novo `chat-do-noc.e2e-spec.ts` **6 de 6** (NOC de
mentira só como servidor HTTP), `atendimento` e `fila-ao-vivo` sem regressão. **Ao vivo,
localmente:** NOC real (banco em arquivo) + instância da API ligada a ele — chamado caiu
na fila do HELPDESK, atendente pegou e respondeu pela tela, o cliente viu com o nome dele,
a resposta do cliente voltou ao NOC e "Encerrar" no NOC fechou o chamado no app.

**Ligado no servidor (29/09/2026, 10:52).** Segredo gerado no servidor e gravado em
`/etc/noc.env` (`UPDOWN_APP_*`) e `/etc/updown/api.env` (`NOC_*`), backups `.bak-202609291048`
ao lado. NOC reiniciado (já estava no commit com a ponte); API instalada do pacote
`/root/updown-deploy-2026-09-29` (commit `fa618d4`). O `instalar.sh` agora herda `NOC_URL`/`NOC_SEGREDO`
do `api.env` do servidor quando o pacote não traz — o segredo não passa pelo PC. Fumaça assinada
nos dois sentidos ok (chamado inexistente → 404, sem assinatura → 403, evento inválido → 400).
**Falta:** um chamado de verdade aberto pelo app e respondido no chat do NOC.

Como foi ligado:
1. Gerar o segredo: `openssl rand -hex 32`.
2. `/etc/noc.env`: `UPDOWN_APP_URL=http://127.0.0.1:3000` e `UPDOWN_APP_SEGREDO=<segredo>`;
   deploy do NOC com o commit `2513e0f` e reiniciar o serviço.
3. `/etc/updown/api.env`: `NOC_URL=http://127.0.0.1:8787` e `NOC_SEGREDO=<o mesmo>`;
   deploy da API e reiniciar `updown-api`. Sem os dois, a API sobe com a ponte desligada;
   com só um, ela recusa subir.

## Entrada: APK 0.3.8 com o nome do atendente (29/09/2026)

A bolha do atendente mostra o nome de quem respondeu (`remetenteNome`, que a API preenche
para respostas vindas do chat do NOC). Versão `0.3.8+11`, build para
`https://api.updown.com.br`: `C:\projetoNOC\updown-assinante-0.3.8.apk` (55,9 MB, chave de
depuração). `flutter analyze` limpo na tela. **Falta testar no aparelho** junto com a ponte.

**APK com o visual novo (29/09/2026):** o `app-release.apk` das 15:59 saiu sem
`--dart-define` e apontava para `http://localhost:3000` — no celular, o login dava "Você
está sem conexão". Refeito com `API_URL=https://api.updown.com.br` e
`WS_URL=wss://api.updown.com.br/ws` (conferido dentro do `libapp.so`):
`C:\projetoNOC\updown-assinante-0.3.8-visual-novo.apk`.

## Entrada: notificação no celular — atendimento e campanhas (30/09/2026)

Pedido: "sempre que eu inserir uma campanha ou receber uma mensagem de atendimento no
aplicativo deve notificar na aba de notificações do celular". É o requisito de MVP do
risco 1 do plano (push via FCM), que até aqui não existia: `app_installs.push_token`
era gravado vazio e nunca lido.

**Quando toca.**
- **Mensagem do atendimento:** resposta do console, resposta e encerramento vindos do
  chat do NOC, e a nota do atendente ao encerrar. O que o próprio cliente escreve não
  toca. Mensagem já lida (conversa aberta na tela) não toca. Uma notificação por
  conversa (`tag`): a segunda resposta substitui a primeira na aba.
- **Campanha:** uma vez, quando entra no ar — na hora de publicar, ou no começo agendado.
  `campaigns.notified_at` (migration **021**) impede o segundo aviso: editar, tirar do
  ar e publicar de novo não toca 8 mil celulares outra vez. O console mostra "Aviso
  enviado aos celulares em …".

**Como.** Invariante 4 inteira: o caso de uso grava no outbox na mesma transação
(`push.mensagem`, `push.campanha`), e o `NotificacoesWorker` fala com o Google. O aviso
agendado usa o próprio `available_at` do outbox — sem cron, sobrevive a reinício.
Campanha vai para o tópico FCM `campanhas` (uma chamada, todos os celulares); mensagem
vai para cada aparelho do cliente **com sessão viva** — quem saiu do app ou teve a sessão
derrubada pela troca de senha não recebe a conversa na tela de bloqueio. Token morto
(`UNREGISTERED`) é apagado. Cliente do FCM próprio (`notificacoes/fcm.ts`, JWT RS256
com `node:crypto`), sem `firebase-admin`.

- `PUT /auth/push` registra o token do aparelho; o mesmo token sai de qualquer outra
  instalação (celular que trocou de assinante não mostra a conversa do anterior).
  O logout apaga o token.
- App: `lib/dados/notificacoes.dart`. Pede a permissão do Android 13+ depois do login,
  assina o tópico, mostra o push com o app aberto (fora da conversa que está na tela) e
  o toque abre a conversa certa — inclusive com o app fechado. **Sem Firebase no APK**,
  a mensagem que chega pelo socket vira notificação local enquanto o app estiver vivo.
- Canais Android: "Atendimento" (alta) e "Campanhas e avisos" (normal; manutenção vai
  com prioridade alta) — o cliente pode silenciar só as campanhas.

**O que falta para ligar (passo do negócio, não de código):**
1. Criar o projeto no console do Firebase e adicionar o app Android
   `br.com.updown.noc_cliente`.
2. Baixar o `google-services.json` para `apps/mobile/android/app/` e gerar o APK. O
   Gradle lê o arquivo (sem o plugin do Google); sem ele o APK compila e fica só com o
   aviso pelo socket. O arquivo está no `.gitignore`.
3. Em Contas de serviço, gerar a chave privada, copiar para o servidor
   (`/etc/updown/firebase-conta-de-servico.json`, dono `root:updown`, 640) e pôr
   `FCM_CREDENCIAL=` com esse caminho no `/etc/updown/api.env`. O `instalar.sh` herda a
   variável em todo deploy. Arquivo errado **impede a API de subir**, com o motivo.
4. No servidor: `pnpm db:migrate` (021).

Verificado: API **266** unitários (31 novos em `notificacoes/`: montagem do aviso, token
morto, reserva da campanha devolvida quando o Google falha, asserção JWT conferida com a
chave pública), tipos de API e console limpos. App: `flutter analyze` limpo, **114**
testes (7 novos em `notificacoes_test.dart`), `flutter build apk --release` ok (56,8 MB,
sem Firebase) e os recursos do Firebase gerados certo a partir de um
`google-services.json` de teste. **Não verificado:** e2e e a migration 021 (Docker parado
nesta máquina) e o push chegando de verdade — depende do projeto Firebase.

**Ligado no mesmo dia (30/09, 14:51).** Projeto Firebase `updown-internet`, app Android
`br.com.updown.noc_cliente`.
- Servidor: chave em `/etc/updown/firebase-conta-de-servico.json` (`root:updown`, 640) e
  `FCM_CREDENCIAL` no `api.env` (cópia anterior em `api.env.antes-do-fcm`). A API subiu
  com "aviso no celular (FCM) ligado"; token OAuth 200 e envio `validate_only` ao tópico
  `campanhas` 200. Migration 021 já estava aplicada.
- APK **0.3.9+12** com o `google-services.json` (conferido em `resources.arsc`) e
  `api.updown.com.br` (conferido no `libapp.so`): `C:\projetoNOC\updown-assinante-0.3.9-notificacoes.apk`.
- A chave da conta de serviço fica em `C:\projetoNOC\` (fora do repositório) e no servidor.
  Nunca no git.
- **Não verificado ainda:** notificação chegando num celular de verdade. Depende de
  instalar o APK, entrar e aceitar a permissão.

**Mudança fora de sessão (01/10/2026) — diagnóstico do celular no chat do NOC:**

- Pedido: o painel lateral dos chats do app no NOC mostrar velocidade do aparelho contra
  o nosso servidor, Wi-Fi (nome da rede) ou dados móveis (operadora) e a localização.
  Decisão do usuário: **automático ao abrir chamado**, só nos chats do app.
- Recorte: só no canal `suporte` (financeiro/vendas não precisam de GPS nem de gastar a
  franquia). O formulário avisa o cliente ANTES de enviar. No 4G o teste é curto (4 s +
  3 s). Permissão de localização só em primeiro plano; o SSID depende dela (Android 8.1+).
- App: `lib/dados/diagnostico_do_aparelho.dart` (`ColetorDeDiagnostico`, `Diagnosticador`
  no Provider), operadora por canal próprio em `MainActivity.kt` (`br.com.updown/rede`),
  `geolocator` + `network_info_plus`. O teste feito ali vira o "último teste" da home.
- API: contrato `diagnosticoDoAparelho` (velocidade.ts), `POST /tickets/:id/diagnostico`
  (dono do chamado, aberto; auditoria `ticket.diagnostic` sem coordenadas), coluna
  `tickets.device_diagnostic` (migration 022) e campo `diagnostico` na sincronização.
- Isto contraria de propósito o comentário de `VelocidadeEstado` ("fica só no aparelho"):
  o resultado do teste da tela de velocidade continua local; só o do chamado sai.
- Verificado: `flutter analyze` limpo, `flutter test` 121/121, `flutter build apk --debug`
  ok, typecheck da API ok, teste do contrato 5/5. **Não verificado:** migration 022 e e2e
  (Docker), e o fluxo num celular de verdade (permissão, SSID, operadora).

**Mesmo dia, depois — conexão ao vivo (01/10/2026):** pedido do usuário: o tipo de conexão
é relido a cada 15 s. `VigiaDeConexao` (em `diagnostico_do_aparelho.dart`) roda na
`TelaConversa` de chamado de suporte aberto, só em primeiro plano, sem pedir permissão
nem medir velocidade, e manda `POST /tickets/:id/conexao`. A API diz se é a rede da UpDown
pelo IP do próprio pedido (sem o GET `/velocidade/origem`, que tem limite de 120/h),
guarda em `tickets.device_connection` (migration 023) e só leva ao NOC quando muda ou a
cada minuto (`deveEncaminharConexao`). Verificado: typecheck, vitest das rotas novas,
`flutter analyze` limpo, `flutter test` 125/125. **Não verificado:** migration 023 e o vigia
num celular de verdade.

**Mesmo dia — tudo a cada 20 s (01/10/2026):** pedido do usuário: o painel do NOC tem que se
atualizar a cada 20 s, inclusive a velocidade. O vigia passou de 15 para 20 s e a leitura
(`lerConexao`) agora traz também a localização (só com a permissão já dada, sem diálogo) e,
**só no Wi-Fi/cabo**, um teste curto (3 s de download, 2 s de upload, várias conexões). No 4G
não mede: o usuário escolheu essa opção quando apresentei o custo (10–50 MB por teste).
`conexaoDoAparelho` ganhou `localizacao`/`velocidade` opcionais (APK antigo continua
válido), e a API leva cada leitura ao NOC (piso de 15 s em `deveEncaminharConexao`). O aviso
do formulário de abertura diz ao cliente que o teste se repete com a conversa aberta.

**Mesmo dia — o teste de velocidade passa a ser o Speedtest da Ookla (01/10/2026):** pedido do
usuário: o teste do app tem que ser o servidor OoklaServer da UpDown
(`speedtest.updowntelecom.com.br:8080`, Cubatão, versão 2.11.5, o mesmo do speedtest.net).

- **O servidor não fala HTTP** (500 em `/hello`, `/download`, `/speedtest/*`): o modo HTTP
  antigo está desligado nele. Ele fala o protocolo do Speedtest por **WebSocket seguro** em
  `wss://…:8080/ws`, o mesmo do speedtest.net no navegador: `HI` → `HELLO`, `PING` → `PONG`,
  `DOWNLOAD n` → uma mensagem binária de n bytes, `UPLOAD n 0` + bloco (n bytes ao todo,
  comando incluído) → `OK`. Funciona igual no APK (`dart:io`) e na web.
- O que o servidor exige, conferido em 01/10: **`User-Agent` no aperto de mão** (sem ele,
  derruba; o navegador e o `dart:io` mandam), **nenhuma restrição de origem**, download
  de 25 e 50 MB por pedido aceito, e **upload acima de ~4 MB por mensagem derruba a
  conexão** (4,19 MB passa, 8 MB não). O app usa no máximo 4 MB.
- `MedidorDeVelocidade` reescrito sobre `CanalDeMedida` (WebSocket): 6 conexões no
  download, 4 no upload, abertas **antes** do relógio (o TLS não conta como velocidade),
  mesmo descarte do 1º segundo e mesmo ajuste de tamanho. Cancelar fecha as conexões na
  hora. Endereço em `Ambiente.speedtestUrl` (`--dart-define=SPEEDTEST_URL=` troca).
  Servidor fora ou que não responde `HELLO`: erro `servidor_do_teste` em português.
- O diagnóstico do chamado (NOC) usa o mesmo medidor; o campo `servidor` passa a dizer
  `speedtest.updowntelecom.com.br (Speedtest Ookla)`.
- O app não chama mais `/velocidade/ping|download|upload`. **As rotas continuam na API**
  enquanto houver APK antigo instalado usando-as; podem sair depois que todos atualizarem.
- Verificado: medidor real rodado desta máquina contra o servidor (ping 2 ms, 95 Mbps de
  download e 95 de upload em 15 s); aperto de mão e DOWNLOAD/UPLOAD pelo WebSocket do
  navegador; `flutter analyze` limpo; `flutter test` 127/127 (4 novos com um servidor
  Speedtest de mentira). **Não verificado:** num celular de verdade.
- `TODO(negócio)`: confirmar nos termos de hospedagem do OoklaServer que medir a partir
  de um app próprio (que não é o da Ookla) é permitido. O caminho oficial seria o SDK da
  Ookla, que depende de contrato.

**Mesmo dia — tela de velocidade no formato do speedtest.net (01/10/2026):** pedido do usuário:
"o front e os dados iguais ao site do Speedtest".

- **Dados novos, os mesmos que o site mostra:** ping e jitter com a linha parada, **ping
  durante o download e durante o upload** (uma conexão separada segue pingando a cada
  200 ms enquanto as outras enchem a linha), IP (`GETIP` do próprio servidor), servidor
  "UPDOWN TELECOM – Cubatão" (nome conferido no speedtest.net em 01/10) e **Conexões:
  Várias | Uma** (o Multi/Single do site). Gráfico da velocidade de cada fase.
- **Tela** (`tela_velocidade.dart`): fundo azul-noite, botão redondo **INICIAR** (o teste
  não começa mais sozinho ao abrir, como no site), ponteiro com a escala do site
  (0, 5, 10, 50, 100, 250, 500, 750, 1000), placar PING/DOWNLOAD/UPLOAD com duas casas
  decimais e gráfico, faixa de latências, provedor + IP e servidor embaixo. Ciano no
  download e roxo no upload, que são as cores da própria marca UpDown. Comparação com o
  plano, aviso de 4G e "Reiniciar o aparelho" continuam.
- **Sem o logo e sem o nome "Speedtest" como marca da tela.** O rodapé do speedtest.net
  diz que Ookla® e Speedtest® só podem ser usados com autorização escrita. A tela segue o
  formato e diz qual servidor mediu, mas não se apresenta como o produto deles.
- O provedor só aparece como "UpDown Telecom" quando a API confirma a rede da UpDown;
  sem as faixas (`REDE_UPDOWN_CIDRS` ainda vazio), aparece "Sua conexão" + IP. O site
  descobre o provedor por GeoIP, que nós não temos.
- **A tela agora mostra o IP**, ao contrário do cartão "Meu Wi-Fi", que de propósito não
  mostra (§ entrada de 25/09). Pedido explícito: o site mostra.
- O último teste guardado no aparelho ganhou as latências e o modo de conexão. O
  diagnóstico do chamado (NOC) continua mandando só os campos do contrato atual.
- Verificado no navegador (vitrine temporária com API de mentira e **medida real** contra
  o servidor de Cubatão): 94,47 Mbps de download e 94,55 de upload, ping de 2 ms parado,
  12 ms baixando e 161 ms enviando (a fila do upload enche; é dado real desta máquina).
  `flutter analyze` limpo, `flutter test` 133/133. **Não verificado:** num celular.

## Entrada: revisão de segurança — senha igual ao login e portas do compose (18/11/2026)

Da revisão de código de 18/11/2026 (achado F8), o que não mexe na demonstração:

- **Em produção, senha igual ao login não entra** (`atendente-auth.service.ts`). O painel
  fica na internet (`app.updown.com.br`) com `STAFF_MFA=false`, e `admin`/`admin` abriria a
  conversa de todos os assinantes. A resposta é a mesma de senha errada; o log da API diz
  para usar `deploy/servidor/senha-do-painel.sh`. Em desenvolvimento e teste, `admin`/`admin`
  segue valendo para o telão.
- **docker-compose**: Postgres, Redis e o console do MinIO publicados só em `127.0.0.1`
  (estavam na rede local com as senhas de exemplo). A API S3 do MinIO (9000) continua na
  rede: o celular baixa a mídia por URL pré-assinada.

`TODO(seguranca)` que continua de pé, por decisão do negócio de 24/09/2026:
`STAFF_MFA=false` no painel de produção. Antes de abrir o painel para mais gente,
`STAFF_MFA=true`.
