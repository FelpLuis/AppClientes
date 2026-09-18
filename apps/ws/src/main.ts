/**
 * Gateway WebSocket.
 *
 * Nao tem banco e nao tem regra de negocio: recebe eventos da API pelo Redis e
 * entrega a quem tem direito. A autorizacao vem no envelope (`para.customerId`), e o
 * socket so recebe o que bate com a identidade do proprio JWT.
 *
 * Escala horizontal: qualquer instancia atende qualquer cliente, porque todas
 * assinam o mesmo canal do Redis.
 */
import { createServer } from 'node:http';
import { CANAL_EVENTOS, comandoWs, envelopeDeEvento } from '@updown/contracts';
import type { EventoWs } from '@updown/contracts';
import { Redis } from 'ioredis';
import pino from 'pino';
import { WebSocketServer, type WebSocket } from 'ws';
import { identificar } from './autenticacao';
import { Salas, type Conexao } from './salas';
import type { Identidade } from './autenticacao';

const log = pino({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  ...(process.env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { singleLine: true, translateTime: 'HH:MM:ss' } } }
    : {}),
});

const PORTA = Number(process.env.WS_PORT ?? 3001);
const REDIS_URL = process.env.REDIS_URL;
const JWT_SECRET = process.env.JWT_SECRET;
const INTERVALO_DO_PING_MS = 30_000;

if (!REDIS_URL || !JWT_SECRET) {
  log.error('REDIS_URL e JWT_SECRET sao obrigatorios. O ws-gw nao sobe sem eles.');
  process.exit(1);
}

// Duas conexoes: em modo subscribe o Redis recusa qualquer outro comando.
const assinante = new Redis(REDIS_URL, { lazyConnect: true });
const publicador = new Redis(REDIS_URL, { lazyConnect: true });
const salas = new Salas();

const http = createServer((req, res) => {
  if (req.url === '/health') {
    const ok = assinante.status === 'ready';
    res.writeHead(ok ? 200 : 503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: ok ? 'ok' : 'degradado', conexoes: salas.totalDeConexoes }));
    return;
  }
  res.writeHead(404).end();
});

const wss = new WebSocketServer({
  noServer: true,
  // O navegador so consegue mandar o token como subprotocolo; ecoamos 'bearer'
  // para o handshake fechar. Clientes nativos usam o header Authorization.
  handleProtocols: (oferecidos) => (oferecidos.has('bearer') ? 'bearer' : false),
});

// Autentica no UPGRADE: conexao sem token valido nunca chega a virar WebSocket.
http.on('upgrade', (req, socket, cabeca) => {
  if (!req.url?.startsWith('/ws')) {
    socket.destroy();
    return;
  }
  const identidade = identificar(req, JWT_SECRET);
  if (!identidade) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, cabeca, (ws) => {
    wss.emit('connection', ws, req, identidade);
  });
});

wss.on('connection', (socket: WebSocket, _req: unknown, identidade: Identidade) => {
  abrir(socket, identidade);
});

function enviar(socket: WebSocket, dados: unknown): void {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(dados));
}

function abrir(socket: WebSocket, identidade: Conexao['identidade']): void {
  const conexao: Conexao = { socket, identidade, salas: new Set(), vivo: true };
  salas.entrar(conexao);
  log.debug({ cliente: identidade.customerId }, 'socket autenticado');
  enviar(socket, { tipo: 'conectado', appInstallId: identidade.appInstallId });

  socket.on('pong', () => {
    conexao.vivo = true;
  });

  socket.on('message', (bruto) => {
    let comando;
    try {
      comando = comandoWs.parse(JSON.parse(bruto.toString()));
    } catch {
      enviar(socket, { tipo: 'erro', mensagem: 'Comando nao reconhecido.' });
      return;
    }

    switch (comando.tipo) {
      case 'assinar':
        conexao.salas.add(comando.chamadoId);
        void anunciarPresenca(conexao, comando.chamadoId, true);
        break;
      case 'desassinar':
        conexao.salas.delete(comando.chamadoId);
        void anunciarPresenca(conexao, comando.chamadoId, false);
        break;
      case 'digitando':
        void publicarDoCliente(conexao, {
          tipo: 'digitando',
          chamadoId: comando.chamadoId,
          quem: 'customer',
          ativo: comando.ativo,
        });
        break;
      case 'ler':
        // A marcacao de leitura de verdade e no POST da API (precisa de transacao e
        // auditoria). Aqui so retransmitimos o aviso para o outro lado ver na hora.
        void publicarDoCliente(conexao, {
          tipo: 'mensagem.lida',
          chamadoId: comando.chamadoId,
          mensagemIds: comando.mensagemIds,
          lidaEm: new Date().toISOString(),
        });
        break;
      case 'ping':
        enviar(socket, { tipo: 'pong' });
        break;
    }
  });

  socket.on('close', () => {
    for (const chamadoId of conexao.salas) void anunciarPresenca(conexao, chamadoId, false);
    salas.sair(conexao);
  });
  socket.on('error', (erro) => log.warn({ erro: erro.message }, 'erro no socket'));
}

/**
 * Reemite no Redis um evento originado no socket (digitando, leitura otimista).
 * Vai com o customerId da PROPRIA identidade do socket — o cliente nao escolhe em
 * nome de quem publica.
 */
async function publicarDoCliente(conexao: Conexao, evento: EventoWs): Promise<void> {
  await publicador.publish(
    CANAL_EVENTOS,
    JSON.stringify({
      para: { customerId: conexao.identidade.customerId, atendentes: true },
      evento,
    }),
  );
}

async function anunciarPresenca(
  conexao: Conexao,
  chamadoId: string,
  online: boolean,
): Promise<void> {
  await publicarDoCliente(conexao, {
    tipo: 'presenca',
    chamadoId,
    quem: 'customer',
    online,
  });
}

/** Entrega o que chega do Redis a quem tem direito. */
function distribuir(bruto: string): void {
  const analise = envelopeDeEvento.safeParse(JSON.parse(bruto));
  if (!analise.success) {
    log.warn('envelope invalido no canal de eventos; descartado');
    return;
  }
  const { para, evento } = analise.data;
  const chamadoId = 'chamadoId' in evento ? evento.chamadoId : null;
  if (!chamadoId) return;

  for (const destino of salas.destinatarios(para.customerId, chamadoId)) {
    enviar(destino.socket, evento);
  }
}

/**
 * Derruba socket morto. Sem isto, celular que perde a rede sem fechar a conexao fica
 * ocupando memoria e recebendo mensagem que ninguem le — e a presenca mente.
 */
const vigia = setInterval(() => {
  for (const conexao of salas.todas()) {
    if (!conexao.vivo) {
      conexao.socket.terminate();
      salas.sair(conexao);
      continue;
    }
    conexao.vivo = false;
    conexao.socket.ping();
  }
}, INTERVALO_DO_PING_MS);

async function iniciar(): Promise<void> {
  await Promise.all([assinante.connect(), publicador.connect()]);
  await assinante.subscribe(CANAL_EVENTOS);
  assinante.on('message', (_canal, mensagem) => {
    try {
      distribuir(mensagem);
    } catch (erro) {
      log.warn({ erro: erro instanceof Error ? erro.message : erro }, 'falha ao distribuir evento');
    }
  });
  http.listen(PORTA, () => log.info(`ws-gw no ar em ws://localhost:${PORTA}/ws`));
}

iniciar().catch((erro: unknown) => {
  log.error({ erro: erro instanceof Error ? erro.message : erro }, 'ws-gw nao subiu');
  process.exit(1);
});

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sinal, () => {
    clearInterval(vigia);
    wss.close();
    http.close();
    void Promise.all([assinante.quit(), publicador.quit()]).then(() => process.exit(0));
  });
}
