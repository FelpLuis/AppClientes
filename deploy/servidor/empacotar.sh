#!/usr/bin/env bash
#
# Monta, no PC, o pacote que o instalar.sh espera no servidor.
#
#   bash deploy/servidor/empacotar.sh <pasta-de-saida> [--com-dados]
#
# O api.env sai do .env local com os ajustes de produção. Ele carrega segredos:
# a pasta de saída NÃO pode ficar dentro do repositório.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SAIDA="${1:?informe a pasta de saída}"
COM_DADOS="${2:-}"
mkdir -p "$SAIDA"
# Git Bash no Windows: node e docker querem caminho do Windows (C:...).
nativo() { if command -v cygpath >/dev/null; then cygpath -w "$1"; else echo "$1"; fi; }
case "$(cd "$SAIDA" && pwd)" in "$RAIZ"*) echo "a saída não pode ficar dentro do repositório"; exit 1;; esac

echo "==> código"
# Dono root: extraído como root no servidor, o uid do Windows (197613) não existe
# no LXC e o tar para com "Cannot change ownership".
tar -C "$RAIZ" --owner=0 --group=0 -czf "$SAIDA/codigo.tgz" \
  --exclude=node_modules --exclude=dist --exclude=.next --exclude=.turbo --exclude=.git \
  --exclude=build --exclude=.dart_tool --exclude='./apps/mobile' --exclude='./.env' --exclude='*.log' .
cp "$RAIZ/deploy/servidor/instalar.sh" "$RAIZ/deploy/servidor/senha-do-painel.sh" "$SAIDA/"
sed -i 's/\r$//' "$SAIDA/instalar.sh" "$SAIDA/senha-do-painel.sh"

echo "==> api.env (produção)"
# Linha por linha: tira comentário e espaço do fim (o systemd não tira) e
# troca o que muda no servidor. O resto — chaves de cifra, JWT, pepper, IXC —
# tem de ser IGUAL ao de origem, senão o banco copiado vira ilegível.
node - "$(nativo "$RAIZ/.env")" > "$SAIDA/api.env" <<'EOF'
const fs = require('fs');
const troca = {
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  WS_HOST: '127.0.0.1',
  APP_URL: 'https://api.updown.com.br',
  PUBLIC_WEB_URL: 'https://api.updown.com.br',
  S3_ENDPOINT: 'https://midia.updown.com.br',
  REDIS_URL: 'redis://127.0.0.1:6380',
  GENIEACS_BASE_URL: 'http://127.0.0.1:7557',
  // Painel em app.updown.com.br com login só por senha (decisão de 24/09/2026).
  // Por isso a conta `admin` tem de ter senha própria: ver senha-do-painel.sh.
  STAFF_MFA: 'false',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '25',
};
// O painel chama a API de outra origem: o navegador exige CORS.
const ORIGEM_DO_PAINEL = 'https://app.updown.com.br';
const saida = [];
const vistos = new Set();
for (const bruta of fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/)) {
  const m = bruta.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
  if (!m) continue;
  const [, k] = m;
  let v = m[2];
  if (/^".*"$|^'.*'$/.test(v.trim())) v = v.trim().slice(1, -1);
  else v = v.replace(/\s+#.*$/, '').trim();
  if (k in troca) v = troca[k];
  if (k === 'DATABASE_URL' || k === 'DATABASE_URL_APP') v = v.replace(/@(localhost|127\.0\.0\.1):5432\//, '@127.0.0.1:5433/');
  if (k === 'OTP_DEV_FIXED_CODE') continue;
  if (k === 'CORS_ORIGENS' && !v.split(',').includes(ORIGEM_DO_PAINEL)) v = v ? v + ',' + ORIGEM_DO_PAINEL : ORIGEM_DO_PAINEL;
  vistos.add(k);
  saida.push(`${k}=${v}`);
}
for (const [k, v] of Object.entries(troca)) if (!vistos.has(k)) saida.push(`${k}=${v}`);
if (!vistos.has('CORS_ORIGENS')) saida.push('CORS_ORIGENS=' + ORIGEM_DO_PAINEL);
process.stdout.write(saida.join('\n') + '\n');
EOF
# Sem isto, falha do node acima deixava um api.env vazio pronto para ser enviado.
for k in DATABASE_URL DATABASE_URL_APP JWT_SECRET FIELD_ENCRYPTION_KEY DOC_HASH_PEPPER; do
  grep -q "^$k=." "$SAIDA/api.env" || { rm -f "$SAIDA/api.env"; echo "api.env saiu sem $k — confira o .env"; exit 1; }
done

if [[ "$COM_DADOS" == "--com-dados" ]]; then
  echo "==> banco (pg_dump da base updown: esquema, dados, RLS; os papéis o instalador cria)"
  docker exec updown-postgres pg_dump -U updown -d updown --no-comments | gzip > "$SAIDA/banco.sql.gz"
  echo "==> mídia (volume do MinIO)"
  MSYS_NO_PATHCONV=1 docker run --rm -v updown-app_miniodata:/data -v "$(nativo "$SAIDA")":/out alpine tar -czf /out/midia.tgz -C /data .
fi

ls -la "$SAIDA"
