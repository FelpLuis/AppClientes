#!/usr/bin/env bash
#
# Painel web do GenieACS (genieacs-ui) no .14, com contas de acesso e três perfis:
#
#   administrador  tudo, inclusive criar contas e mexer nos perfis
#   edicao         opera as ONUs (tarefas, reboot, parâmetros, tags, presets, arquivos);
#                  não vê contas nem perfis e só lê a configuração do painel
#   visualizacao   só lê. Não manda tarefa, não apaga, não edita nada
#
#   scp -i ~/.ssh/ianoc_deploy deploy/acs/painel.sh root@190.111.110.14:/root/
#   ssh -t -i ~/.ssh/ianoc_deploy root@190.111.110.14 'bash /root/painel.sh'
#
# Pergunta usuário e senha do primeiro administrador (a senha não vai para argv,
# histórico nem log). Idempotente: rodar de novo recria os três perfis como estão
# aqui, mas NÃO troca a senha de conta que já existe nem apaga perfil criado à mão.
#
# A ordem importa. Com a coleção `users` vazia, a rota /init do genieacs-ui deixa
# QUALQUER UM criar admin/admin. Por isso as contas nascem antes de o painel subir,
# e o Caddy só publica o painel depois de ele responder no loopback.
set -euo pipefail

ACS=/opt/acs/genieacs
ETC=/etc/acs
PORTA=3100                 # a 3000 é da updown-api
# Nome próprio: https://acs.updown.com.br já é do noc-portal (painel do NOC em Next.js),
# e o http:// desse nome é o /tr069 das ONUs. Precisa de registro A na HostGator.
PAINEL_HOST=${PAINEL_HOST:-painel-acs.updown.com.br}
MARCA="# Painel web do GenieACS"
log() { printf '\n==> %s\n' "$*"; }

[[ $EUID -eq 0 ]] || { echo "rode como root"; exit 1; }
[[ -f "$ACS/dist/bin/genieacs-ui" ]] || { echo "falta $ACS/dist/bin/genieacs-ui (build do GenieACS)"; exit 1; }
[[ -f /etc/systemd/system/acs-nbi.service ]] || { echo "falta acs-nbi.service para servir de molde"; exit 1; }
[[ -f "$ETC/acs.env" ]] || { echo "falta $ETC/acs.env"; exit 1; }
if ss -tln | awk '{print $4}' | grep -qE "[:.]$PORTA\$" && ! systemctl is-active -q acs-ui; then
  echo "porta $PORTA ocupada por outro serviço"; exit 1
fi

log "perfis e primeira conta de administrador"
read -rp "  usuário do administrador [admin]: " ADMIN_USUARIO
ADMIN_USUARIO=${ADMIN_USUARIO:-admin}
while :; do
  read -rsp "  senha (mínimo 10 caracteres; em branco mantém a atual, se a conta já existir): " ADMIN_SENHA; echo
  [[ -z "$ADMIN_SENHA" || ${#ADMIN_SENHA} -ge 10 ]] && break
  echo "  curta demais"
done
if [[ -n "$ADMIN_SENHA" ]]; then
  read -rsp "  repita a senha: " CONFERE; echo
  [[ "$ADMIN_SENHA" == "$CONFERE" ]] || { echo "  as senhas não conferem"; exit 1; }
fi

# Mesmo hash do GenieACS (lib/auth.ts): pbkdf2-sha512, 10000 voltas, 128 bytes,
# sal de 64 bytes em hex. Driver do Mongo e URL de conexão são os do próprio ACS.
set -a; . "$ETC/acs.env"; set +a
ADMIN_USUARIO="$ADMIN_USUARIO" ADMIN_SENHA="$ADMIN_SENHA" ACS="$ACS" node - <<'JS'
const { MongoClient } = require(require.resolve('mongodb', { paths: [process.env.ACS] }));
const crypto = require('node:crypto');

const RECURSOS = ['devices', 'faults', 'files', 'presets', 'provisions', 'virtualParameters',
                  'views', 'config', 'permissions', 'users', 'uploads'];
// 1 = contar, 2 = ler, 3 = escrever. O GenieACS testa `access >= pedido`, então
// 3 inclui ler. Recurso ausente = sem acesso nenhum (o menu Admin some).
const PERFIS = {
  administrador: Object.fromEntries(RECURSOS.map((r) => [r, 3])),
  edicao: {
    devices: 3, faults: 3, files: 3, presets: 3, provisions: 3, virtualParameters: 3, uploads: 3,
    views: 2, config: 2,
  },
  visualizacao: {
    devices: 2, faults: 2, files: 2, presets: 2, provisions: 2, virtualParameters: 2,
    views: 2, config: 2,
  },
};

(async () => {
  const url = process.env.GENIEACS_MONGODB_CONNECTION_URL || 'mongodb://127.0.0.1/genieacs';
  const cliente = await MongoClient.connect(url);
  try {
    const db = cliente.db();
    const perm = db.collection('permissions');
    for (const [papel, recursos] of Object.entries(PERFIS)) {
      // Refaz o perfil inteiro: um recurso tirado daqui não pode sobrar no banco.
      await perm.deleteMany({ role: papel });
      await perm.insertMany(Object.entries(recursos).map(([resource, access]) => ({
        _id: `${papel}:${resource}:${access}`, role: papel, resource, access,
        filter: 'true', validate: 'true',
      })));
      console.log(`  perfil ${papel}: ${Object.keys(recursos).length} recursos`);
    }

    const usuarios = db.collection('users');
    const nome = process.env.ADMIN_USUARIO;
    const senha = process.env.ADMIN_SENHA;
    const existe = await usuarios.findOne({ _id: nome });
    if (!existe && !senha) throw new Error(`a conta ${nome} não existe: informe uma senha`);
    const doc = { roles: 'administrador' };
    if (senha) {
      doc.salt = crypto.randomBytes(64).toString('hex');
      doc.password = crypto.pbkdf2Sync(senha, doc.salt, 10000, 128, 'sha512').toString('hex');
    }
    await usuarios.updateOne({ _id: nome }, { $set: doc }, { upsert: true });
    console.log(`  conta ${nome}: ${existe ? 'atualizada' : 'criada'} (perfil administrador)`);

    // O admin/admin do assistente de instalação não pode sobreviver a isto.
    if (nome !== 'admin') {
      const r = await usuarios.deleteOne({ _id: 'admin', roles: 'admin' });
      if (r.deletedCount) console.log('  conta padrão admin (perfil admin) removida');
    }

    // Força cwmp/nbi/ui a recarregarem permissões e contas agora, não no próximo ciclo.
    await db.collection('cache').deleteMany({ _id: { $in: ['ui-local-cache-hash', 'cwmp-local-cache-hash'] } });
  } finally {
    await cliente.close();
  }
})().catch((e) => { console.error('  falhou:', e.message); process.exit(1); });
JS
unset ADMIN_SENHA CONFERE

log "serviço acs-ui (127.0.0.1:$PORTA)"
if [[ ! -f "$ETC/acs-ui.env" ]]; then
  umask 077
  cat > "$ETC/acs-ui.env" <<EOF
GENIEACS_UI_PORT=$PORTA
GENIEACS_UI_INTERFACE=127.0.0.1
GENIEACS_UI_JWT_SECRET=$(openssl rand -hex 48)
EOF
  umask 022
fi
chown root:acs "$ETC/acs-ui.env"; chmod 640 "$ETC/acs-ui.env"

# Mesmo usuário, ambiente e endurecimento do acs-nbi; só troca o binário e soma o
# env do painel (que vem depois, então a porta dele vence).
sed -e 's#genieacs-nbi#genieacs-ui#g' \
    -e 's#^Description=.*#Description=GenieACS - painel web (so localhost, publicado pelo Caddy)#' \
    -e "\#^EnvironmentFile=$ETC/acs.env#a EnvironmentFile=$ETC/acs-ui.env" \
    /etc/systemd/system/acs-nbi.service > /etc/systemd/system/acs-ui.service
grep -q "acs-ui.env" /etc/systemd/system/acs-ui.service \
  || { echo "o acs-nbi.service não usa EnvironmentFile=$ETC/acs.env; ajuste o acs-ui.service à mão"; exit 1; }
systemctl daemon-reload
systemctl enable acs-ui >/dev/null 2>&1
systemctl restart acs-ui

for _ in $(seq 1 30); do curl -fs -o /dev/null "http://127.0.0.1:$PORTA/health" && break; sleep 1; done
CODIGO=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORTA/health")
[[ "$CODIGO" == 200 ]] || { journalctl -u acs-ui -n 30 --no-pager; echo "painel não respondeu (HTTP $CODIGO)"; exit 1; }
echo "  painel local: HTTP $CODIGO"

log "Caddy: https://$PAINEL_HOST"
if ! grep -q "^https://$PAINEL_HOST {" /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.antes-do-painel.$(date +%Y%m%d%H%M)"
  # Tira bloco que uma versão anterior deste script tenha escrito com outro nome
  # (a primeira publicou em acs.updown.com.br, que é do noc-portal). Só mexe no
  # que começa pela marca, até a primeira linha "}" depois dela.
  awk -v m="$MARCA" 'index($0, m) == 1 {pula=1} !pula {print} pula && $0 == "}" {pula=0}' \
    /etc/caddy/Caddyfile > /etc/caddy/Caddyfile.novo
  cat /etc/caddy/Caddyfile.novo > /etc/caddy/Caddyfile && rm -f /etc/caddy/Caddyfile.novo
  cat >> /etc/caddy/Caddyfile <<EOF

$MARCA. Só https; login e perfis são do próprio genieacs-ui.
https://$PAINEL_HOST {
  encode zstd gzip
  header {
    Strict-Transport-Security "max-age=31536000"
    X-Frame-Options DENY
    X-Content-Type-Options nosniff
    Referrer-Policy no-referrer
  }
  reverse_proxy 127.0.0.1:$PORTA
}
EOF
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 \
    || { cp "$(ls -t /etc/caddy/Caddyfile.antes-do-painel.* | head -1)" /etc/caddy/Caddyfile; echo "Caddyfile inválido: restaurado"; exit 1; }
  systemctl reload caddy
fi

sleep 3
printf '\n  acs-ui  %s\n' "$(systemctl is-active acs-ui)"
printf '  público HTTP %s\n' "$(curl -s -o /dev/null -w '%{http_code}' "https://$PAINEL_HOST/health" || true)"
echo
echo "Pronto: https://$PAINEL_HOST"
echo "(o certificado só sai depois que o registro A de $PAINEL_HOST apontar para este servidor)"
echo "No primeiro login o painel oferece o assistente de telas (filtros, página do aparelho,"
echo "índice, visão geral). Marque essas quatro; 'users' e 'presets' já vêm desmarcados."
