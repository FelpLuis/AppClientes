#!/usr/bin/env bash
# Rebuild + restart da API em porta limpa. Sem isto e facil testar contra o processo
# antigo e achar que o codigo novo esta no ar.
set -e
cd "$(dirname "$0")/.."
export PATH="$PATH:/c/Users/Luis/AppData/Roaming/npm"
for p in "${@:-3000}"; do
  for pid in $(netstat -ano 2>/dev/null | grep LISTENING | grep ":$p " | awk '{print $5}' | sort -u); do
    taskkill //F //PID "$pid" >/dev/null 2>&1 || true
  done
done
pnpm --filter @updown/api run build >/tmp/build.log 2>&1 || { tail -30 /tmp/build.log; exit 1; }
(pnpm --filter @updown/api exec dotenv -e ../../.env -- node dist/main.js >/tmp/api.log 2>&1 &)
for _ in $(seq 1 40); do
  c=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/health 2>/dev/null || echo 000)
  [ "$c" = "200" ] && { echo "api no ar (HTTP 200)"; exit 0; }
  sleep 1
done
echo "API nao subiu:"; tail -25 /tmp/api.log; exit 1
