/**
 * Departamento do atendente (§6.2, invariante 6).
 *
 * Contra o Postgres e o Redis do docker-compose, com os dados do seed — nada de mock
 * de banco (CLAUDE.md).
 *
 * O que estes testes protegem:
 *
 *   - a fila do console mostra só os chamados dos departamentos do papel. Antes da
 *     migration 016, `ticket.read` valia por "leia a conversa de todo assinante";
 *   - pedir a fila de um departamento alheio **recusa com nome** (403), em vez de
 *     devolver lista vazia — "não tem nada" e "não é com você" são respostas
 *     diferentes, e só a segunda faz a pessoa procurar quem atende;
 *   - chamado de outro departamento responde 404 na leitura e no envio de mensagem,
 *     pelo mesmo motivo de sempre: 403 confirmaria que aquele chamado existe;
 *   - a ficha do cliente — linha do tempo de auditoria e documento revelado — exige
 *     que o assinante tenha atendimento no departamento de quem está pedindo. A
 *     permissão `doc.reveal` responde "pode ver documento?"; isto responde "de quem".
 *
 * As contas criadas aqui saem no `afterAll`. Nenhum papel do seed é alterado.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { limparLimites, subirApi } from './ajuda';

const SENHA = 'senha-de-teste-123';

let app: INestApplication;
let db: PrismaClient;
let tokenDoAdmin: string;
let tokenDoSuporte: string;
let tokenDoFinanceiro: string;

/** Chamados e clientes do seed, escolhidos pelo que cada teste precisa provar. */
let chamadoDeSuporte: { id: string; customerId: string };
let chamadoForaDoSuporte: { id: string; canal: string };
let clienteSemSuporte: string;
let clienteSemFinanceiro: string;

/**
 * Um assinante que NÃO tem chamado nenhum no canal dado.
 *
 * O vínculo que a API exige é o atendimento, não o canal do chamado que abriu a tela:
 * escolher "o cliente do chamado financeiro" faria o teste passar por acidente no dia
 * em que esse mesmo cliente tivesse um chamado de suporte também — que é exatamente o
 * caso do seed atual, onde um cliente concentra quase toda a base.
 */
async function clienteSemChamadoEm(canal: string): Promise<string | null> {
  const clientes = await db.ticket.findMany({ select: { customerId: true }, distinct: ['customerId'] });
  for (const { customerId } of clientes) {
    const quantos = await db.ticket.count({ where: { customerId, channel: canal } });
    if (quantos === 0) return customerId;
  }
  return null;
}

const criadas: string[] = [];

async function entrar(email: string, senha: string): Promise<string> {
  await limparLimites(process.env.REDIS_URL!);
  const r = await request(app.getHttpServer())
    .post('/staff/login')
    .send({ email, senha })
    .expect(201);
  return r.body.accessToken as string;
}

async function contaCom(papel: string): Promise<string> {
  const email = `dept-${randomUUID().slice(0, 8)}@updown.net.br`;
  const r = await request(app.getHttpServer())
    .post('/staff/users')
    .set('authorization', `Bearer ${tokenDoAdmin}`)
    .send({ nome: `Atendente de ${papel}`, email, papel, senha: SENHA })
    .expect(201);
  criadas.push(r.body.id);
  return entrar(email, SENHA);
}

beforeAll(async () => {
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  await limparLimites(process.env.REDIS_URL!);
  app = await subirApi();

  tokenDoAdmin = await entrar('admin', 'admin');
  tokenDoSuporte = await contaCom('suporte');
  tokenDoFinanceiro = await contaCom('financeiro');

  const suporte = await db.ticket.findFirst({
    where: { channel: 'suporte', status: { not: 'fechado' } },
    select: { id: true, customerId: true },
  });
  const fora = await db.ticket.findFirst({
    where: { channel: { not: 'suporte' }, status: { not: 'fechado' } },
    select: { id: true, channel: true },
  });
  const semSuporte = await clienteSemChamadoEm('suporte');
  const semFinanceiro = await clienteSemChamadoEm('financeiro');

  if (!suporte || !fora || !semSuporte || !semFinanceiro) {
    throw new Error(
      'O seed precisa ter chamado aberto de suporte, chamado aberto de outro canal ' +
        'e assinantes sem chamado de suporte e sem chamado de financeiro. Rode `pnpm db:seed`.',
    );
  }

  chamadoDeSuporte = suporte;
  chamadoForaDoSuporte = fora;
  clienteSemSuporte = semSuporte;
  clienteSemFinanceiro = semFinanceiro;
}, 90_000);

afterAll(async () => {
  if (criadas.length > 0) await db.staffUser.deleteMany({ where: { id: { in: criadas } } });
  await app?.close();
  await db?.$disconnect();
});

describe('a sessão diz qual é o departamento', () => {
  it('o token do suporte volta com o departamento do papel', async () => {
    await limparLimites(process.env.REDIS_URL!);
    const email = `dept-${randomUUID().slice(0, 8)}@updown.net.br`;
    const criada = await request(app.getHttpServer())
      .post('/staff/users')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .send({ nome: 'Conta de vendas', email, papel: 'vendas', senha: SENHA })
      .expect(201);
    criadas.push(criada.body.id);

    // O papel `vendas` do seed atende vendas e indicações — o console monta os
    // filtros da fila a partir desta lista.
    expect(criada.body.canais).toEqual(['vendas', 'indicacoes']);

    await limparLimites(process.env.REDIS_URL!);
    const sessao = await request(app.getHttpServer())
      .post('/staff/login')
      .send({ email, senha: SENHA })
      .expect(201);
    expect(sessao.body.atendente.canais).toEqual(['vendas', 'indicacoes']);
  });

  it('o administrador atende todos', async () => {
    const r = await request(app.getHttpServer())
      .get('/staff/roles')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .expect(200);
    const admin = r.body.find((p: { chave: string }) => p.chave === 'admin');
    expect(admin.canais).toEqual(['*']);
  });
});

describe('fila do console', () => {
  it('o administrador vê a fila inteira', async () => {
    const r = await request(app.getHttpServer())
      .get('/tickets/queue?limite=50')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .expect(200);

    const canais = new Set(r.body.map((i: { canal: string }) => i.canal));
    expect(canais.size).toBeGreaterThan(1);
  });

  it('o suporte só vê o que é do suporte', async () => {
    const r = await request(app.getHttpServer())
      .get('/tickets/queue?limite=50')
      .set('authorization', `Bearer ${tokenDoSuporte}`)
      .expect(200);

    expect(r.body.length).toBeGreaterThan(0);
    expect([...new Set(r.body.map((i: { canal: string }) => i.canal))]).toEqual(['suporte']);
  });

  it('filtrar pelo departamento alheio recusa, e a recusa diz o nome', async () => {
    const r = await request(app.getHttpServer())
      .get('/tickets/queue?canal=financeiro&limite=50')
      .set('authorization', `Bearer ${tokenDoSuporte}`)
      .expect(403);

    // Sem o nome do departamento na mensagem, a pessoa volta a achar que é defeito.
    expect(r.body.mensagem).toContain('Financeiro');
  });

  it('filtrar pelo próprio departamento continua funcionando', async () => {
    await request(app.getHttpServer())
      .get('/tickets/queue?canal=suporte&limite=50')
      .set('authorization', `Bearer ${tokenDoSuporte}`)
      .expect(200);
  });
});

describe('chamado de outro departamento', () => {
  it('não abre — e responde 404, não 403', async () => {
    // 403 confirmaria que aquele chamado existe. Mesma doutrina do chamado de outro
    // cliente: quem não devia ver não descobre nem que há o que ver.
    await request(app.getHttpServer())
      .get(`/tickets/${chamadoForaDoSuporte.id}`)
      .set('authorization', `Bearer ${tokenDoSuporte}`)
      .expect(404);
  });

  it('não entrega a conversa', async () => {
    await request(app.getHttpServer())
      .get(`/tickets/${chamadoForaDoSuporte.id}/messages?limite=10`)
      .set('authorization', `Bearer ${tokenDoSuporte}`)
      .expect(404);
  });

  it('não aceita resposta', async () => {
    await request(app.getHttpServer())
      .post(`/tickets/${chamadoForaDoSuporte.id}/messages`)
      .set('authorization', `Bearer ${tokenDoSuporte}`)
      .send({ texto: 'não era para esta mensagem existir', midiaIds: [] })
      .expect(404);
  });

  it('e a mensagem recusada não entra na conversa', async () => {
    // O 404 acima poderia ser a resposta depois de a linha já ter sido gravada. Este
    // teste é o que separa "recusou" de "recusou e não escreveu".
    const quantas = await db.message.count({
      where: { ticketId: chamadoForaDoSuporte.id, body: 'não era para esta mensagem existir' },
    });
    expect(quantas).toBe(0);
  });

  it('o chamado do próprio departamento abre normalmente', async () => {
    await request(app.getHttpServer())
      .get(`/tickets/${chamadoDeSuporte.id}`)
      .set('authorization', `Bearer ${tokenDoSuporte}`)
      .expect(200);
  });
});

describe('ficha do cliente', () => {
  it('a linha do tempo exige atendimento no departamento', async () => {
    const r = await request(app.getHttpServer())
      .get(`/staff/customers/${clienteSemSuporte}/audit`)
      .set('authorization', `Bearer ${tokenDoSuporte}`)
      .expect(403);

    expect(r.body.mensagem).toContain('departamento');
  });

  it('o cliente do próprio departamento tem linha do tempo', async () => {
    const r = await request(app.getHttpServer())
      .get(`/staff/customers/${chamadoDeSuporte.customerId}/audit`)
      .set('authorization', `Bearer ${tokenDoSuporte}`)
      .expect(200);

    expect(r.body.cadeiaIntegra).toBe(true);
  });

  it('`doc.reveal` não vale para cliente de outro departamento', async () => {
    // O papel `financeiro` TEM `doc.reveal` — o que falta é o vínculo com o cliente.
    // É a diferença entre "pode ver documento?" e "documento de quem?".
    await request(app.getHttpServer())
      .post(`/staff/customers/${clienteSemFinanceiro}/reveal-document`)
      .set('authorization', `Bearer ${tokenDoFinanceiro}`)
      .send({ justificativa: 'conferência de cadastro para cobrança' })
      .expect(403);
  });

  it('e a recusa não deixa `doc.reveal` na auditoria', async () => {
    // Revelação que não aconteceu não pode aparecer na cadeia: quem auditar depois
    // leria "o financeiro viu o documento" de um documento que ninguém viu.
    const elos = await db.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM audit_log
       WHERE action = 'doc.reveal'
         AND entity_id = ${clienteSemFinanceiro}::uuid
         AND occurred_at > now() - interval '5 minutes'`;
    expect(Number(elos[0]!.n)).toBe(0);
  });

  it('o administrador continua alcançando qualquer cliente', async () => {
    await request(app.getHttpServer())
      .get(`/staff/customers/${clienteSemSuporte}/audit`)
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .expect(200);
  });
});
