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
import { Server as ServidorIo } from 'socket.io';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SessaoDoWebchat } from '../src/opa/webchat';
import { OutboxRelay } from '../src/workers/outbox.relay';
import { clientesDoSeed, comToken, entrar, subirApi, type ClienteDeTeste, type SessaoDeTeste } from './ajuda';

const CHAVE = 'chave-de-entrada-do-teste-do-opa-com-mais-de-32';
const SEGURANCA = 'token-seguranca-do-teste';
const CANAL = 'canal-do-teste';
const ATENDIMENTO = 'atend-0001';
const CONTATO = 'contato-0001';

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
    const opaUser = typeof q.opa_session === 'string' && q.opa_session ? q.opa_session : `visitante-${randomUUID()}`;
    socket.emit('opa_session', opaUser);
    socket.on('mensagem', (_a: string, _b: string, m: { tipo: string; conteudo: unknown; dadosLogin: { idWebPage: string; nomeUsuario: string } }) => {
      recebidas.push({
        opaUser,
        canal: String(q.opa_token),
        idWebPage: m.dadosLogin.idWebPage,
        tipo: m.tipo,
        conteudo: m.conteudo,
        nomeUsuario: m.dadosLogin.nomeUsuario,
      });
      socket.emit('Message', ATENDIMENTO, 'enviada', { id_user: { _id: CONTATO } });
    });
    socket.on('encerrarAtendimento', () => {
      encerramentos.push(opaUser);
      socket.emit('customer-service-status', { customerServiceId: ATENDIMENTO, status: 'finished' });
    });
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const local = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

  // A config exige https (o Opa de verdade é); o teste troca só o endereço na conexão.
  const abrir = SessaoDoWebchat.abrir.bind(SessaoDoWebchat);
  vi.spyOn(SessaoDoWebchat, 'abrir').mockImplementation((_url, canal, opaUser, timeoutMs) =>
    abrir(local, canal, opaUser, timeoutMs),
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
  for (const k of ['OPA_URL', 'OPA_WEBCHAT_CANAL', 'OPA_WEBCHAT_SEGURANCA', 'OPA_CHAVE_ENTRADA']) delete process.env[k];
});

describe('app → Opa', () => {
  it('a primeira mensagem do chamado chega ao Webchat como o visitante do chamado', async () => {
    const r = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessao))
      .send({ canal: 'suporte', assunto: 'Internet lenta', primeiraMensagem: 'Está lenta desde ontem.' })
      .expect(201);
    chamadoId = r.body.id;

    await app.get(OutboxRelay).aguardarVazia(20_000);
    const doChamado = recebidas.filter((m) => m.idWebPage === `updown-app-${chamadoId}`);
    expect(doChamado).toEqual([
      expect.objectContaining({ canal: CANAL, tipo: 'texto', conteudo: 'Está lenta desde ontem.' }),
    ]);
    expect(doChamado[0]!.nomeUsuario).toContain(r.body.protocolo);

    const chamado = await db.ticket.findUniqueOrThrow({ where: { id: chamadoId } });
    expect(chamado.opaUser).toBe(doChamado[0]!.opaUser);
    expect(chamado.opaAtendimentoId).toBe(ATENDIMENTO);
    expect(chamado.opaContatoId).toBe(CONTATO);
  });

  it('a mensagem seguinte volta ao mesmo visitante, e só ela vai', async () => {
    await request(app.getHttpServer())
      .post(`/tickets/${chamadoId}/messages`)
      .set(comToken(sessao))
      .send({ texto: 'Já reiniciei o roteador.' })
      .expect(201);
    await app.get(OutboxRelay).aguardarVazia(20_000);

    const doChamado = recebidas.filter((m) => m.idWebPage === `updown-app-${chamadoId}`);
    expect(doChamado.map((m) => m.conteudo)).toEqual(['Está lenta desde ontem.', 'Já reiniciei o roteador.']);
    expect(new Set(doChamado.map((m) => m.opaUser)).size).toBe(1);
  });
});

describe('Opa → app', () => {
  const resposta = (id: string, texto: string) => ({
    customerService: { _id: ATENDIMENTO, id_user: { _id: CONTATO } },
    message: { _id: id, mensagem: texto, id_atend: { nome: 'Bia' } },
  });

  it('recusa com 404 chave ou assinatura erradas', async () => {
    await doOpa(resposta('m-x', 'oi'), { chave: 'x'.repeat(48) }).expect(404);
    await doOpa(resposta('m-x', 'oi'), { assinatura: 'errada' }).expect(404);
  });

  it('a resposta do atendente aparece no app com o nome dele, uma vez só', async () => {
    await doOpa(resposta('opa-msg-1', 'Vou verificar o sinal da sua fibra.')).expect(200);
    await doOpa(resposta('opa-msg-1', 'Vou verificar o sinal da sua fibra.')).expect(200);

    const r = await request(app.getHttpServer())
      .get(`/tickets/${chamadoId}/messages`)
      .set(comToken(sessao))
      .expect(200);
    const doAtendente = (r.body as Array<{ remetente: string; texto: string; remetenteNome: string | null }>).filter(
      (m) => m.remetente === 'staff',
    );
    expect(doAtendente).toEqual([
      expect.objectContaining({ texto: 'Vou verificar o sinal da sua fibra.', remetenteNome: 'Bia' }),
    ]);
    // O que veio do Opa não volta para o Opa.
    await app.get(OutboxRelay).aguardarVazia(20_000);
    expect(recebidas.some((m) => m.conteudo === 'Vou verificar o sinal da sua fibra.')).toBe(false);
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
    const opaUser = (await db.ticket.findUniqueOrThrow({ where: { id: chamadoId } })).opaUser;
    await request(app.getHttpServer())
      .post(`/tickets/${chamadoId}/close`)
      .set(comToken(sessao))
      .send({ enviarConversaPorEmail: false })
      .expect(201);
    await app.get(OutboxRelay).aguardarVazia(20_000);
    expect(encerramentos).toContain(opaUser);
  });
});
