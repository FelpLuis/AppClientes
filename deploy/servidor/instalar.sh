#!/usr/bin/env bash
#
# Sobe a API e o ws-gw do app do assinante no servidor, ao lado do GenieACS.
#
#   bash instalar.sh            (como root, dentro da pasta com os arquivos abaixo)
#
# Espera, na mesma pasta:
#   codigo.tgz   o monorepo, sem node_modules
#   api.env      ambiente de produção (segredos — nunca no git)
#   banco.sql.gz pg_dump do banco updown (sem papéis) (opcional; só na 1ª vez)
#   midia.tgz    conteúdo do volume do MinIO      (opcional; só na 1ª vez)
#
# Idempotente. Não restaura banco nem mídia por cima de dado que já exista.
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP=/opt/updown/app
ETC=/etc/updown
API_HOST=api.updown.com.br
MIDIA_HOST=midia.updown.com.br
ADMIN_HOST=app.updown.com.br
log() { printf '\n==> %s\n' "$*"; }

[[ $EUID -eq 0 ]] || { echo "rode como root"; exit 1; }
for f in codigo.tgz api.env; do [[ -f "$AQUI/$f" ]] || { echo "falta $AQUI/$f"; exit 1; }; done
# api.env vazio ou truncado derruba a produção: o install abaixo grava por cima do
# que está funcionando. Aconteceu em 28/09/2026 com um empacotamento que falhou.
for k in DATABASE_URL DATABASE_URL_APP JWT_SECRET FIELD_ENCRYPTION_KEY DOC_HASH_PEPPER; do
  grep -q "^$k=." "$AQUI/api.env" || { echo "api.env sem $k — pacote incompleto, nada foi alterado"; exit 1; }
done

log "usuário, pastas e ambiente"
id -u updown >/dev/null 2>&1 || useradd --system --home /opt/updown --shell /usr/sbin/nologin updown
mkdir -p "$APP" "$ETC" /var/log/updown
# A ponte com o chat do NOC é configurada só aqui no servidor: o segredo não passa
# pelo PC de quem empacota. Pacote sem NOC_URL/NOC_SEGREDO herda os do api.env atual,
# senão cada deploy desligaria a ponte sem avisar. O mesmo vale para a credencial do
# Firebase (notificação no celular): o JSON mora só em /etc/updown.
if [[ -f "$ETC/api.env" ]]; then
  for k in NOC_URL NOC_SEGREDO FCM_CREDENCIAL OPA_CHAVE_ENTRADA OPA_URL OPA_WEBCHAT_CANAL \
           OPA_WEBCHAT_SEGURANCA OPA_WEBCHAT_TOKEN OPA_TOKEN; do
    if ! grep -q "^$k=." "$AQUI/api.env" && grep -q "^$k=." "$ETC/api.env"; then
      sed -i "/^$k=/d" "$AQUI/api.env"
      grep "^$k=" "$ETC/api.env" >> "$AQUI/api.env"
    fi
  done
fi
install -m 640 -o root -g updown "$AQUI/api.env" "$ETC/api.env"
chown updown:updown /opt/updown /var/log/updown

# Sem Docker: o servidor é um LXC não privilegiado no Proxmox, e o runc não
# consegue ajustar net.ipv4.ip_unprivileged_port_start dentro dele. Tudo nativo.
set -a; . "$ETC/api.env"; set +a
export DEBIAN_FRONTEND=noninteractive

log "Postgres 16 + pgvector, cluster próprio na 5433 (o 18 da 5432 fica intocado)"
if ! dpkg -s postgresql-16 >/dev/null 2>&1; then
  # Sem isto o pacote cria e sobe um cluster "16 main" que ninguém usa.
  sed -i 's/^#\? *create_main_cluster.*/create_main_cluster = false/' /etc/postgresql-common/createcluster.conf
  apt-get install -y -qq postgresql-16 postgresql-16-pgvector >/dev/null
fi
if ! pg_lsclusters -h | awk '{print $1, $2}' | grep -q '^16 updown$'; then
  pg_createcluster 16 updown --port 5433 --locale C.UTF-8 --encoding UTF8 -- --locale-provider=icu --icu-locale=pt-BR >/dev/null
  sed -i "s/^#\?listen_addresses.*/listen_addresses = '127.0.0.1'/" /etc/postgresql/16/updown/postgresql.conf
  cat >> /etc/postgresql/16/updown/postgresql.conf <<'PG'
max_connections = 200
shared_buffers = 512MB
log_min_duration_statement = 500
PG
fi
systemctl enable --now postgresql@16-updown >/dev/null 2>&1
for _ in $(seq 1 30); do pg_isready -h 127.0.0.1 -p 5433 >/dev/null 2>&1 && break; sleep 1; done

PSQL="sudo -u postgres psql -p 5433 -v ON_ERROR_STOP=1 -qtA"
# Os papéis são os mesmos do desenvolvimento: updown (dono, faz migration) e
# updown_app (a API, sujeita à RLS). Senhas vêm do api.env.
$PSQL -c "do \$\$ begin
  if not exists (select from pg_roles where rolname='updown') then create role updown login superuser; end if;
  if not exists (select from pg_roles where rolname='updown_app') then create role updown_app login; end if;
end \$\$;"
$PSQL -c "alter role updown password '$POSTGRES_PASSWORD'"
$PSQL -c "alter role updown_app password '$APP_DB_PASSWORD'"

TEM_BANCO=$($PSQL -c "select 1 from pg_database where datname='updown'")
if [[ -z "$TEM_BANCO" ]]; then
  $PSQL -c "create database updown owner updown template template0 locale_provider icu icu_locale 'pt-BR' locale 'C.UTF-8' encoding 'UTF8'"
  if [[ -f "$AQUI/banco.sql.gz" ]]; then
    log "restaurando o banco (esquema, dados, RLS)"
    gunzip -c "$AQUI/banco.sql.gz" | sudo -u postgres psql -p 5433 -q -d updown -v ON_ERROR_STOP=1 >/dev/null
    echo "  contratos restaurados: $($PSQL -d updown -c 'select count(*) from contracts')"
  fi
else
  log "banco updown já existe - mantido como está"
fi

log "Redis 7 na 6380"
if ! command -v redis-server >/dev/null || ! redis-server --version | grep -q 'v=7'; then
  curl -fsSL https://packages.redis.io/gpg | gpg --dearmor --yes -o /usr/share/keyrings/redis-archive-keyring.gpg
  echo "deb [signed-by=/usr/share/keyrings/redis-archive-keyring.gpg] https://packages.redis.io/deb $(lsb_release -cs) main" > /etc/apt/sources.list.d/redis.list
  apt-get update -qq && apt-get install -y -qq redis-server >/dev/null
fi
sed -i -e 's/^port .*/port 6380/' -e 's/^bind .*/bind 127.0.0.1 -::1/'   -e 's/^appendonly .*/appendonly yes/' -e 's/^# *maxmemory <bytes>/maxmemory 512mb/'   -e 's/^# *maxmemory-policy .*/maxmemory-policy noeviction/' /etc/redis/redis.conf
systemctl enable redis-server >/dev/null 2>&1; systemctl restart redis-server
redis-cli -p 6380 ping

log "MinIO na 9100"
if [[ ! -x /usr/local/bin/minio ]]; then
  # dl.min.io parou de servir o binário (410). A imagem continua no quay.io, e o
  # Docker deste LXC baixa e cria contêiner — só não consegue RODAR. Então o
  # binário sai da imagem sem executar nada. Mesma versão do desenvolvimento.
  IMG=quay.io/minio/minio:RELEASE.2025-09-07T16-13-09Z
  docker pull -q "$IMG" >/dev/null
  CID=$(docker create "$IMG")
  docker cp "$CID:/usr/bin/minio" /usr/local/bin/minio
  docker rm "$CID" >/dev/null
  chmod +x /usr/local/bin/minio
fi
/usr/local/bin/minio --version | head -1
id -u minio >/dev/null 2>&1 || useradd --system --home /var/lib/minio --shell /usr/sbin/nologin minio
mkdir -p /var/lib/minio
if [[ -f "$AQUI/midia.tgz" && -z "$(ls -A /var/lib/minio)" ]]; then
  log "restaurando a mídia"
  tar --no-same-owner -xzf "$AQUI/midia.tgz" -C /var/lib/minio
fi
chown -R minio:minio /var/lib/minio
cat > /etc/default/minio <<MINIO
MINIO_ROOT_USER=$MINIO_ROOT_USER
MINIO_ROOT_PASSWORD=$MINIO_ROOT_PASSWORD
MINIO
chmod 600 /etc/default/minio
cat > /etc/systemd/system/minio.service <<'MINIO'
[Unit]
Description=MinIO (mídia do app UpDown)
After=network-online.target
[Service]
User=minio
Group=minio
EnvironmentFile=/etc/default/minio
ExecStart=/usr/local/bin/minio server /var/lib/minio --address 127.0.0.1:9100 --console-address 127.0.0.1:9101
Restart=always
RestartSec=5
LimitNOFILE=65536
[Install]
WantedBy=multi-user.target
MINIO
systemctl daemon-reload
systemctl enable --now minio >/dev/null 2>&1
for _ in $(seq 1 30); do curl -fs http://127.0.0.1:9100/minio/health/live >/dev/null && break; sleep 1; done

log "código"
command -v pnpm >/dev/null || npm install -g pnpm@9.15.9 >/dev/null
TMP=$(mktemp -d)
tar --no-same-owner -xzf "$AQUI/codigo.tgz" -C "$TMP"
# dist/ e .next/ ficam de fora do --delete: o pacote não traz build, e apagá-los
# aqui deixava a produção sem nada para subir se o build abaixo falhasse (aconteceu em
# 28/09/2026 — os processos seguiram no ar só pelo que tinham em memória). Build que
# passa sobrescreve os dois.
rsync -a --delete --exclude node_modules --exclude .env --exclude dist --exclude .next \
  "$TMP/" "$APP/" 2>/dev/null \
  || { rm -rf "$APP"; mkdir -p "$APP"; cp -a "$TMP/." "$APP/"; }
rm -rf "$TMP"
chown -R updown:updown "$APP"

log "dependências e build (alguns minutos)"
sudo -u updown -H bash -c "cd $APP && CI=1 pnpm install --frozen-lockfile --config.confirmModulesPurge=false \
  && pnpm --filter @updown/db run generate \
  && pnpm --filter @updown/contracts --filter @updown/db --filter @updown/api --filter @updown/ws run build \
  && NEXT_PUBLIC_API_URL=https://$API_HOST pnpm --filter @updown/admin run build" \
  > /var/log/updown/build.log 2>&1 || { tail -40 /var/log/updown/build.log; exit 1; }

# Migrations pendentes ANTES de reiniciar: a API nova já consulta as colunas novas.
# O runner registra o que aplicou em `_migrations` e para se um arquivo aplicado
# mudou — rodar de novo sem nada pendente não faz nada.
log "migrations"
sudo -u updown -H bash -c "set -a; . $ETC/api.env; set +a; cd $APP/packages/db && npx tsx src/migrate.ts" \
  2>&1 | tee -a /var/log/updown/build.log

log "serviços"
for s in api ws; do
  cat > /etc/systemd/system/updown-$s.service <<EOF
[Unit]
Description=App do assinante UpDown - $s
After=network-online.target postgresql@16-updown.service redis-server.service minio.service
Wants=network-online.target

[Service]
Type=simple
User=updown
Group=updown
WorkingDirectory=$APP/apps/$s
EnvironmentFile=$ETC/api.env
ExecStart=/usr/bin/node dist/main.js
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectHome=true

[Install]
WantedBy=multi-user.target
EOF
done
# Painel do administrador (Next.js). A URL da API vai embutida no build acima.
cat > /etc/systemd/system/updown-admin.service <<EOF
[Unit]
Description=App do assinante UpDown - painel do administrador
After=network-online.target updown-api.service

[Service]
Type=simple
User=updown
Group=updown
WorkingDirectory=$APP/apps/admin
Environment=NODE_ENV=production
ExecStart=$APP/apps/admin/node_modules/.bin/next start -H 127.0.0.1 -p 3002
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectHome=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable updown-api updown-ws updown-admin >/dev/null 2>&1
systemctl restart updown-api updown-ws updown-admin

log "Caddy ($API_HOST e $MIDIA_HOST, HTTPS automático)"
if ! grep -q "^$API_HOST" /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.antes-da-api.$(date +%Y%m%d%H%M)"
  cat >> /etc/caddy/Caddyfile <<EOF

# App do assinante: API REST e WebSocket no mesmo nome.
$API_HOST {
  encode zstd gzip
  handle /ws* {
    reverse_proxy 127.0.0.1:3001
  }
  handle {
    reverse_proxy 127.0.0.1:3000
  }
}

# Mídia do chat (MinIO). As URLs são pré-assinadas com este host, então o
# cabeçalho Host tem de chegar intacto - é o padrão do reverse_proxy.
$MIDIA_HOST {
  request_body {
    max_size 110MB
  }
  reverse_proxy 127.0.0.1:9100
}
EOF
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 \
    || { cp "$(ls -t /etc/caddy/Caddyfile.antes-da-api.* | head -1)" /etc/caddy/Caddyfile; echo "Caddyfile inválido: restaurado"; exit 1; }
  systemctl reload caddy
fi

log "Caddy ($ADMIN_HOST e upload de vídeo até 2 GB)"
if ! grep -q "^$ADMIN_HOST" /etc/caddy/Caddyfile || grep -q 'max_size 110MB' /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.antes-do-painel.$(date +%Y%m%d%H%M)"
  # O MP4 vai do navegador direto para o MinIO, por URL assinada.
  sed -i 's/max_size 110MB/max_size 2100MB/' /etc/caddy/Caddyfile
  grep -q "^$ADMIN_HOST" /etc/caddy/Caddyfile || cat >> /etc/caddy/Caddyfile <<EOF

# Painel do administrador do app: vídeos, clube, indicações e sorteios.
$ADMIN_HOST {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3002
}
EOF
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 \
    || { cp "$(ls -t /etc/caddy/Caddyfile.antes-do-painel.* | head -1)" /etc/caddy/Caddyfile; echo "Caddyfile inválido: restaurado"; exit 1; }
  systemctl reload caddy
fi

sleep 8
printf '\n  updown-api    %s\n  updown-ws     %s\n  updown-admin  %s\n' \
  "$(systemctl is-active updown-api)" "$(systemctl is-active updown-ws)" "$(systemctl is-active updown-admin)"
printf '  painel local HTTP %s\n' "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3002/entrar)"
printf '  api  local   HTTP %s\n' "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/health)"
printf '  ws   local   HTTP %s\n' "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/health)"
ss -tlnp | grep -E ':(3000|3001|5433|6380|9100|9101) ' | awk '{print "  escuta", $4}'
echo
echo "Pronto: https://$API_HOST  e  https://$ADMIN_HOST"
echo "Login do painel só por senha: troque a do admin com  bash $AQUI/senha-do-painel.sh admin"
