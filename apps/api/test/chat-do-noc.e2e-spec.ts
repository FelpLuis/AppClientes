/**
 * Ponte da fila do app com o chat do NOC (29/09/2026).
 *
 * Banco, Redis e fila são os do docker-compose (CLAUDE.md). O que é de mentira é só o
 * outro lado: um servidor HTTP local no lugar do NOC, que grava o que recebeu.
 *
 * O que estes testes protegem:
 *
 *   - chamado aberto no app chega ao NOC assinado, com o setor, o nome e a primeira
 *     mensagem — e sem o documento do cliente;
 *   - a resposta do atendente no NOC aparece no app com o nome dele, e repetir o
 *     envio não duplica;
 *   - o que veio do NOC não volta para o NOC (sem eco);
 *   - chamada sem assinatura ou com assinatura errada é recusada;
 *   - "encerrar" no NOC fecha o chamado no app e deixa elo no audit_log;
 *   - anexo do atendente no NOC (áudio gravado, foto) é baixado do NOC com a chave
 *     assinada, conferido pelos magic bytes e liberado como mídia da conversa.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import type { SincronizacaoParaNoc } from '@updown/contracts';
import { PrismaClient, verificarCadeiaNoBanco } from '@updown/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assinar, conferir } from '../src/noc/assinatura';
import { OutboxRelay } from '../src/workers/outbox.relay';
import { clientesDoSeed, comToken, entrar, subirApi, type ClienteDeTeste, type SessaoDeTeste } from './ajuda';

const SEGREDO = 'segredo-do-teste-do-noc-com-mais-de-32-caracteres';

interface Recebido {
  corpo: SincronizacaoParaNoc;
  bruto: string;
  assinatura: 'ok' | string;
}

let app: INestApplication;
let db: PrismaClient;
let noc: Server;
let cliente: ClienteDeTeste;
let sessao: SessaoDeTeste;
const recebidos: Recebido[] = [];
/** Arquivos que o NOC de mentira serve em GET /api/updown-app/midia, e quem pediu. */
const arquivosDoNoc = new Map<string, Buffer>();
const downloads: Array<{ chave: string; assinatura: string }> = [];
// Começo de um Ogg de verdade: "OggS" é o que a conferência de magic bytes procura.
const OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(200, 1)]);
let chamadoId: string;

function doNoc(corpo: object, segredo = SEGREDO) {
  const texto = JSON.stringify(corpo);
  const ts = Math.floor(Date.now() / 1000);
  return request(app.getHttpServer())
    .post('/integracoes/noc/eventos')
    .set('content-type', 'application/json')
    .set('x-updown-timestamp', String(ts))
    .set('x-updown-assinatura', assinar(segredo, ts, texto))
    .send(texto);
}

beforeAll(async () => {
  noc = createServer((req, res) => {
    if (req.method === 'GET' && req.url?.startsWith('/api/updown-app/midia')) {
      const chave = new URL(req.url, 'http://noc').searchParams.get('chave') ?? '';
      const assinatura = conferir(
        SEGREDO,
        req.headers['x-updown-timestamp'] as string | undefined,
        req.headers['x-updown-assinatura'] as string | undefined,
        Buffer.from(chave),
      );
      downloads.push({ chave, assinatura });
      const arquivo = arquivosDoNoc.get(chave);
      if (assinatura !== 'ok' || !arquivo) return res.writeHead(assinatura === 'ok' ? 404 : 403).end();
      return res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(arquivo);
    }
    const partes: Buffer[] = [];
    req.on('data', (p: Buffer) => partes.push(p));
    req.on('end', () => {
      const bruto = Buffer.concat(partes);
      recebidos.push({
        bruto: bruto.toString('utf8'),
        corpo: JSON.parse(bruto.toString('utf8')) as SincronizacaoParaNoc,
        assinatura: conferir(
          SEGREDO,
          req.headers['x-updown-timestamp'] as string | undefined,
          req.headers['x-updown-assinatura'] as string | undefined,
          bruto,
        ),
      });
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
    });
  });
  await new Promise<void>((r) => noc.listen(0, '127.0.0.1', r));

  process.env.NOC_URL = `http://127.0.0.1:${(noc.address() as AddressInfo).port}`;
  process.env.NOC_SEGREDO = SEGREDO;
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  app = await subirApi();
  ({ pessoaA: cliente } = await clientesDoSeed(db));
  sessao = await entrar(app, cliente);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await db?.$disconnect();
  await new Promise((r) => noc?.close(r));
  delete process.env.NOC_URL;
  delete process.env.NOC_SEGREDO;
});

describe('app → NOC', () => {
  it('chamado aberto chega ao NOC assinado, no setor certo e sem o documento', async () => {
    const r = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessao))
      .send({ canal: 'financeiro', assunto: 'Boleto em dobro', primeiraMensagem: 'Veio duas vezes.' })
      .expect(201);
    chamadoId = r.body.id;

    await app.get(OutboxRelay).aguardarVazia(20_000);
    const doChamado = recebidos.filter((x) => x.corpo.chamado.id === chamadoId);
    expect(doChamado).toHaveLength(1);
    const [envio] = doChamado;
    expect(envio!.assinatura).toBe('ok');
    expect(envio!.corpo.chamado).toMatchObject({ setor: 'financeiro', canal: 'financeiro', status: 'aberto' });
    expect(envio!.corpo.cliente.nome).toBe(cliente.nome);
    expect(envio!.corpo.mensagens).toEqual([
      expect.objectContaining({ remetente: 'customer', texto: 'Veio duas vezes.', anexos: 0 }),
    ]);
    expect(envio!.bruto).not.toContain(cliente.documento);
  });

  it('mensagem nova do cliente também vai', async () => {
    await request(app.getHttpServer())
      .post(`/tickets/${chamadoId}/messages`)
      .set(comToken(sessao))
      .send({ texto: 'Consegue ver?' })
      .expect(201);
    await app.get(OutboxRelay).aguardarVazia(20_000);
    const ultimo = recebidos.filter((x) => x.corpo.chamado.id === chamadoId).at(-1)!;
    expect(ultimo.corpo.mensagens.map((m) => m.texto)).toEqual(['Consegue ver?']);
  });

  it('áudio do cliente vai ao NOC já liberado, e o NOC baixa o arquivo assinando o id', async () => {
    // presign -> PUT direto no MinIO -> confirm, como o app faz.
    const presign = await request(app.getHttpServer())
      .post('/media/presign')
      .set(comToken(sessao))
      .send({ mime: 'audio/ogg', tamanhoBytes: OGG.length, nomeOriginal: 'audio.ogg' })
      .expect(200);
    expect((await fetch(presign.body.url, { method: 'PUT', body: OGG })).ok).toBe(true);
    await request(app.getHttpServer())
      .post('/media/confirm')
      .set(comToken(sessao))
      .send({ midiaId: presign.body.midiaId })
      .expect(200);
    const enviada = await request(app.getHttpServer())
      .post(`/tickets/${chamadoId}/messages`)
      .set(comToken(sessao))
      .send({ midiaIds: [presign.body.midiaId] })
      .expect(201);

    // A mensagem pode sair antes de o worker liberar o áudio; nesse caso o worker a
    // manda de novo. De um jeito ou de outro, o último envio dela leva a mídia.
    await app.get(OutboxRelay).aguardarVazia(20_000);
    const envios = recebidos
      .filter((x) => x.corpo.chamado.id === chamadoId)
      .flatMap((x) => x.corpo.mensagens)
      .filter((m) => m.id === enviada.body.id);
    expect(envios.at(-1)).toMatchObject({
      anexos: 1,
      midias: [{ id: presign.body.midiaId, mime: 'audio/ogg', tamanhoBytes: OGG.length }],
    });

    const id = presign.body.midiaId as string;
    const ts = Math.floor(Date.now() / 1000);
    const baixado = await request(app.getHttpServer())
      .get(`/integracoes/noc/midia/${id}`)
      .set('x-updown-timestamp', String(ts))
      .set('x-updown-assinatura', assinar(SEGREDO, ts, id))
      .buffer(true)
      .parse((res, feito) => {
        const partes: Buffer[] = [];
        res.on('data', (p: Buffer) => partes.push(p));
        res.on('end', () => feito(null, Buffer.concat(partes)));
      })
      .expect(200);
    expect(baixado.headers['content-type']).toContain('audio/ogg');
    expect(Buffer.compare(baixado.body as Buffer, OGG)).toBe(0);

    await request(app.getHttpServer()).get(`/integracoes/noc/midia/${id}`).expect(403);
    await request(app.getHttpServer())
      .get(`/integracoes/noc/midia/${id}`)
      .set('x-updown-timestamp', String(ts))
      .set('x-updown-assinatura', assinar('segredo-errado-com-mais-de-32-caracteres!!', ts, id))
      .expect(403);
  });
});

describe('NOC → app', () => {
  it('recusa sem assinatura e com segredo errado', async () => {
    await request(app.getHttpServer())
      .post('/integracoes/noc/eventos')
      .send({ evento: 'conversa.encerrada', chamadoId })
      .expect(403);
    await doNoc({ evento: 'conversa.encerrada', chamadoId }, 'segredo-errado-com-mais-de-32-caracteres!!').expect(403);
    const chamado = await db.ticket.findUniqueOrThrow({ where: { id: chamadoId } });
    expect(chamado.status).toBe('aberto');
  });

  it('resposta do atendente aparece no app com o nome dele, uma vez só, e não ecoa', async () => {
    const antes = recebidos.length;
    const evento = { evento: 'mensagem.nova', chamadoId, mensagemId: 'noc-777', texto: 'Já estornei.', atendente: 'Ana' };
    expect((await doNoc(evento).expect(200)).body.resultado).toBe('aplicado');
    expect((await doNoc(evento).expect(200)).body.resultado).toBe('repetido');

    const r = await request(app.getHttpServer())
      .get(`/tickets/${chamadoId}/messages`)
      .set(comToken(sessao))
      .expect(200);
    const doAtendente = (r.body as Array<{ remetente: string; texto: string; remetenteNome: string | null }>).filter(
      (m) => m.remetente === 'staff',
    );
    expect(doAtendente).toEqual([expect.objectContaining({ texto: 'Já estornei.', remetenteNome: 'Ana' })]);

    const chamado = await db.ticket.findUniqueOrThrow({ where: { id: chamadoId } });
    expect(chamado.status).toBe('em_atendimento');
    expect(chamado.firstResponseAt).not.toBeNull();

    await app.get(OutboxRelay).aguardarVazia(20_000);
    expect(recebidos.length).toBe(antes);
  });

  it('áudio anexado no NOC chega ao app como mídia conferida, uma vez só', async () => {
    const chave = `staff/7/${randomUUID()}.ogg`;
    arquivosDoNoc.set(chave, OGG);
    const evento = {
      evento: 'mensagem.nova',
      chamadoId,
      mensagemId: 'noc-audio-1',
      anexos: [{ chave, mime: 'audio/ogg', nome: 'audio.ogg' }],
      atendente: 'Ana',
    };
    expect((await doNoc(evento).expect(200)).body.resultado).toBe('aplicado');
    expect((await doNoc(evento).expect(200)).body.resultado).toBe('repetido');
    // A repetição do NOC não baixa o arquivo de novo.
    expect(downloads.filter((d) => d.chave === chave)).toEqual([{ chave, assinatura: 'ok' }]);

    await app.get(OutboxRelay).aguardarVazia(20_000);
    const r = await request(app.getHttpServer())
      .get(`/tickets/${chamadoId}/messages`)
      .set(comToken(sessao))
      .expect(200);
    // O áudio do cliente, do teste anterior, está no mesmo chamado: conta só o do atendente.
    const audio = (
      r.body as Array<{ tipo: string; remetente: string; remetenteNome: string | null; midias: Array<Record<string, unknown>> }>
    ).filter((m) => m.tipo === 'midia' && m.remetente === 'staff');
    expect(audio).toEqual([
      expect.objectContaining({
        remetenteNome: 'Ana',
        midias: [expect.objectContaining({ mime: 'audio/ogg', liberada: true, url: expect.any(String) })],
      }),
    ]);
  });

  it('anexo que não é do tipo declarado é recusado e não vira mensagem', async () => {
    const chave = `staff/7/${randomUUID()}.ogg`;
    arquivosDoNoc.set(chave, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(100)]));
    await doNoc({
      evento: 'mensagem.nova',
      chamadoId,
      mensagemId: 'noc-falso-1',
      anexos: [{ chave, mime: 'audio/ogg', nome: 'nao-e-audio.ogg' }],
    }).expect(400);
    expect(await db.message.count({ where: { clientMsgId: 'noc:noc-falso-1' } })).toBe(0);
  });

  it('mensagem sem texto e sem anexo é recusada', async () => {
    await doNoc({ evento: 'mensagem.nova', chamadoId, mensagemId: 'noc-vazia', texto: '' }).expect(400);
  });

  it('chamado que não existe devolve 404', async () => {
    await doNoc({ evento: 'conversa.assumida', chamadoId: '00000000-0000-7000-8000-000000000000' }).expect(404);
  });

  it('encerrar no NOC fecha o chamado no app, com elo na auditoria', async () => {
    expect((await doNoc({ evento: 'conversa.encerrada', chamadoId, atendente: 'Ana' }).expect(200)).body.resultado).toBe(
      'aplicado',
    );
    const chamado = await db.ticket.findUniqueOrThrow({ where: { id: chamadoId } });
    expect(chamado.status).toBe('fechado');

    const elo = await db.auditLog.findFirst({
      where: { action: 'ticket.close', entityId: chamadoId },
      orderBy: { id: 'desc' },
    });
    expect(elo?.after).toMatchObject({ origem: 'noc', atendente: 'Ana' });
    const cadeia = await verificarCadeiaNoBanco({
      $queryRawUnsafe: (sql: string, ...v: unknown[]) => db.$queryRawUnsafe(sql, ...v),
    });
    expect(cadeia.integra).toBe(true);

    // Resposta atrasada para chamado fechado não reabre nada.
    expect(
      (await doNoc({ evento: 'mensagem.nova', chamadoId, mensagemId: 'noc-778', texto: 'oi', atendente: 'Ana' }).expect(200))
        .body.resultado,
    ).toBe('chamado_fechado');
  });
});
