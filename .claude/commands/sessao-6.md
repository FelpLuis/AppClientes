---
description: Sessão 6 — Assistente de IA, seed narrativo, roteiro de demonstração e fechamento
---

# Sessão 6 — IA + demonstração

Leia `CLAUDE.md`, `docs/PROGRESSO.md` e §8 de `docs/plano-de-acao.md`.

## Objetivo

Fechar o assistente e **ensaiar a apresentação**. A demonstração não pode travar ao vivo:
uma falha na frente do diretor custa mais do que qualquer funcionalidade que falte.

## Ordem importa

Faça a parte 2 (demonstração) **antes** de refinar a parte 1. Se o tempo acabar, é melhor
ter um assistente simples e uma demonstração impecável do que o contrário.

## Parte 1 — Assistente de IA (§8)

1. **RAG**
   - `pgvector` no Postgres que já existe. Base: manual do assinante, planos, regulamento do
     sorteio, tutoriais de autoatendimento.
   - Indexação com recorte por seção; recuperação top-k com limiar mínimo de similaridade.
   - **Toda resposta factual cita a fonte.** Sem fonte recuperada, o assistente diz que não
     sabe e oferece abrir chamado. Não deixe o modelo preencher a lacuna.

2. **Ferramentas**
   - Leitura, automáticas: `consultar_status_contrato`, `consultar_faturas`,
     `explicar_sorteio`, `listar_cupons`, `abrir_ticket`.
   - **Só com confirmação na tela**: `reiniciar_aparelho`, `liberar_48h`,
     `trocar_senha_wifi`. O assistente monta a ação, a UI pede o toque do cliente.
   - Valor de fatura, vencimento e prazo **vêm sempre de ferramenta**, nunca da memória do
     modelo. Este é o erro que destrói a confiança na demonstração.

3. **Guardrails e registro**
   - Filtro de PII na saída (não repetir documento completo).
   - Escalonamento automático para humano: menção a cancelamento, órgão de defesa do
     consumidor, ameaça jurídica, dois "não resolveu" seguidos, ou baixa confiança.
   - Grave **todo** prompt e resposta em `ai_interactions` com custo e latência.
   - Conjunto de avaliação com 30 perguntas reais em `apps/api/test/ia-eval.json` e um
     script que roda a bateria. Nenhuma mudança de prompt sobe sem rodar.
   - Modelo sugerido: `claude-sonnet-5`, com teto de gasto diário e alerta.

## Parte 2 — Demonstração

4. **Seed narrativo** (`packages/db/src/seed-demo.ts`), determinístico
   - **Maria Silva**, CPF, plano 500 Mega, adimplente, 2 bilhetes no sorteio, 1 indicação
     convertida, histórico coerente de 3 chamados anteriores.
   - **Construtora Horizonte**, CNPJ, plano empresarial — usada para mostrar a fila
     prioritária.
   - **João**, inadimplente, para a liberação de 48 h.
   - Ofertas ativas, sorteio aberto com 12 dias restantes, um sorteio já encerrado com
     resultado verificável.
   - `pnpm db:reset-demo` recompõe tudo do zero em menos de 30 s — é o botão de pânico
     entre ensaios.

5. **Selo DEMO**
   - Faixa visível onde o dado é simulado (fatura, aparelho, sorteio). Um diretor não pode
     confundir dado falso com dado real, nem na apresentação nem depois.

6. **Roteiro** (`docs/demo/roteiro.md`) — os 15 min estão em §4 de `docs/plano-6-sessoes.md`
   - Passo a passo com o que clicar, o que dizer e o resultado esperado de cada tela.
   - Plano B de cada passo (o que fazer se o WebSocket cair, se o job travar).
   - Lista honesta do que é mock e do que falta para produção — leve isso pronto, não seja
     pego de surpresa na pergunta.

7. **Ensaio em máquina limpa**
   - `git clone` + `scripts/bootstrap.ps1` + roteiro inteiro, do zero, cronometrado.
   - Qualquer passo que exija digitar comando durante a apresentação vira botão ou script.

8. **Correções**
   - Lista de defeitos das sessões anteriores em `docs/PROGRESSO.md`, corrigidos por ordem
     de visibilidade na demonstração.

## Critérios de aceite

- Roteiro executado inteiro, do clone à última tela, sem intervenção manual e sem travar.
- Assistente responde 5 perguntas do conjunto de avaliação com fonte citada.
- Assistente **recusa** inventar valor de fatura quando a ferramenta falha.
- Ação sensível pedida ao assistente sempre para na confirmação da tela.
- `pnpm check` verde e `verificar-auditoria.ts` íntegro.

## Linha de corte protegida

Se faltar tempo, o assistente entra **sem LLM**, respondendo por busca na base de
conhecimento com as mesmas fontes citadas. **O roteiro e o ensaio não são cortáveis** —
são eles que decidem a aprovação.

## Ao terminar

Rode `/checkpoint` e gere `docs/demo/resumo-executivo.md`: o que foi construído, o que é
mock, o que falta para produção, e o que o negócio precisa decidir (§20 do plano de ação).
