#!/usr/bin/env bash
#
# Atualiza o noc-portal (https://acs.updown.com.br/painel) no .14: unidade acs-portal,
# código em /opt/acs/portal, usuário acs.
#
#   scp -i ~/.ssh/ianoc_deploy portal.tgz deploy/acs/publicar-portal.sh root@190.111.110.14:/root/
#   ssh -t -i ~/.ssh/ianoc_deploy root@190.111.110.14 'bash /root/publicar-portal.sh'
#
# portal.tgz traz só src/, scripts/ e README.md. Não traz data/: as contas
# (data/users.json) e a auditoria do servidor ficam como estão.
# Faz backup antes; se o build falhar, restaura e o serviço segue na versão anterior.
set -euo pipefail

P=/opt/acs/portal
PACOTE=${1:-/root/portal.tgz}
[[ $EUID -eq 0 ]] || { echo "rode como root"; exit 1; }
[[ -f "$PACOTE" ]] || { echo "falta $PACOTE"; exit 1; }

B=/opt/acs/portal-backup-$(date +%Y%m%d%H%M)
mkdir -p "$B"
tar -C "$P" -czf "$B/codigo-e-build.tgz" src scripts README.md .next
cp -a "$P/data/users.json" "$B/" 2>/dev/null || true
echo "==> backup em $B"

restaurar() {
  echo "==> restaurando a versão anterior"
  rm -rf "$P/.next"
  tar -C "$P" -xzf "$B/codigo-e-build.tgz"
  chown -R acs:acs "$P/src" "$P/scripts" "$P/README.md" "$P/.next"
  systemctl restart acs-portal
}

echo "==> código novo"
tar --no-same-owner -xzf "$PACOTE" -C "$P"
chown -R acs:acs "$P/src" "$P/scripts" "$P/README.md"

echo "==> build (1-2 minutos)"
if ! sudo -u acs -H bash -c "cd $P && NODE_ENV=production npx next build" > /tmp/portal-build.log 2>&1; then
  tail -30 /tmp/portal-build.log
  echo "BUILD FALHOU"
  restaurar
  exit 1
fi
grep -E "Compiled|/painel/usuarios" /tmp/portal-build.log || true

systemctl restart acs-portal
for _ in $(seq 1 30); do curl -fs -o /dev/null http://127.0.0.1:4000/login && break; sleep 1; done
LOGIN=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4000/login)
if [[ "$LOGIN" != 200 ]]; then
  journalctl -u acs-portal -n 30 --no-pager
  echo "portal não respondeu (HTTP $LOGIN)"
  restaurar
  exit 1
fi

printf '\n  acs-portal            %s\n' "$(systemctl is-active acs-portal)"
printf '  /login               HTTP %s\n' "$LOGIN"
printf '  /api/usuarios s/ sessão HTTP %s (esperado 401)\n' \
  "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4000/api/usuarios)"
echo
echo "Pronto: https://acs.updown.com.br/painel/usuarios"
echo "Contas que já existiam entram como Administrador."
