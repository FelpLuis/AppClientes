/**
 * Gateway WebSocket — esqueleto da sessao 1.
 *
 * Nesta sessao ele so sobe, responde ping e prova que o adapter Redis conecta.
 * Autenticacao por JWT, salas por chamado e entrega de mensagem sao da SESSAO 2:
 * abrir canal autenticado antes de existir autenticacao seria porta sem fechadura.
 */
import { createServer } from 'node:http';
import { Redis } from 'ioredis';
import pino from 'pino';
import { WebSocketServer } from 'ws';

const log = pino({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  ...(process.env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { singleLine: true, translateTime: 'HH:MM:ss' } } }
    : {}),
});

const PORTA = Number(process.env.WS_PORT ?? 3001);
const REDIS_URL = process.env.REDIS_URL;
if (!REDIS_URL) {
  log.error('REDIS_URL nao definida. O ws-gw nao sobe sem o adapter.');
  process.exit(1);
}

// Duas conexoes porque, em modo subscribe, o Redis recusa qualquer outro comando.
const assinante = new Redis(REDIS_URL, { lazyConnect: true });
const publicador = new Redis(REDIS_URL, { lazyConnect: true });

const http = createServer((req, res) => {
  if (req.url === '/health') {
    const ok = assinante.status === 'ready' && publicador.status === 'ready';
    res.writeHead(ok ? 200 : 503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: ok ? 'ok' : 'degradado', redis: assinante.status }));
    return;
  }
  res.writeHead(404).end();
});

const wss = new WebSocketServer({ server: http, path: '/ws' });

wss.on('connection', (socket) => {
  log.debug('conexao aberta (ainda sem autenticacao — sessao 2)');
  socket.on('message', (dados) => {
    // Handshake minimo so para provar que o canal esta de pe.
    if (dados.toString() === 'ping') socket.send('pong');
  });
  socket.on('error', (erro) => log.warn({ erro: erro.message }, 'erro no socket'));
});

async function iniciar(): Promise<void> {
  await Promise.all([assinante.connect(), publicador.connect()]);
  await assinante.subscribe('updown:eventos');
  http.listen(PORTA, () => log.info(`ws-gw no ar em ws://localhost:${PORTA}/ws`));
}

iniciar().catch((erro: unknown) => {
  log.error({ erro: erro instanceof Error ? erro.message : erro }, 'ws-gw nao subiu');
  process.exit(1);
});

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sinal, () => {
    wss.close();
    http.close();
    void Promise.all([assinante.quit(), publicador.quit()]).then(() => process.exit(0));
  });
}
