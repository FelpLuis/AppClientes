---
description: Sessão 3 — App do assinante em Flutter — login, home dos 6 canais e chat com mídia
---

# Sessão 3 — App do assinante (Flutter)

Leia `CLAUDE.md`, `docs/PROGRESSO.md` e §13 de `docs/plano-de-acao.md`.
O backend da sessão 2 precisa estar rodando (`pnpm dev`).

## Objetivo

A cara do produto. É isto que o setor de negócios vai olhar — se a home não convencer em
5 segundos, o resto não é visto. Aparência e fluidez valem mais nesta sessão do que
cobertura de casos de borda.

## Ponto de partida

Copie `../chat/` para `apps/mobile/` e evolua. Ele já traz áudio, seleção de imagem,
`flutter_secure_storage`, tema e provider — não comece do zero.
**Revise antes de reaproveitar:** o login atual é telefone + CPF; ele é substituído por
documento + OTP. Remova o fluxo antigo, não deixe os dois convivendo.

## Tarefas, nesta ordem

1. **Base**
   - Cliente HTTP gerado a partir do OpenAPI da sessão 2 (`/docs-json`). Não escreva
     modelo à mão dos dois lados.
   - Token no `flutter_secure_storage`, refresh transparente no interceptor, logout ao
     receber reuso detectado.
   - `NocTheme` unificado, claro e escuro, tokens compartilhados com o console.

2. **Login**
   - Campo único de documento com máscara automática CPF/CNPJ e validação de dígito.
   - Tela de OTP com 6 casas, colagem automática e reenvio com contagem regressiva.
   - Mensagem de erro humana: "Não encontramos esse documento. Confira ou fale com a gente."

3. **Home** — o desenho está em §13.2 do plano
   - Saudação, plano e status do contrato.
   - Banner de incidente só quando existir.
   - **6 botões grandes** (mín. 48 dp): Suporte, Financeiro, Vendas, SAC, Indicar, Cancelar.
   - Selo **"Atendimento Empresarial"** quando o documento for CNPJ.
   - Cartão do sorteio com bilhetes e contagem regressiva (dados reais do banco; a tela
     completa vem na sessão 5).
   - Barra inferior: Início · Clube · Vídeos · Perfil (abas ainda vazias, com estado vazio
     decente, não tela branca).

4. **Chat** — a tela mais importante
   - Envio otimista com estados visíveis: enviando → enviado → entregue → lido.
   - **Áudio segurando o botão**, com onda, tempo e cancelar deslizando.
   - Foto pela câmera ou galeria, com pré-visualização e progresso de upload.
   - Mensagem do sistema ("Seu aparelho foi reiniciado às 14:32") em estilo distinto.
   - **Fila local offline** (Drift ou Isar): sem rede, a mensagem fica pendente e sobe
     sozinha depois. O cliente nunca perde o áudio que gravou.
   - Protocolo visível e copiável no topo.
   - Histórico dos últimos 90 dias.

5. **Acessibilidade** (§13.5) — não deixe para depois, retrabalho é maior
   - Contraste 4.5:1, alvos de 48 dp, `Semantics` em ícone e botão.
   - Testar com fonte do sistema em 200% sem quebrar layout.
   - Modo econômico em 4G: não baixar mídia pesada automaticamente.

## Critérios de aceite

- `flutter run -d chrome` conversa com o backend real: login, abre chamado, manda texto,
  áudio e foto, recebe resposta pelo WebSocket em tempo real.
- Mesmo fluxo em um Android físico ou emulador.
- Avião ligado: a mensagem fica pendente; ao voltar a rede, sobe sozinha e sem duplicar.
- Conta CNPJ mostra o selo empresarial.
- `flutter analyze` sem avisos.

## Não faça

Cupom, sorteio, vídeo, IA. As abas ficam com estado vazio.

## Linha de corte

Corte nesta ordem: vídeo no chat (fique com foto e áudio), tema escuro, fila offline,
animação de onda do áudio. **Nunca corte** login com OTP, home dos 6 canais, chat com
texto e áudio, e o selo CNPJ.

## Ao terminar

Tire **screenshots** das telas principais em `docs/demo/` — elas entram no material de
aprovação. Depois rode `/checkpoint`.
