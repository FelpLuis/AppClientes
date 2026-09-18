#!/usr/bin/env bash
# Rebuild + restart do ws-gw em porta limpa.
set -e
cd "$(dirname "$0")/.."
export PATH="$PATH:/c/Users/Luis/AppData/Roaming/npm"
for pid in $(netstat -ano 2>/dev/null | grep LISTENING | grep ":3001 " | awk '{print $5}' | sort -u); do
  taskkill //F //PID "$pid" >/dev/null 2>&1 || true
done
pnpm --filter @updown/ws run build >/tmp/build-ws.log 2>&1 || { tail -30 /tmp/build-ws.log; exit 1; }
(pnpm --filter @updown/ws exec dotenv -e ../../.env -- node dist/main.js >/tmp/ws.log 2>&1 &)
for _ in $(seq 1 30); do
  c=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/health 2>/dev/null || echo 000)
  [ "$c" = "200" ] && { echo "ws-gw no ar (HTTP 200)"; exit 0; }
  sleep 1
done
echo "ws-gw nao subiu:"; tail -25 /tmp/ws.log; exit 1
