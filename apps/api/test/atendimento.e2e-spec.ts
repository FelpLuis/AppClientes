/**
 * Teste ponta a ponta do atendimento, contra o Postgres, o Redis e o MinIO do
 * docker-compose. Nada de mock de banco (CLAUDE.md).
 *
 * Cobre os sete criterios de aceite da sessao 2, na ordem em que estao no comando.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient, verificarCadeiaNoBanco } from '@updown/db';
import { WebSocket } from 'ws';
import request from 'supertest';
import { OutboxRelay } from '../src/workers/outbox.relay';
import { TicketsService } from '../src/tickets/tickets.service';
import { comContexto } from '../src/comum/contexto';
import {
  PNG_DE_TESTE,
  clientesDoSeed,
  comToken,
  entrar,
  limparLimites,
  subirApi,
  type ClienteDeTeste,
  type SessaoDeTeste,
} from './ajuda';

const URL_WS = process.env.WS_URL ?? 'ws://localhost:3001/ws';

let app: INestApplication;
let db: PrismaClient;
let pessoaA: ClienteDeTeste;
let pessoaB: ClienteDeTeste;
let empresa: ClienteDeTeste;
let sessaoA: SessaoDeTeste;
let sessaoB: SessaoDeTeste;
let sessaoEmpresa: SessaoDeTeste;

beforeAll(async () => {
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  await limparLimites(process.env.REDIS_URL!);
  app = await subirApi();
  ({ pessoaA, pessoaB, empresa } = await clientesDoSeed(db));
  sessaoA = await entrar(app, pessoaA);
  sessaoB = await entrar(app, pessoaB);
  sessaoEmpresa = await entrar(app, empresa);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await db?.$disconnect();
});

describe('1. OTP, login e abertura de chamado', () => {
  it('a resposta do OTP e identica para documento que existe e que nao existe', async () => {
    const existe = await request(app.getHttpServer())
      .post('/auth/otp')
      .send({ documento: pessoaA.documento, aparelho: 'aparelho-de-sondagem' })
      .expect(200);

    // CPF valido no digito verificador, mas que nao esta na base.
    const naoExiste = await request(app.getHttpServer())
      .post('/auth/otp')
      .send({ documento: '11144477735', aparelho: 'aparelho-de-sondagem' })
      .expect(200);

    expect(naoExiste.body).toEqual(existe.body);
  });

  it('login devolve sessao com o documento mascarado, nunca em claro', async () => {
    const sessao = await entrar(app, pessoaA, `aparelho-${randomUUID()}`);
    expect(sessao.accessToken).toBeTruthy();
    expect(sessao.customerId).toBe(pessoaA.customerId);

    const r = await request(app.getHttpServer())
      .get('/tickets')
      .set(comToken(sessao))
      .expect(200);
    expect(JSON.stringify(r.body)).not.toContain(pessoaA.documento);
  });

  it('abre chamado em suporte e devolve protocolo AAAAMMDD-NNNNNN', async () => {
    const r = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .send({
        canal: 'suporte',
        assunto: 'Internet caindo a noite',
        primeiraMensagem: 'Desde ontem cai toda hora depois das 20h.',
      })
      .expect(201);

    expect(r.body.protocolo).toMatch(/^\d{8}-\d{6}$/);
    expect(r.body.status).toBe('aberto');
    expect(r.body.slaVenceEm).toBeTruthy();
  });

  it('cancelamento exige o motivo antes de abrir', async () => {
    const semMotivo = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoB))
      .send({ canal: 'cancelamento' })
      .expect(400);
    expect(semMotivo.body.detalhes?.[0]?.campo).toBe('motivoCancelamento');

    const comMotivo = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoB))
      .send({ canal: 'cancelamento', motivoCancelamento: 'Vou me mudar para uma cidade sem cobertura.' })
      .expect(201);

    // O motivo fica registrado como primeira mensagem: quem for atender ja abre a
    // conversa sabendo o porque, em vez de perguntar de novo.
    const mensagens = await request(app.getHttpServer())
      .get(`/tickets/${comMotivo.body.id}/messages`)
      .set(comToken(sessaoB))
      .expect(200);
    expect(mensagens.body[0].texto).toContain('Vou me mudar');
  });
});

describe('2. mensagem com texto e foto (upload real no MinIO)', () => {
  it('envia texto e uma foto que sobe de verdade para o bucket', async () => {
    const chamado = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .send({ canal: 'suporte', assunto: 'Luz vermelha no aparelho' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/messages`)
      .set(comToken(sessaoA))
      .send({ texto: 'A luz de internet esta vermelha desde cedo.' })
      .expect(201);

    // presign -> PUT direto no MinIO -> confirm. O arquivo nao passa pela API.
    const presign = await request(app.getHttpServer())
      .post('/media/presign')
      .set(comToken(sessaoA))
      .send({ mime: 'image/png', tamanhoBytes: PNG_DE_TESTE.length, nomeOriginal: 'roteador.png' })
      .expect(200);

    const envio = await fetch(presign.body.url, { method: 'PUT', body: PNG_DE_TESTE });
    expect(envio.ok, 'upload direto no MinIO').toBe(true);

    const confirmacao = await request(app.getHttpServer())
      .post('/media/confirm')
      .set(comToken(sessaoA))
      .send({ midiaId: presign.body.midiaId })
      .expect(200);

    expect(confirmacao.body.mime).toBe('image/png');
    expect(confirmacao.body.sha256).toMatch(/^[0-9a-f]{64}$/);

    const comFoto = await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/messages`)
      .set(comToken(sessaoA))
      .send({ texto: 'Segue a foto.', midiaIds: [presign.body.midiaId] })
      .expect(201);

    expect(comFoto.body.tipo).toBe('midia');
    expect(comFoto.body.midias).toHaveLength(1);
  }, 60_000);

  it('recusa arquivo cujo conteudo nao bate com o tipo declarado', async () => {
    // Executavel do Windows renomeado para .png: a extensao mente, a assinatura nao.
    const executavel = Buffer.concat([Buffer.from([0x4d, 0x5a, 0x90, 0x00]), Buffer.alloc(60)]);

    const presign = await request(app.getHttpServer())
      .post('/media/presign')
      .set(comToken(sessaoA))
      .send({ mime: 'image/png', tamanhoBytes: executavel.length })
      .expect(200);

    await fetch(presign.body.url, { method: 'PUT', body: executavel });

    await request(app.getHttpServer())
      .post('/media/confirm')
      .set(comToken(sessaoA))
      .send({ midiaId: presign.body.midiaId })
      .expect(400);
  }, 30_000);

  it('o pos-processamento libera a midia, remove EXIF e gera miniatura', async () => {
    const presign = await request(app.getHttpServer())
      .post('/media/presign')
      .set(comToken(sessaoA))
      .send({ mime: 'image/png', tamanhoBytes: PNG_DE_TESTE.length })
      .expect(200);

    await fetch(presign.body.url, { method: 'PUT', body: PNG_DE_TESTE });
    await request(app.getHttpServer())
      .post('/media/confirm')
      .set(comToken(sessaoA))
      .send({ midiaId: presign.body.midiaId })
      .expect(200);

    await app.get(OutboxRelay).aguardarVazia(20_000);

    const midia = await db.mediaObject.findUniqueOrThrow({ where: { id: presign.body.midiaId } });
    expect(midia.scanStatus).toBe('clean');
    expect(midia.exifStrippedAt).not.toBeNull();
    expect(midia.thumbKey).not.toBeNull();
  }, 60_000);
});

describe('3. entrega em tempo real pelo WebSocket', () => {
  it('um segundo socket recebe a mensagem em menos de 500 ms', async () => {
    const chamado = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .send({ canal: 'suporte', assunto: 'Teste de tempo real' })
      .expect(201);

    // Token no header do handshake, nunca na query string.
    const socket = new WebSocket(URL_WS, {
      headers: { Authorization: `Bearer ${sessaoA.accessToken}` },
    });

    await new Promise<void>((ok, falha) => {
      socket.once('open', () => ok());
      socket.once('error', falha);
      setTimeout(() => falha(new Error('socket nao abriu em 5 s')), 5000);
    });

    socket.send(JSON.stringify({ tipo: 'assinar', chamadoId: chamado.body.id }));
    await new Promise((r) => setTimeout(r, 200));

    const recebida = new Promise<{ evento: string; ms: number }>((ok, falha) => {
      const t0 = Date.now();
      socket.on('message', (bruto) => {
        const e = JSON.parse(bruto.toString());
        if (e.tipo === 'mensagem.nova') ok({ evento: e.mensagem.texto, ms: Date.now() - t0 });
      });
      setTimeout(() => falha(new Error('nada chegou em 5 s')), 5000);
    });

    await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/messages`)
      .set(comToken(sessaoA))
      .send({ texto: 'chegou?' })
      .expect(201);

    const r = await recebida;
    expect(r.evento).toBe('chegou?');
    expect(r.ms, `chegou em ${r.ms} ms`).toBeLessThan(500);
    socket.close();
  }, 30_000);

  it('recusa o handshake sem token', async () => {
    const socket = new WebSocket(URL_WS);
    const resultado = await new Promise<string>((ok) => {
      socket.once('open', () => ok('abriu'));
      socket.once('error', () => ok('recusado'));
    });
    expect(resultado).toBe('recusado');
  }, 15_000);
});

describe('4. prioridade do CNPJ na fila', () => {
  it('chamado de CNPJ em suporte aparece acima do de CPF aberto antes', async () => {
    const doCpf = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .send({ canal: 'suporte', assunto: 'CPF pediu primeiro' })
      .expect(201);

    const doCnpj = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoEmpresa))
      .send({ canal: 'suporte', assunto: 'CNPJ pediu depois' })
      .expect(201);

    expect(doCpf.body.prioridade).toBeGreaterThan(doCnpj.body.prioridade);
    expect(doCnpj.body.prioridade).toBe(1);

    // A fila e do atendente. A autenticacao de atendente por HTTP e da sessao 4,
    // entao aqui exercitamos o servico com um ator 'staff' — a ordenacao, o indice
    // parcial e o mascaramento do documento sao os mesmos que o console vai usar.
    //
    // `canais: ['*']` e o supervisor: o que este teste mede e a ORDEM da fila, e um
    // ator restrito a um departamento mediria outra coisa. O recorte por
    // departamento tem suite propria (`departamento-do-atendente.e2e-spec.ts`).
    const supervisor = { kind: 'staff' as const, id: null, customerId: null, canais: ['*'] };
    const fila = await comContexto(
      {
        requestId: randomUUID(),
        ator: supervisor,
        ip: null,
        userAgent: null,
      },
      () =>
        app
          .get(TicketsService)
          .fila(supervisor, { canal: 'suporte', apenasMeus: false, limite: 100 }),
    );

    const posCnpj = fila.findIndex((t) => t.id === doCnpj.body.id);
    const posCpf = fila.findIndex((t) => t.id === doCpf.body.id);
    expect(posCnpj, 'chamado do CNPJ na fila').toBeGreaterThanOrEqual(0);
    expect(posCnpj, 'CNPJ tem que vir antes do CPF aberto antes dele').toBeLessThan(posCpf);

    // O documento nunca aparece inteiro na fila (§6.3, minimizacao).
    const item = fila[posCnpj]!;
    expect(item.cliente.documentoMascarado).toContain('*');
    expect(JSON.stringify(fila)).not.toContain(empresa.documento);
  }, 30_000);
});

describe('5. isolamento entre clientes (RLS)', () => {
  it('cliente B recebe 404 no chamado de A, nao 403', async () => {
    const deA = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .send({ canal: 'financeiro', assunto: 'So do cliente A' })
      .expect(201);

    // 403 confirmaria que o recurso existe. 404 nao diz nada.
    await request(app.getHttpServer())
      .get(`/tickets/${deA.body.id}`)
      .set(comToken(sessaoB))
      .expect(404);

    await request(app.getHttpServer())
      .get(`/tickets/${deA.body.id}/messages`)
      .set(comToken(sessaoB))
      .expect(404);

    await request(app.getHttpServer())
      .post(`/tickets/${deA.body.id}/messages`)
      .set(comToken(sessaoB))
      .send({ texto: 'entrando na conversa alheia' })
      .expect(404);
  }, 30_000);

  it('a listagem de B nunca traz chamado de A', async () => {
    const lista = await request(app.getHttpServer())
      .get('/tickets?limite=100')
      .set(comToken(sessaoB))
      .expect(200);

    const deA = await db.ticket.findMany({
      where: { customerId: pessoaA.customerId },
      select: { id: true },
    });
    const idsDeA = new Set(deA.map((t) => t.id));
    expect(lista.body.some((t: { id: string }) => idsDeA.has(t.id))).toBe(false);
  });

  it('sem token, nada', async () => {
    await request(app.getHttpServer()).get('/tickets').expect(401);
  });
});

describe('6. idempotencia da escrita', () => {
  it('a mesma requisicao com a mesma chave nao duplica', async () => {
    const chave = `e2e-${randomUUID()}`;
    const corpo = { canal: 'financeiro', assunto: 'Segunda via da fatura' };

    const primeira = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .set('Idempotency-Key', chave)
      .send(corpo)
      .expect(201);

    const segunda = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .set('Idempotency-Key', chave)
      .send(corpo)
      .expect(201);

    expect(segunda.body.protocolo).toBe(primeira.body.protocolo);
    expect(segunda.body.id).toBe(primeira.body.id);

    const quantos = await db.ticket.count({ where: { protocol: primeira.body.protocolo } });
    expect(quantos).toBe(1);
  }, 30_000);

  it('a mesma chave com corpo diferente e recusada', async () => {
    const chave = `e2e-${randomUUID()}`;
    await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .set('Idempotency-Key', chave)
      .send({ canal: 'financeiro', assunto: 'Primeira coisa' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .set('Idempotency-Key', chave)
      .send({ canal: 'vendas', assunto: 'Outra coisa' })
      .expect(409);
  }, 30_000);

  it('mensagem reenviada com o mesmo idNoApp nao duplica na conversa', async () => {
    const chamado = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .send({ canal: 'suporte', assunto: 'Envio otimista' })
      .expect(201);

    const idNoApp = `app-${randomUUID()}`;
    const um = await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/messages`)
      .set(comToken(sessaoA))
      .send({ texto: 'mandei uma vez', idNoApp })
      .expect(201);

    const dois = await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/messages`)
      .set(comToken(sessaoA))
      .send({ texto: 'mandei uma vez', idNoApp })
      .expect(201);

    expect(dois.body.id).toBe(um.body.id);
    expect(await db.message.count({ where: { ticketId: chamado.body.id } })).toBe(1);
  }, 30_000);
});

describe('7. auditoria', () => {
  it('a cadeia continua integra depois de tudo o que este teste fez', async () => {
    const r = await verificarCadeiaNoBanco({
      $queryRawUnsafe: (sql: string, ...v: unknown[]) => db.$queryRawUnsafe(sql, ...v),
    });
    expect(r.quebras).toEqual([]);
    expect(r.integra).toBe(true);
    expect(r.total).toBeGreaterThan(0);
  }, 60_000);

  it('os eventos esperados estao registrados', async () => {
    const acoes = await db.auditLog.groupBy({ by: ['action'], _count: true });
    const registradas = new Set(acoes.map((a) => a.action));

    for (const esperada of [
      'auth.otp_requested',
      'auth.login',
      'ticket.open',
      'message.send',
      'media.confirmed',
    ]) {
      expect(registradas.has(esperada), `faltou o evento ${esperada}`).toBe(true);
    }
  });

  it('nenhum evento de auditoria guarda documento em claro', async () => {
    // Invariante 5: o documento nao pode estar em log nem em mensagem de erro.
    // O que a auditoria guarda e o doc_hash, que e pseudonimo.
    const eventos = await db.auditLog.findMany({
      where: { action: { in: ['auth.otp_requested', 'auth.login'] } },
      select: { before: true, after: true },
      take: 200,
    });
    const tudo = JSON.stringify(eventos);
    for (const doc of [pessoaA.documento, pessoaB.documento, empresa.documento]) {
      expect(tudo).not.toContain(doc);
    }
  });

  it('o corpo do chamado nunca devolve o documento em claro', async () => {
    const lista = await request(app.getHttpServer())
      .get('/tickets?limite=100')
      .set(comToken(sessaoEmpresa))
      .expect(200);
    expect(JSON.stringify(lista.body)).not.toContain(empresa.documento);
  });
});

describe('fechamento do chamado', () => {
  it('fecha, enfileira a conversa por e-mail e nao aceita mensagem depois', async () => {
    const chamado = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .send({ canal: 'sac', subtipo: 'elogio', primeiraMensagem: 'Atendimento foi otimo.' })
      .expect(201);

    const fechado = await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/close`)
      .set(comToken(sessaoA))
      .send({ enviarConversaPorEmail: true })
      .expect(201);

    expect(fechado.body.status).toBe('fechado');
    expect(fechado.body.fechadoEm).toBeTruthy();

    await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/messages`)
      .set(comToken(sessaoA))
      .send({ texto: 'mais uma coisa' })
      .expect(400);

    // O PDF e o e-mail sao trabalho de worker, fora do ciclo do request (invariante 4).
    await app.get(OutboxRelay).aguardarVazia(20_000);
    const enviado = await db.auditLog.findFirst({
      where: { action: 'ticket.transcript_sent', entityId: chamado.body.id },
    });
    expect(enviado, 'a conversa deveria ter sido enviada por e-mail').not.toBeNull();
  }, 60_000);

  it('fechar duas vezes nao e erro', async () => {
    const chamado = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .send({ canal: 'sac', subtipo: 'sugestao' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/close`)
      .set(comToken(sessaoA))
      .send({ enviarConversaPorEmail: false })
      .expect(201);

    // Duplo toque no botao de encerrar nao pode virar erro na cara do cliente.
    await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/close`)
      .set(comToken(sessaoA))
      .send({ enviarConversaPorEmail: false })
      .expect(201);
  }, 30_000);
});

describe('limite de taxa do OTP', () => {
  it('o sexto pedido dentro da hora e recusado', async () => {
    await limparLimites(process.env.REDIS_URL!);
    const aparelho = `aparelho-de-forca-bruta-${randomUUID()}`;

    // Os cinco primeiros passam.
    for (let i = 0; i < 5; i += 1) {
      await request(app.getHttpServer())
        .post('/auth/otp')
        .send({ documento: pessoaA.documento, aparelho })
        .expect(200);
    }

    const sexto = await request(app.getHttpServer())
      .post('/auth/otp')
      .send({ documento: pessoaA.documento, aparelho })
      .expect(429);

    expect(sexto.body.mensagem).toMatch(/muitas tentativas/i);
    await limparLimites(process.env.REDIS_URL!);
  }, 30_000);
});

describe('rotacao de refresh e deteccao de reuso', () => {
  it('token reaproveitado derruba a familia inteira', async () => {
    const sessao = await entrar(app, pessoaB, `aparelho-de-reuso-${randomUUID()}`);

    const renovada = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: sessao.refreshToken })
      .expect(200);

    // Reapresentar o token antigo: so ha duas explicacoes, e as duas sao ruins.
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: sessao.refreshToken })
      .expect(401);

    // O token NOVO tambem morre: a familia inteira cai, nao so o token reusado.
    // Se so o antigo caisse, quem copiou a sessao continuaria dentro.
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: renovada.body.refreshToken })
      .expect(401);

    const evento = await db.auditLog.findFirst({
      where: { action: 'auth.refresh_reuse_detected' },
      orderBy: { id: 'desc' },
    });
    expect(evento).not.toBeNull();
  }, 30_000);
});

describe('confirmacao de leitura', () => {
  it('marca a mensagem do atendimento como lida e nao marca as proprias', async () => {
    const chamado = await request(app.getHttpServer())
      .post('/tickets')
      .set(comToken(sessaoA))
      .send({ canal: 'suporte', assunto: 'Leitura' })
      .expect(201);

    const minha = await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/messages`)
      .set(comToken(sessaoA))
      .send({ texto: 'ola' })
      .expect(201);

    // Mensagem do sistema, que o cliente pode marcar como lida.
    const doSistema = await db.message.create({
      data: {
        ticketId: chamado.body.id,
        senderKind: 'system',
        kind: 'sistema',
        body: 'Recebemos seu chamado.',
      },
    });

    const r = await request(app.getHttpServer())
      .post(`/tickets/${chamado.body.id}/read`)
      .set(comToken(sessaoA))
      .send({ mensagemIds: [doSistema.id, minha.body.id] })
      .expect(200);

    // Ninguem "le" a propria mensagem: isso faria a confirmacao de leitura mentir.
    expect(r.body.marcadas).toBe(1);
  }, 30_000);
});
