# Plano de execução — 6 sessões até a aprovação do negócio

> Complemento operacional de `plano-de-acao.md`. Aqui está **o que rodar**, em que ordem,
> e como saber que a sessão terminou.

## 1. O que estamos entregando (e o que não estamos)

O alvo é uma **demonstração funcional** que o setor de negócios aprova ou recusa com
conhecimento de causa. Não é o piloto em produção.

| Real nesta versão | Simulado | Fora de escopo |
|---|---|---|
| PostgreSQL com o esquema definitivo | IXC (adaptador mock) | Integração real com o ERP |
| Auditoria encadeada funcionando | GenieACS (adaptador mock) | Publicação nas lojas |
| Chat em tempo real com áudio/foto/vídeo | OTP (código fixo `000000` em dev) | SMS real |
| Autenticação JWT + refresh rotativo | Pagamento | Alta disponibilidade / Patroni |
| Upload de mídia com URL pré-assinada | Loteria Federal (semente fixa na demo) | Pentest |
| Fila priorizada com CNPJ no topo | | CDN de vídeo |
| Cupons, sorteio verificável, indicação | | Sorteio valendo (falta autorização legal) |
| Assistente de IA com RAG | | |

**Por que simular IXC e GenieACS:** ligar uma demonstração ao ERP e ao provisionador de
uma operação viva é risco desnecessário — um reboot acidental derruba um cliente real.
Os adaptadores mock implementam exatamente a mesma interface, então a troca depois é
substituir a classe, não reescrever o domínio.

> **Premissa que precisa do seu aval:** se o negócio exigir ver dado real do IXC na
> demonstração, avise antes da sessão 4 — dá para apontar o adaptador para um ambiente de
> homologação do IXC, mas isso consome uma sessão inteira e sai de outra entrega.

## 2. Como conduzir cada sessão

1. Abra o Claude Code em `C:\projetoNOC\App`.
2. Rode o comando da sessão: `/sessao-1`, `/sessao-2`, ... Cada um já contém o escopo,
   os critérios de aceite e a linha de corte.
3. No fim, rode `/checkpoint`. Ele valida os critérios, atualiza `docs/PROGRESSO.md` e
   deixa o ponto de partida da próxima sessão escrito.

Cada comando tem uma **linha de corte** explícita: o que sacrificar primeiro se o tempo
acabar. Sessão que estoura o escopo atrasa a cadeia inteira — cortar é a decisão certa.

## 3. As 6 sessões

| # | Sessão | Entrega demonstrável ao fim |
|---|---|---|
| 1 | **Fundação** | `docker compose up` + `pnpm dev` sobem tudo; Swagger abre; banco populado com 300 clientes; auditoria encadeada verificável por script |
| 2 | **Atendimento (backend)** | Login por OTP, abertura de chamado com protocolo nos 6 canais, chat por WebSocket, upload de mídia — tudo auditado |
| 3 | **App do assinante** | Flutter rodando, login, home com os 6 canais, chat com texto, áudio e foto conversando com o backend real |
| 4 | **Autoatendimento + console** | Cliente reinicia o aparelho no app; atendente vê na fila (CNPJ no topo) e o registro aparece na auditoria |
| 5 | **Engajamento** | Clube de cupons com resgate por QR, sorteio verificável ponta a ponta, indique-e-ganhe, planos e vídeos |
| 6 | **IA + demonstração** | Assistente respondendo com fonte citada; seed narrativo; roteiro de 15 min ensaiado |

### Sessão 1 — Fundação
**Objetivo:** infraestrutura e esquema definitivos, para nada precisar ser refeito depois.
Monorepo pnpm, docker-compose (Postgres+pgvector, Redis, MinIO, Mailpit), Prisma com o
esquema de `plano-de-acao.md` §4, `audit_log` encadeado desde o primeiro commit, seed com
300 clientes (incluindo CNPJs), API Nest com health e OpenAPI.
**Aceite:** `pnpm check` verde; `/health` responde; `scripts/verificar-auditoria.ts` confirma a cadeia de hash.
**Corte:** pgvector e Mailpit podem esperar a sessão 6.

### Sessão 2 — Atendimento (backend)
**Objetivo:** o núcleo do produto funcionando por API.
OTP + JWT com refresh rotativo, RLS ligada, `tickets` com protocolo `AAAAMMDD-NNNNNN`,
os 6 canais, prioridade automática para CNPJ em vendas e suporte, mensagens, WebSocket com
presença e "digitando", upload de mídia por URL pré-assinada com validação por magic bytes.
**Aceite:** e2e que abre chamado, envia mensagem e mídia, recebe pelo WebSocket e confere
o registro em `audit_log`. Cliente A não enxerga chamado do cliente B (teste de RLS).
**Corte:** varredura antivírus e remoção de EXIF viram job assíncrono simplificado.

### Sessão 3 — App do assinante (Flutter)
**Objetivo:** a cara do produto. É o que o negócio vai olhar.
Partir de `../chat/` (já tem áudio, imagem e tema). Login por documento + OTP, home com os
6 canais em botões grandes, selo "Atendimento Empresarial" para CNPJ, chat com envio
otimista e estados (enviando/entregue/lido), fila local para envio offline, histórico de 90 dias.
**Aceite:** rodando em Chrome e em um Android real, conversando com o backend da sessão 2.
Contraste e alvo de toque conferidos (WCAG 2.2 AA).
**Corte:** vídeo no chat pode ficar só com foto e áudio.

### Sessão 4 — Autoatendimento + console do atendente
**Objetivo:** provar a tese de redução de chamado e de auditabilidade.
`IxcAdapter` e `GenieAcsAdapter` mock (latência 800–2500 ms, 10% de falha), reboot com
confirmação em duas etapas, troca de senha do Wi-Fi, liberação de 48 h com as regras e o
contador de saldo, teste de velocidade, "Meu Wi-Fi" (4G x Wi-Fi), página de status de
serviços. Console Next.js: fila priorizada, chat do atendente, visualizador de auditoria.
**Aceite:** demonstração encadeada — cliente pede reboot no app, o job entra na fila, o
console mostra, o `audit_log` registra e a cadeia de hash continua íntegra.
**Corte:** teste de velocidade pode exibir resultado simulado em vez de servidor próprio.

### Sessão 5 — Engajamento
**Objetivo:** o que faz o cliente instalar e manter o app.
Clube de cupons (8 parceiros fictícios, ofertas, resgate com código HMAC + QR, cota por
constraint, chat isolado com o parceiro), sorteio verificável (commit-reveal, snapshot com
SHA-256, tela de bilhetes, página pública de verificação), indique-e-ganhe com antifraude,
aba de planos, vídeos e manual.
**Aceite:** resgatar um cupom e conferir a cota; rodar um sorteio completo e verificar o
resultado pela página de verificação.
**Corte:** o chat com o parceiro pode ficar para depois; cupom e sorteio não.

### Sessão 6 — IA + demonstração
**Objetivo:** fechar e ensaiar.
Assistente com RAG em pgvector sobre manual, planos e regulamento; ferramentas somente de
leitura automáticas e ação sensível só com confirmação na tela; log de toda interação.
Depois: seed narrativo (a cliente "Maria" com histórico coerente), selo DEMO onde for mock,
roteiro de demonstração de 15 min, README, e correção dos defeitos das sessões anteriores.
**Aceite:** roteiro executado do começo ao fim sem travar, em máquina limpa.
**Corte protegido:** se a sessão 5 atrasar, o assistente entra **sem LLM**, respondendo por
busca na base de conhecimento. O roteiro de demonstração não pode ser cortado — é ele que
decide a aprovação.

## 4. Roteiro da demonstração (15 min)

Escrito na sessão 6, mas a estrutura já orienta as decisões desde a sessão 1:

1. **0–2 min · O problema.** Volume de chamados de nível 1 e custo por atendimento.
2. **2–5 min · Abrir chamado.** Maria abre o app, toca em Suporte, grava um áudio, manda foto
   do roteiro piscando. Protocolo na tela.
3. **5–7 min · Do outro lado.** O console do atendente recebe. Entra um CNPJ e **pula para o
   topo da fila**, na frente da Maria.
4. **7–9 min · Autoatendimento.** Maria reinicia o aparelho sozinha, sem falar com ninguém.
   A internet dela "cai" e volta. Nenhum atendente foi consumido.
5. **9–11 min · Auditoria.** Mesma tela, o registro da ação com autor, horário e hash
   encadeado. "Nada aqui pode ser alterado depois, nem por nós."
6. **11–13 min · Engajamento.** Cupom do comércio do bairro, bilhetes do sorteio, verificação
   pública do último sorteio.
7. **13–15 min · IA.** Pergunta em linguagem de cliente, resposta com a fonte citada e a
   oferta de abrir chamado.

## 5. Riscos da execução em 6 sessões

| Risco | Mitigação |
|---|---|
| Sessão 1 escorregar arrasta todas | O esquema é o único trabalho irreversível; se faltar tempo, corte seed e Swagger, nunca o esquema e a auditoria |
| Flutter consumir a sessão 3 inteira em build de Android | Demonstrar no Chrome primeiro; Android é ganho extra |
| Escopo crescer na sessão 5 | Cupom e sorteio são obrigatórios; o resto é corte |
| Demonstração quebrar ao vivo | Seed determinístico + ensaio em máquina limpa na sessão 6 |
| Negócio pedir dado real do IXC | Decidir **antes** da sessão 4; custa uma sessão |

## 6. Depois da aprovação

O que a demonstração deliberadamente não tem, e que entra no caminho para produção
(fases 0 e 6 de `plano-de-acao.md`): integrações reais, OTP por SMS de verdade, HA com
Patroni, CDN de vídeo, pentest, adequação formal de LGPD, autorização legal do sorteio.
