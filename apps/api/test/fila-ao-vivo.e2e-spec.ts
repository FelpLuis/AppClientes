/**
 * Chat do app ligado à fila do console, em tempo real (28/09/2026).
 *
 * Contra o Postgres e o Redis do docker-compose e o ws-gw NO AR (`bash
 * scripts/ws-dev.sh`), como o e2e da sessão 2. Nada de mock de banco (CLAUDE.md).
 *
 * O que estes testes protegem:
 *
 *   - a conversa aberta pelo app chega ao socket do console na hora, sem consulta;
 *   - o socket respeita o departamento do papel — o mesmo recorte da fila (§6.2);
 *   - a mensagem do cliente chega ao console, e a resposta do atendente chega ao app;
 *   - encerrar pelo console avisa o app;
 *   - conta de atendente revogada não abre socket.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { AtendenteAuthService } from '../src/atendente/atendente-auth.service';
import { OutboxRelay } from '../src/workers/outbox.relay';
import {
  clientesDoSeed,
  comToken,
  entrar,
  limparLimites,
  subirApi,
  type SessaoDeTeste,
} from './ajuda';

const URL_WS = process.env.WS_URL ?? 'ws://localhost:3001/ws';
const SENHA = 'senha-de-teste-123';

let app: INestApplication;
let db: PrismaClient;
let cliente: SessaoDeTeste;
const contas: string[] = [];
const sockets: WebSocket[] = [];

type Evento = { tipo: string; chamadoId?: string; status?: string; mensagem?: { texto: string | null; remetente: string } };

/** Socket que guarda tudo o que recebe, para o teste perguntar depois. */
interface Ouvinte {
  socket: WebSocket;
  eventos: Evento[];
  esperar(filtro: (e: Evento) => boolean, ms?: number): Promise<Evento>;
}

function ouvir(token: string): Promise<Ouvinte> {
  return new Promise((resolve, reject) => {
    // Como o navegador faz: token no subprotocolo, nunca na URL.
    const socket = new WebSocket(URL_WS, ['bearer', token]);
    sockets.push(socket);
    const eventos: Evento[] = [];
    const esperando: { filtro: (e: Evento) => boolean; ok: (e: Evento) => void }[] = [];

    socket.on('message', (bruto) => {
      const e = JSON.parse(bruto.toString()) as Evento;
      eventos.push(e);
      for (const w of [...esperando]) {
        if (w.filtro(e)) {
          esperando.splice(esperando.indexOf(w), 1);
          w.ok(e);
        }
      }
      if (e.tipo === 'conectado') {
        resolve({
          socket,
          eventos,
          esperar: (filtro, ms = 5000) =>
            new Promise((ok, falha) => {
              const ja = eventos.find(filtro);
              if (ja) return ok(ja);
              const t = setTimeout(() => falha(new Error('evento nao chegou')), ms);
              esperando.push({ filtro, ok: (x) => (clearTimeout(t), ok(x)) });
            }),
        });
      }
    });
    socket.on('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    socket.on('error', reject);
  });
}

async function atendente(papel: string): Promise<{ id: string; token: string }> {
  const role = await db.role.findUniqueOrThrow({ where: { key: papel } });
  const email = `fila-ao-vivo-${papel}-${randomUUID().slice(0, 8)}@updown.net.br`;
  const conta = await db.staffUser.create({
    data: {
      roleId: role.id,
      email,
      name: `Atendente de teste (${papel})`,
      passwordHash: await AtendenteAuthService.gerarHash(SENHA),
    },
  });
  contas.push(conta.id);
  await limparLimites(process.env.REDIS_URL!);
  const r = await request(app.getHttpServer())
    .post('/staff/login')
    .send({ email, senha: SENHA })
    .expect(201);
  return { id: conta.id, token: r.body.accessToken as string };
}

async function abrir(canal: string, texto: string): Promise<string> {
  const r = await request(app.getHttpServer())
    .post('/tickets')
    .set(comToken(cliente))
    .set('idempotency-key', `e2e-${randomUUID()}`)
    .send({ canal, primeiraMensagem: texto })
    .expect(201);
  return r.body.id as string;
}

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  await limparLimites(process.env.REDIS_URL!);
  app = await subirApi();
  const { pessoaA } = await clientesDoSeed(db);
  cliente = await entrar(app, pessoaA);
}, 60_000);

afterAll(async () => {
  for (const s of sockets) s.close();
  await app?.close();
  // A conta respondeu no chamado: se a mensagem a referenciar, sai por exclusão
  // lógica em vez de apagar a linha.
  for (const id of contas) {
    await db.staffUser
      .delete({ where: { id } })
      .catch(() => db.staffUser.update({ where: { id }, data: { deletedAt: new Date() } }));
  }
  await db?.$disconnect();
});

describe('fila do console ao vivo', () => {
  it('conversa aberta pelo app chega na hora ao console do departamento — e só a ele', async () => {
    const admin = await atendente('admin');
    const suporte = await atendente('suporte');
    const [todos, doSuporte] = await Promise.all([ouvir(admin.token), ouvir(suporte.token)]);

    const financeiro = await abrir('financeiro', 'Paguei e a fatura segue em aberto.');
    await todos.esperar((e) => e.tipo === 'chamado.atualizado' && e.chamadoId === financeiro && e.status === 'aberto');

    const deSuporte = await abrir('suporte', 'A internet cai toda noite.');
    await doSuporte.esperar((e) => e.tipo === 'chamado.atualizado' && e.chamadoId === deSuporte);

    // Tempo de sobra para um evento indevido chegar.
    await pausa(500);
    expect(doSuporte.eventos.some((e) => e.chamadoId === financeiro)).toBe(false);

    // E o console, lendo logo depois do evento, já encontra o chamado: a publicação é
    // depois do commit. (Lido direto, e não pela fila: no banco local de
    // desenvolvimento a fila de suporte passa do limite de 50 com chamados de outros
    // e2e, e o novo, por ser o mais recente, fica de fora da página.)
    await request(app.getHttpServer())
      .get(`/tickets/${deSuporte}`)
      .set('authorization', `Bearer ${suporte.token}`)
      .expect(200);
  });

  it('mensagem do cliente chega ao console; resposta do atendente chega ao app; encerrar avisa o app', async () => {
    const { token } = await atendente('suporte');
    const painel = await ouvir(token);
    const app_ = await ouvir(cliente.accessToken);

    const id = await abrir('suporte', 'Sem sinal desde cedo.');
    app_.socket.send(JSON.stringify({ tipo: 'assinar', chamadoId: id }));
    await pausa(150);

    await request(app.getHttpServer())
      .post(`/tickets/${id}/messages`)
      .set(comToken(cliente))
      .send({ texto: 'A luz PON está vermelha.', midiaIds: [], idNoApp: `e2e-${randomUUID()}` })
      .expect(201);
    const doCliente = await painel.esperar(
      (e) => e.tipo === 'mensagem.nova' && e.chamadoId === id && e.mensagem?.remetente === 'customer',
    );
    expect(doCliente.mensagem?.texto).toBe('A luz PON está vermelha.');

    await request(app.getHttpServer())
      .post(`/tickets/${id}/messages`)
      .set('authorization', `Bearer ${token}`)
      .send({ texto: 'Vou abrir uma visita técnica.', midiaIds: [], idNoApp: `console-${randomUUID()}` })
      .expect(201);
    const doAtendente = await app_.esperar(
      (e) => e.tipo === 'mensagem.nova' && e.chamadoId === id && e.mensagem?.remetente === 'staff',
    );
    expect(doAtendente.mensagem?.texto).toBe('Vou abrir uma visita técnica.');

    // "Digitando" do cliente vai a quem está com a conversa aberta no console.
    painel.socket.send(JSON.stringify({ tipo: 'assinar', chamadoId: id }));
    await pausa(150);
    app_.socket.send(JSON.stringify({ tipo: 'digitando', chamadoId: id, ativo: true }));
    await painel.esperar((e) => e.tipo === 'digitando' && e.chamadoId === id);

    await request(app.getHttpServer())
      .post(`/tickets/${id}/close`)
      .set('authorization', `Bearer ${token}`)
      .send({ enviarConversaPorEmail: false })
      .expect(201);
    await app_.esperar((e) => e.tipo === 'chamado.atualizado' && e.chamadoId === id && e.status === 'fechado');
  });

  it('atendente anexa PDF na conversa do cliente; áudio do Android entra como áudio; a mensagem volta com a URL', async () => {
    const { token } = await atendente('suporte');
    const comoAtendente = { authorization: `Bearer ${token}` };
    const clienteNoSocket = await ouvir(cliente.accessToken);
    const id = await abrir('suporte', 'Me manda o manual do roteador?');
    clienteNoSocket.socket.send(JSON.stringify({ tipo: 'assinar', chamadoId: id }));
    await pausa(150);

    // Sem chamado, o atendente não tem para quem subir o arquivo.
    const pdf = Buffer.from('%PDF-1.7\n% manual de teste\n');
    await request(app.getHttpServer())
      .post('/media/presign')
      .set(comoAtendente)
      .send({ mime: 'application/pdf', tamanhoBytes: pdf.length })
      .expect(400);

    const presign = await request(app.getHttpServer())
      .post('/media/presign')
      .set(comoAtendente)
      .send({ mime: 'application/pdf', tamanhoBytes: pdf.length, chamadoId: id })
      .expect(200);
    // O arquivo nasce do cliente da conversa, não "de ninguém".
    expect(presign.body.chave).toContain(`clientes/${cliente.customerId}/`);
    expect((await fetch(presign.body.url, { method: 'PUT', body: pdf })).ok).toBe(true);
    await request(app.getHttpServer())
      .post('/media/confirm')
      .set(comoAtendente)
      .send({ midiaId: presign.body.midiaId })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/tickets/${id}/messages`)
      .set(comoAtendente)
      .send({ texto: 'Segue o manual.', midiaIds: [presign.body.midiaId], idNoApp: `console-${randomUUID()}` })
      .expect(201);

    // Primeiro chega "preparando"; quando o worker libera, a MESMA mensagem volta com URL.
    await app.get(OutboxRelay).aguardarVazia(20_000);
    const liberada = await clienteNoSocket.esperar(
      (e) =>
        e.tipo === 'mensagem.nova' &&
        e.chamadoId === id &&
        (e as { mensagem?: { midias?: { url: string | null }[] } }).mensagem?.midias?.[0]?.url != null,
    );
    expect(liberada.mensagem?.texto).toBe('Segue o manual.');

    // Áudio AAC como o Android grava: contêiner MP4 (ftypmp42). Fica `audio/mp4`,
    // e não `video/mp4` — senão app e console mostrariam a voz como vídeo.
    const aac = Buffer.concat([
      Buffer.from([0, 0, 0, 0x1c]),
      Buffer.from('ftypmp42\0\0\0\0isommp42', 'latin1'),
      Buffer.alloc(64),
    ]);
    const deVoz = await request(app.getHttpServer())
      .post('/media/presign')
      .set(comToken(cliente))
      .send({ mime: 'audio/mp4', tamanhoBytes: aac.length })
      .expect(200);
    await fetch(deVoz.body.url, { method: 'PUT', body: aac });
    const confirmado = await request(app.getHttpServer())
      .post('/media/confirm')
      .set(comToken(cliente))
      .send({ midiaId: deVoz.body.midiaId, duracaoSegundos: 3 })
      .expect(200);
    expect(confirmado.body.mime).toBe('audio/mp4');
  }, 60_000);

  it('atendente não sobe arquivo para conversa de outro departamento', async () => {
    const { token } = await atendente('suporte');
    const doFinanceiro = await abrir('financeiro', 'Dúvida na fatura.');
    await request(app.getHttpServer())
      .post('/media/presign')
      .set('authorization', `Bearer ${token}`)
      .send({ mime: 'application/pdf', tamanhoBytes: 100, chamadoId: doFinanceiro })
      .expect(404);
  });

  it('conta revogada não abre socket, mesmo com token ainda dentro do prazo', async () => {
    const { id, token } = await atendente('suporte');
    await pausa(1100); // o corte compara segundos, como na API
    const redis = new (await import('ioredis')).Redis(process.env.REDIS_URL!);
    await redis.set(`staff:revogado:${id}`, String(Math.floor(Date.now() / 1000)), 'EX', 60);
    await redis.quit();

    await expect(ouvir(token)).rejects.toThrow('HTTP 401');
  });
});
