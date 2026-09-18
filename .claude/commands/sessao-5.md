---
description: Sessão 5 — Engajamento — clube de cupons, sorteio verificável e indique-e-ganhe
---

# Sessão 5 — Engajamento

Leia `CLAUDE.md`, `docs/PROGRESSO.md` e §9, §10, §11 e §12 de `docs/plano-de-acao.md`.

## Objetivo

O que faz o cliente instalar o app e não desinstalar. Para o negócio, é a sessão que
responde "por que o cliente usaria isso?".

## Tarefas, nesta ordem

1. **Clube de Cupons** (§10)
   - Seed com 8 parceiros fictícios de categorias diferentes (pizzaria, farmácia, pet shop,
     academia, ótica, barbearia, materiais, hortifruti), com logo, ofertas e regras.
   - Listagem por categoria no app, com busca e cartão de oferta.
   - **Resgate:** código = HMAC de `(offer_id, customer_id, nonce)`, com QR e validade.
   - **Cota total e por cliente aplicadas por constraint no banco**, não por `if`.
     Teste com dois resgates simultâneos — a cota não pode furar.
   - Painel do parceiro (rota separada em `apps/admin`): ofertas, baixa do cupom por código
     ou QR, conversão. **O parceiro vê o primeiro nome e o código. Nada além disso.**
     Prove o isolamento com teste de RLS.

2. **Sorteio verificável** (§9) — a parte que precisa ser à prova de desconfiança
   - `raffles` com `rules_md`, `seed_commit_hash` publicado **antes** do período.
   - Fechamento: snapshot dos elegíveis (contrato ativo + adimplente + app visto nos
     últimos 30 dias) em CSV, com SHA-256 publicado e bilhetes em ordem determinística.
   - Sorteio: `HMAC(seed, entropia_pública) mod N`. Na demonstração a entropia é um valor
     fixo configurável; em produção é o resultado da Loteria Federal da data.
   - Revelação do seed + `raffle_results.proof` + auditoria.
   - **Página pública de verificação** (`/sorteio/:id/verificar`): qualquer pessoa confere o
     hash do commit, o hash do snapshot e recalcula o vencedor. Mostre o cálculo na tela.
   - No app: bilhetes do cliente, **por que** ele os tem, prêmio com foto, contagem
     regressiva e ganhadores anteriores com link da verificação.
   - **Trave o botão de sorteio real por feature flag** (`RAFFLE_LIVE=false`) com o aviso de
     que depende de autorização legal prévia (§9.3). Na demonstração, deixe explícito que é
     simulação.

3. **Indique e Ganhe** (§12)
   - Código curto e legível (`UPD-J4K9`), link e compartilhamento nativo.
   - Vínculo do indicado por `doc_hash` — não guardamos o CPF de quem ainda não é cliente.
   - Recompensa só após contrato ativo **e** primeira fatura paga.
   - Antifraude: bloqueia autoindicação (mesmo documento, endereço ou dispositivo) e limita
     indicações por período.
   - Tela de acompanhamento: "3 indicações · 1 virou cliente · R$ 50 de crédito".

4. **Conteúdo** (§11)
   - Aba de planos e serviços, com botão que abre chamado em `vendas`.
   - Vídeos: 3 vídeos de exemplo em HLS, acesso por token assinado de curta duração,
     liberado só para contrato ativo.
   - Manual do assinante em Markdown, com busca e "isto resolveu seu problema?".
   - Links externos: avaliação no Google (só depois de atendimento resolvido com CSAT
     positivo) e site da empresa, em navegador externo — nunca em WebView com sessão.

## Critérios de aceite

- Resgatar um cupom, ver o QR, dar baixa no painel do parceiro e conferir que o segundo
  resgate do mesmo cliente é recusado pela cota.
- Rodar um sorteio completo: commit → snapshot → sorteio → revelação, e conferir o
  resultado na página pública recalculando à mão.
- Parceiro autenticado não consegue ler `customers` (teste de RLS).
- Indicação convertida credita a recompensa; autoindicação é bloqueada.
- Vídeo abre com contrato ativo e é recusado com contrato cancelado.
- `verificar-auditoria.ts` íntegro, com `raffle.draw` e `coupon.redeem` registrados.

## Não faça

IA (é da sessão 6). Sorteio valendo de verdade.

## Linha de corte

Corte nesta ordem: chat com o parceiro, vídeos, manual, busca por categoria.
**Nunca corte** o resgate de cupom e o sorteio verificável com a página de verificação —
são os dois momentos de maior impacto na demonstração.

## Ao terminar

Rode `/checkpoint`.
