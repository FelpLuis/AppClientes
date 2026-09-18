---
description: Fecha a sessão — valida os critérios de aceite e atualiza o progresso
---

# Checkpoint de fim de sessão

Execute na ordem e **não maquie o resultado**. Um critério que não passou tem que aparecer
como não passou — a sessão seguinte depende dessa informação ser verdadeira.

## 1. Verificação

```bash
pnpm check
pnpm tsx scripts/verificar-auditoria.ts
docker compose ps
```

Depois rode, um a um, os critérios de aceite do comando da sessão que acabou. Registre o
resultado real de cada um: **passou**, **passou parcialmente** (com o que falta) ou
**não passou** (com o motivo).

## 2. Atualize `docs/PROGRESSO.md`

- Marque o que ficou pronto e o que foi **cortado pela linha de corte** (cortado não é
  esquecido: vira pendência datada).
- Liste os defeitos encontrados e não corrigidos, por ordem de visibilidade na demonstração.
- Liste todo `TODO(negócio)` novo que apareceu no código.
- Escreva o **primeiro passo concreto da próxima sessão** — a próxima sessão começa lendo
  isso, então seja específico: arquivo, função, decisão pendente.

## 3. Commit

Um commit por sessão, em português, no imperativo, descrevendo a entrega:

```
sessão 3: app do assinante com login por OTP, home e chat

- login por documento + OTP com refresh transparente
- home com os 6 canais e selo de CNPJ
- chat com texto, áudio e foto, fila offline
- cortado: vídeo no chat (pendência para a sessão 6)
```

Confirme antes de commitar que **nenhum segredo** entrou: `git diff --cached | grep -iE "senha|password|secret|token|api[_-]key"`.

## 4. Relate

Termine com um resumo curto para quem não acompanhou:

- o que dá para **demonstrar hoje** que ontem não dava;
- o que foi cortado e quando volta;
- o que trava a próxima sessão, se algo trava;
- decisão do negócio que ficou pendente.
