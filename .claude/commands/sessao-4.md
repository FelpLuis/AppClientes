---
description: Sessão 4 — Autoatendimento com adaptadores mock e console do atendente com auditoria
---

# Sessão 4 — Autoatendimento + console do atendente

Leia `CLAUDE.md`, `docs/PROGRESSO.md` e §3.3, §4.3, §5 e §7 de `docs/plano-de-acao.md`.

## Objetivo

Provar as duas teses que sustentam o investimento: **o cliente resolve sozinho** e
**tudo fica auditável**. É a sessão que mais pesa na aprovação.

## Tarefas, nesta ordem

1. **Adaptadores** (`apps/api/src/integrations`)
   - Interfaces `IxcPort` e `GenieAcsPort` — o domínio só conhece a interface.
   - Implementações mock: latência aleatória de 800 a 2500 ms, 10% de falha, estado em
     memória e no banco (um reboot muda o status do aparelho por 90 s e volta).
   - Já embrulhe em **circuit breaker** e timeout (§3.3). O comportamento do sistema quando
     o IXC cai precisa ser demonstrável agora, não descoberto em produção.
   - Implementação real fica como `TODO` com a interface pronta.

2. **Ações no aparelho** (`device_actions`)
   - `POST /devices/:contractId/reboot` — confirmação em duas etapas na UI, rate limit de
     1 por 15 min, `Idempotency-Key` obrigatório.
   - `POST /devices/:contractId/wifi-password` — validação de força mínima;
     **a senha não é persistida nem logada**, só `payload_hash`.
   - Fila BullMQ, progresso empurrado por WebSocket, e o resultado vira mensagem de sistema
     dentro do chamado.
   - Tudo em `audit_log` com autor, IP e resultado.

3. **Liberação de 48 h** (`trust_releases`)
   - Regras de §4.3: máximo de 3 por 12 meses, carência de 30 dias, bloqueio se houver
     liberação anterior vencida sem pagamento. Marque `TODO(negócio)` — os números são
     sugestão até o financeiro confirmar.
   - O índice único parcial da sessão 1 garante uma só liberação ativa; **teste a corrida**
     com duas requisições simultâneas.
   - A tela mostra o saldo ("você tem 2 liberações restantes no ano") **antes** de o cliente
     pedir.

4. **Ferramentas no app**
   - Teste de velocidade (resultado registrado no chamado — vira prova técnica).
   - **Meu Wi-Fi:** `connectivity_plus` + `network_info_plus` para detectar 4G x Wi-Fi.
     No Android 10+ a leitura de SSID exige permissão de localização — explique o porquê na
     tela antes de pedir, senão o cliente nega.
   - Página de status de serviços, alimentada por checagens ativas + incidentes do NOC.
     Não raspe o Downdetector.

5. **Console do atendente** (`apps/admin`, Next.js 15)
   - Login com senha Argon2id + **TOTP obrigatório**.
   - **Fila priorizada** com CNPJ no topo e selo visível, contador de SLA, filtro por canal.
   - Chat do atendente com o histórico e as mídias do cliente.
   - Documento **mascarado por padrão**; revelar exige justificativa e gera auditoria.
   - **Visualizador de auditoria**: linha do tempo por cliente, com autor, horário, hash e
     indicador de cadeia íntegra. Esta tela é o clímax da demonstração — capriche.
   - Painel: chamados por canal, tempo de primeira resposta, SLA do CNPJ.

## Critérios de aceite

Demonstração encadeada, executada de ponta a ponta:

1. Maria pede reboot no app → confirma → vê o progresso;
2. o job roda, o aparelho "cai" e volta, chega mensagem de sistema no chat;
3. o console mostra a ação na fila e na linha do tempo de auditoria;
4. `verificar-auditoria.ts` confirma a cadeia íntegra;
5. um cliente CNPJ abre chamado e salta para o topo da fila;
6. `grep -ri "wifi.*password" logs/` **não** encontra senha nenhuma;
7. duas liberações de 48 h simultâneas → só uma é concedida.

## Não faça

Cupom, sorteio, indicação, IA. Nenhuma conexão com IXC ou GenieACS reais.

## Linha de corte

Corte nesta ordem: painel de métricas, status de serviços, teste de velocidade real
(mostre simulado). **Nunca corte** reboot, liberação de 48 h, fila priorizada e o
visualizador de auditoria.

## Ao terminar

Rode `/checkpoint`.
