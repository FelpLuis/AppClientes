/**
 * Chat do app ⇄ Webchat do Opa!Suite, ponta a ponta.
 *
 * Banco, Redis e fila são os de verdade. O que é de mentira é só o Opa: um servidor
 * socket.io local que fala o protocolo do widget como descrito em `src/opa/webchat.ts`
 * (o mesmo cliente socket.io que vai ao Opa de verdade é o que conecta aqui).
 *
 * O que estes testes protegem:
 *
 *   - o que o cliente escreve no app chega ao Webchat como o visitante do chamado,
 *     com o nome "Fulano · App <protocolo>", e a repetição não duplica;
 *   - a resposta do atendente no Opa (a "API de envio de mensagens") aparece no app
 *     com o nome dele, uma vez só;
 *   - chave ou assinatura erradas respondem 404, e conversa que não é do app é ignorada;
 *   - encerrar no app encerra o atendimento no Opa.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server as ServidorHttp } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import { Server as ServidorIo, type Socket } from 'socket.io';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SessaoDoWebchat } from '../src/opa/webchat';
import { OutboxRelay } from '../src/workers/outbox.relay';
import {
  clientesDoSeed,
  comToken,
  entrar,
  subirApi,
  type ClienteDeTeste,
  type SessaoDeTeste,
} from './ajuda';

const CHAVE = 'chave-de-entrada-do-teste-do-opa-com-mais-de-32';
const SEGURANCA = 'token-seguranca-do-teste';
const CANAL = 'canal-do-teste';

interface Recebida {
  opaUser: string;
  canal: string;
  idWebPage: string;
  tipo: string;
  conteudo: unknown;
  nomeUsuario: string;
}

let app: INestApplication;
let db: PrismaClient;
let http: ServidorHttp;
let opa: ServidorIo;
let cliente: ClienteDeTeste;
let sessao: SessaoDeTeste;
let chamadoId: string;
const recebidas: Recebida[] = [];
/** opa_session → visitante, e o socket aberto de cada visitante (para o "atendente" responder). */
const sessoes = new Map<string, string>();
const socketDoVisitante = new Map<string, Socket>();

function mensagemDoOpa(visitante: string, id: string, atendente: string, texto: string) {
  return {
    _id: id,
    id_rota: `atend-${visitante}`,
    id_atend: { _id: 'atendente-1', nome: atendente },
    mensagem: texto,
    tipo: 'texto',
    objeto: null,
    destinatario: `contato-${visitante}`,
    visivelParaContato: true,
  };
}

async function visitanteDo(chamadoId: string): Promise<string> {
  const { opaUser } = await db.ticket.findUniqueOrThrow({ where: { id: chamadoId } });
  return sessoes.get(opaUser ?? '') ?? '';
}

async function mensagensDoAtendente(
  chamadoId: string,
  esperar: number,
): Promise<Array<{ texto: string; remetenteNome: string | null }>> {
  const fim = Date.now() + 5000;
  for (;;) {
    const r = await request(app.getHttpServer())
      .get(`/tickets/${chamadoId}/messages`)
      .set(comToken(sessao))
      .expect(200);
    const doAtendente = (
      r.body as Array<{ remetente: string; texto: string; remetenteNome: string | null }>
    ).filter((m) => m.remetente === 'staff');
    if (doAtendente.length >= esperar || Date.now() > fim) return doAtendente;
    await new Promise((ok) => setTimeout(ok, 100));
  }
}
const encerramentos: string[] = [];

function doOpa(corpo: object, { chave = CHAVE, assinatura = SEGURANCA } = {}) {
  return request(app.getHttpServer())
    .post(`/integracoes/opa/mensagens/${chave}`)
    .set('x-signature', assinatura)
    .send(corpo);
}

beforeAll(async () => {
  http = createServer();
  opa = new ServidorIo(http);
  // Como o Opa desde dez/2026: a raiz desconecta, o widget fala em /webchat.
  opa.on('connection', (socket) => socket.disconnect(true));
  opa.of('/webchat').on('connection', (socket) => {
    const q = socket.handshake.query;
    // Como o Opa: o opa_session gira a cada conexão, e o de antes volta ao mesmo visitante.
    const anterior = typeof q.opa_session === 'string' ? sessoes.get(q.opa_session) : undefined;
    const visitante = anterior ?? `visitante-${randomUUID()}`;
    const nova = `sessao-${randomUUID()}`;
    sessoes.set(nova, visitante);
    socketDoVisitante.set(visitante, socket);
    socket.emit('opa_session', nova);
    const atendimento = `atend-${visitante}`;
    const contato = `contato-${visitante}`;
    socket.on(
      'mensagem',
      (
        _a: string,
        _b: string,
        m: {
          tipo: string;
          conteudo: unknown;
          dadosLogin: { idWebPage: string; nomeUsuario: string };
        },
      ) => {
        const primeira = !recebidas.some((r) => r.opaUser === visitante);
        recebidas.push({
          opaUser: visitante,
          canal: String(q.opa_token),
          idWebPage: m.dadosLogin.idWebPage,
          tipo: m.tipo,
          conteudo: m.conteudo,
          nomeUsuario: m.dadosLogin.nomeUsuario,
        });
        socket.emit('Message', atendimento, 'enviada', { id_user: { _id: contato } });
        // O robô do canal responde na hora, pelo socket (nada chega pela URL).
        if (primeira)
          socket.emit(
            'Message',
            atendimento,
            'recebida',
            mensagemDoOpa(visitante, `bot-${visitante}`, 'UP DOWN', 'Já é nosso cliente?'),
          );
      },
    );
    socket.on('encerrarAtendimento', () => {
      encerramentos.push(visitante);
      socket.emit('customer-service-status', {
        customerServiceId: atendimento,
        status: 'finished',
      });
    });
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const local = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

  // A config exige https (o Opa de verdade é); o teste troca só o endereço na conexão.
  const abrir = SessaoDoWebchat.abrir.bind(SessaoDoWebchat);
  vi.spyOn(SessaoDoWebchat, 'abrir').mockImplementation(
    (_url, canal, opaUser, timeoutMs, ouvintes) =>
      abrir(local, canal, opaUser, timeoutMs, ouvintes),
  );
  process.env.OPA_URL = 'https://opa.teste.invalid';
  process.env.OPA_WEBCHAT_CANAL = CANAL;
  process.env.OPA_WEBCHAT_SEGURANCA = SEGURANCA;
  process.env.OPA_CHAVE_ENTRADA = CHAVE;

  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  app = await subirApi();
  ({ pessoaA: cliente } = await clientesDoSeed(db));
  sessao = await entrar(app, cliente);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await db?.$disconnect();
  await opa?.close();
  vi.restoreAllMocks();
  for (const k of ['OPA_URL', 'OPA_WEBCHAT_CANAL', 'OPA_WEBCHAT_SEGURANCA', 'OPA_CHAVE_ENTRADA'])
    delete process.env[k];
});

describe('app → Opa', () => {
  it('a primeira mensagem do chamado chega ao Webchat como o visitante do chamado', async () => {
    const r = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessao))
      .send({
        canal: 'suporte',
        assunto: 'Internet lenta',
        primeiraMensagem: 'Está lenta desde ontem.',
      })
      .expect(201);
    chamadoId = r.body.id;

    await app.get(OutboxRelay).aguardarVazia(20_000);
    const doChamado = recebidas.filter((m) => m.idWebPage === `updown-app-${chamadoId}`);
    expect(doChamado).toEqual([
      expect.objectContaining({ canal: CANAL, tipo: 'texto', conteudo: 'Está lenta desde ontem.' }),
    ]);
    expect(doChamado[0]!.nomeUsuario).toContain(r.body.protocolo);

    const visitante = doChamado[0]!.opaUser;
    expect(await visitanteDo(chamadoId)).toBe(visitante);
    const chamado = await db.ticket.findUniqueOrThrow({ where: { id: chamadoId } });
    expect(chamado.opaAtendimentoId).toBe(`atend-${visitante}`);
    expect(chamado.opaContatoId).toBe(`contato-${visitante}`);
  });

  it('a mensagem seguinte volta ao mesmo visitante, e só ela vai', async () => {
    await request(app.getHttpServer())
      .post(`/tickets/${chamadoId}/messages`)
      .set(comToken(sessao))
      .send({ texto: 'Já reiniciei o roteador.' })
      .expect(201);
    await app.get(OutboxRelay).aguardarVazia(20_000);

    const doChamado = recebidas.filter((m) => m.idWebPage === `updown-app-${chamadoId}`);
    expect(doChamado.map((m) => m.conteudo)).toEqual([
      'Está lenta desde ontem.',
      'Já reiniciei o roteador.',
    ]);
    expect(new Set(doChamado.map((m) => m.opaUser)).size).toBe(1);
  });
});

describe('Opa → app', () => {
  it('o robô do canal responde pelo socket e aparece no app', async () => {
    expect(await mensagensDoAtendente(chamadoId, 1)).toEqual([
      expect.objectContaining({ texto: 'Já é nosso cliente?', remetenteNome: 'UP DOWN' }),
    ]);
  });

  it('a resposta do atendente pelo socket aparece no app com o nome dele, uma vez só', async () => {
    const visitante = await visitanteDo(chamadoId);
    const socket = socketDoVisitante.get(visitante)!;
    const msg = mensagemDoOpa(visitante, 'opa-msg-1', 'Bia', 'Vou verificar o sinal da sua fibra.');
    socket.emit('Message', msg.id_rota, 'recebida', msg);
    socket.emit('Message', msg.id_rota, 'recebida', msg);

    const doAtendente = await mensagensDoAtendente(chamadoId, 2);
    expect(doAtendente.filter((m) => m.remetenteNome === 'Bia')).toEqual([
      expect.objectContaining({ texto: 'Vou verificar o sinal da sua fibra.' }),
    ]);
    // O que veio do Opa não volta para o Opa.
    await app.get(OutboxRelay).aguardarVazia(20_000);
    expect(recebidas.some((m) => m.conteudo === 'Vou verificar o sinal da sua fibra.')).toBe(false);
  });

  it('a rota da "API de envio" segue valendo: chave ou assinatura erradas dão 404', async () => {
    const visitante = await visitanteDo(chamadoId);
    const corpo = {
      customerService: { _id: `atend-${visitante}`, id_user: { _id: `contato-${visitante}` } },
      message: mensagemDoOpa(visitante, 'opa-url-1', 'Bia', 'Pela URL também chega.'),
    };
    await doOpa(corpo, { chave: 'x'.repeat(48) }).expect(404);
    await doOpa(corpo, { assinatura: 'errada' }).expect(404);
    await doOpa(corpo).expect(200);
    expect((await mensagensDoAtendente(chamadoId, 3)).map((m) => m.texto)).toContain(
      'Pela URL também chega.',
    );
  });

  it('conversa do site (que não é do app) é ignorada sem erro', async () => {
    await doOpa({
      customerService: { _id: 'atend-do-site', id_user: { _id: 'contato-do-site' } },
      message: { _id: 'site-1', mensagem: 'Olá, visitante do site', id_atend: { nome: 'Bia' } },
    }).expect(200);
    expect(await db.message.count({ where: { clientMsgId: 'opa:site-1' } })).toBe(0);
  });
});

describe('encerramento', () => {
  it('encerrar no app encerra o atendimento no Opa', async () => {
    const visitante = await visitanteDo(chamadoId);
    await request(app.getHttpServer())
      .post(`/tickets/${chamadoId}/close`)
      .set(comToken(sessao))
      .send({ enviarConversaPorEmail: false })
      .expect(201);
    await app.get(OutboxRelay).aguardarVazia(20_000);
    expect(encerramentos).toContain(visitante);
  });

  it('encerrar no Opa fecha o chamado no app', async () => {
    const r = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessao))
      .send({ canal: 'suporte', assunto: 'Sem sinal', primeiraMensagem: 'Caiu tudo aqui.' })
      .expect(201);
    await app.get(OutboxRelay).aguardarVazia(20_000);
    const visitante = await visitanteDo(r.body.id);
    socketDoVisitante.get(visitante)!.emit('customer-service-status', {
      customerServiceId: `atend-${visitante}`,
      status: 'finished',
    });

    const fim = Date.now() + 5000;
    let status = '';
    while (Date.now() < fim && status !== 'fechado') {
      status = (await db.ticket.findUniqueOrThrow({ where: { id: r.body.id } })).status;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    expect(status).toBe('fechado');
  });
});
