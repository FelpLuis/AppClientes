# Capturas para o material de aprovação

As telas abaixo foram percorridas contra o backend real na sessão 3 (login por OTP,
home com dados do banco, conversa com protocolo e resposta do atendente), mas os
**arquivos de imagem ainda não estão aqui**: o painel de navegador desta máquina não
conseguiu gravar a captura em disco de forma confiável.

Para gerar, com a infra e o backend no ar:

```bash
docker compose up -d
pnpm dev:ws
bash scripts/api-dev.sh
cd apps/mobile && flutter run -d chrome
```

Documentos de demonstração válidos: `pnpm tsx scripts/documentos-de-demo.ts`
(o código do OTP em desenvolvimento é sempre `000000`).

Telas que entram no material:

| Arquivo | Tela | Como chegar |
|---|---|---|
| `01-login.png` | Documento com máscara e validação | abrir o app deslogado |
| `02-codigo.png` | Código de 6 casas com contagem regressiva | informar um CPF válido |
| `03-home.png` | Home dos 6 canais + cartão do sorteio | entrar com código `000000` |
| `04-home-cnpj.png` | Selo "Atendimento Empresarial" | entrar com um CNPJ da lista |
| `05-abertura.png` | Folha de abertura do chamado | tocar em "Minha internet" |
| `06-conversa.png` | Conversa com protocolo e estados de envio | escrever e enviar |
| `07-retencao.png` | Fluxo de retenção do cancelamento | tocar em "Cancelar" |

Para a resposta do atendente durante a captura (o console é da sessão 4):

```bash
pnpm tsx scripts/responder-como-atendente.ts 20260921-000001 "Ja estou olhando aqui."
```
