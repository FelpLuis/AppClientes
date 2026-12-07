#!/usr/bin/env bash
#
# Define a senha de uma conta do painel (app.updown.com.br), direto no servidor.
#
#   bash senha-do-painel.sh admin
#
# Existe para a primeira troca: o login do painel é só por senha, e a conta `admin`
# veio da demonstração com `admin`. Depois disso, troque senhas pela tela
# "Usuários" do painel, que registra no audit_log e derruba a sessão aberta.
#
# A senha é digitada sem eco e vai ao node por variável de ambiente: não aparece
# na tela, no histórico do shell nem na lista de processos.
set -euo pipefail

CONTA="${1:?informe o login da conta, ex.: admin}"
API=/opt/updown/app/apps/api
[[ $EUID -eq 0 ]] || { echo "rode como root"; exit 1; }

read -r -s -p "Nova senha para $CONTA (mínimo 12 caracteres): " SENHA; echo
read -r -s -p "Repita: " DE_NOVO; echo
[[ "$SENHA" == "$DE_NOVO" ]] || { echo "as duas não conferem"; exit 1; }
[[ ${#SENHA} -ge 12 ]] || { echo "curta demais: use 12 caracteres ou mais"; exit 1; }
[[ "$SENHA" != "$CONTA" ]] || { echo "a senha não pode ser igual ao login"; exit 1; }

# Mesmos parâmetros Argon2id da API (atendente-auth.service.ts), com o MESMO node e o
# mesmo usuário do serviço: o `node` do PATH do root deu Segmentation fault no argon2
# (07/12/2026) e o script morria calado sem trocar a senha. A senha vai pela entrada
# padrão, não por argumento nem variável de ambiente do sudo (apareceria no `ps`).
HASH=$(cd "$API" && printf %s "$SENHA" | sudo -u updown /usr/bin/node -e '
  let s = "";
  process.stdin.on("data", (d) => (s += d)).on("end", () =>
    require("argon2")
      .hash(s, { type: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 })
      .then((h) => process.stdout.write(h)));
' 2>&1) || { echo "não deu para gerar o hash: $HASH"; exit 1; }
[[ "$HASH" == '$argon2id$'* ]] || { echo "hash inesperado: $HASH"; exit 1; }
unset SENHA DE_NOVO

# O hash do Argon2 só tem [A-Za-z0-9$=,+/]: seguro dentro das aspas simples.
ID=$(sudo -u postgres psql -p 5433 -d updown -qtA -v ON_ERROR_STOP=1 -c \
  "update staff_users set password_hash = '$HASH', status = 'ativo'
    where email = '$(printf %s "$CONTA" | tr -cd 'A-Za-z0-9@._-')' and deleted_at is null
    returning id")
[[ -n "$ID" ]] || { echo "conta '$CONTA' não encontrada (ou apagada)"; exit 1; }

# Quem estava logado com a senha antiga cai: mesmo corte que a API faz
# (comum/sessoes-de-atendente.ts), válido pelo tempo de vida do token (8 h).
echo "Senha de '$CONTA' trocada. Entre em https://app.updown.com.br"

# O mesmo Redis da API (com senha, se o REDIS_URL tiver). Falhar aqui não desfaz a
# troca: só quem já estava logado segue até o token vencer — então avisa e segue.
REDIS_URL=$(grep -m1 '^REDIS_URL=' /etc/updown/api.env | cut -d= -f2-)
if [[ "$(redis-cli -u "${REDIS_URL:-redis://127.0.0.1:6380}" set "staff:revogado:$ID" "$(date +%s)" EX 28800 2>&1)" != "OK" ]]; then
  echo "aviso: não deu para derrubar as sessões abertas no Redis; elas caem em até 8 h"
fi
