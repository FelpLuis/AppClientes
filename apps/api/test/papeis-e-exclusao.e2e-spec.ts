/**
 * Papéis de acesso pelo painel e exclusão lógica (24/09/2026).
 *
 * Contra o Postgres e o Redis do docker-compose, com os dados do seed — nada de mock
 * de banco (CLAUDE.md).
 *
 * O que estes testes protegem:
 *
 *   - papel só com permissão do catálogo; editar o papel derruba a sessão aberta de
 *     quem o usa (o token de 8 h carrega as permissões dentro);
 *   - papel com conta não é excluído, e excluído some da lista e segura a chave;
 *   - o administrador não tira de si mesmo o poder de administrar;
 *   - excluir vídeo, oferta e sorteio tira do painel, mantém a linha e deixa elo no
 *     `audit_log`.
 *
 * Tudo o que o teste cria usa nome sorteado e sai da base no `afterAll`, pela conexão
 * de dono — o serviço nunca apaga.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AtendenteAuthService } from '../src/atendente/atendente-auth.service';
import { limparLimites, subirApi } from './ajuda';

let app: INestApplication;
let db: PrismaClient;
let tokenDoAdmin: string;

const criados = { contas: [] as string[], papeis: [] as string[], videos: [] as string[], ofertas: [] as string[], sorteios: [] as string[] };

const sufixo = () => randomUUID().slice(0, 8);

async function entrar(email: string, senha: string): Promise<string> {
  await limparLimites(process.env.REDIS_URL!);
  const r = await request(app.getHttpServer()).post('/staff/login').send({ email, senha }).expect(201);
  return r.body.accessToken as string;
}

const comoAdmin = () => ({ authorization: `Bearer ${tokenDoAdmin}` });

async function criarPapel(permissoes: string[] = ['ticket.read']) {
  const chave = `teste-${sufixo()}`;
  const r = await request(app.getHttpServer())
    .post('/staff/roles')
    .set(comoAdmin())
    .send({ chave, nome: 'Papel de teste', permissoes, canais: ['suporte'] })
    .expect(201);
  const papel = await db.role.findUniqueOrThrow({ where: { key: chave } });
  criados.papeis.push(papel.id);
  return r.body as { chave: string };
}

beforeAll(async () => {
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  await limparLimites(process.env.REDIS_URL!);
  app = await subirApi();
  // Administrador proprio do teste, e nao a conta `admin` do seed: a senha dela e
  // trocada antes de qualquer uso de verdade, e o teste nao pode depender disso.
  const papelAdmin = await db.role.findUniqueOrThrow({ where: { key: 'admin' } });
  const email = `admin-teste-${sufixo()}@updown.net.br`;
  const conta = await db.staffUser.create({
    data: {
      roleId: papelAdmin.id,
      email,
      name: 'Administrador do teste',
      passwordHash: await AtendenteAuthService.gerarHash('senha-de-teste-123'),
    },
  });
  criados.contas.push(conta.id);
  tokenDoAdmin = await entrar(email, 'senha-de-teste-123');
}, 60_000);

afterAll(async () => {
  if (criados.contas.length) await db.staffUser.deleteMany({ where: { id: { in: criados.contas } } });
  if (criados.papeis.length) await db.role.deleteMany({ where: { id: { in: criados.papeis } } });
  if (criados.videos.length) await db.video.deleteMany({ where: { id: { in: criados.videos } } });
  if (criados.ofertas.length) await db.offer.deleteMany({ where: { id: { in: criados.ofertas } } });
  if (criados.sorteios.length) await db.raffle.deleteMany({ where: { id: { in: criados.sorteios } } });
  await app?.close();
  await db?.$disconnect();
});

describe('papéis de acesso', () => {
  it('recusa permissão fora do catálogo', async () => {
    await request(app.getHttpServer())
      .post('/staff/roles')
      .set(comoAdmin())
      .send({ chave: `teste-${sufixo()}`, nome: 'Inventado', permissoes: ['doc.revela'], canais: [] })
      .expect(400);
  });

  it('editar o papel derruba a sessão de quem o usa e fica na auditoria', async () => {
    const papel = await criarPapel();
    const email = `teste-${sufixo()}@updown.net.br`;
    const conta = await request(app.getHttpServer())
      .post('/staff/users')
      .set(comoAdmin())
      .send({ nome: 'Conta de teste', email, papel: papel.chave, senha: 'senha-de-teste-123' })
      .expect(201);
    criados.contas.push(conta.body.id);

    const tokenDaConta = await entrar(email, 'senha-de-teste-123');
    await request(app.getHttpServer()).get('/tickets/queue').set('authorization', `Bearer ${tokenDaConta}`).expect(200);

    // O corte compara segundos: sem esta espera, o token e o corte caem no mesmo segundo.
    await new Promise((r) => setTimeout(r, 1100));
    const editado = await request(app.getHttpServer())
      .patch(`/staff/roles/${papel.chave}`)
      .set(comoAdmin())
      .send({ nome: 'Papel de teste editado', permissoes: ['ticket.read', 'ticket.reply'] })
      .expect(200);
    expect(editado.body.permissoes).toEqual(['ticket.read', 'ticket.reply']);

    await request(app.getHttpServer()).get('/tickets/queue').set('authorization', `Bearer ${tokenDaConta}`).expect(401);

    const elo = await db.auditLog.findFirst({
      where: { action: 'staff.role_updated' },
      orderBy: { id: 'desc' },
    });
    expect(JSON.stringify(elo?.after)).toContain('ticket.reply');
  });

  it('não exclui papel com conta; vazio, some da lista e segura a chave', async () => {
    const papel = await criarPapel();
    const conta = await request(app.getHttpServer())
      .post('/staff/users')
      .set(comoAdmin())
      .send({ nome: 'Conta de teste', email: `teste-${sufixo()}@updown.net.br`, papel: papel.chave, senha: 'senha-de-teste-123' })
      .expect(201);
    criados.contas.push(conta.body.id);

    const recusa = await request(app.getHttpServer()).delete(`/staff/roles/${papel.chave}`).set(comoAdmin()).expect(409);
    expect(recusa.body.mensagem).toContain('1 conta');

    await request(app.getHttpServer()).delete(`/staff/users/${conta.body.id}`).set(comoAdmin()).expect(204);
    await request(app.getHttpServer()).delete(`/staff/roles/${papel.chave}`).set(comoAdmin()).expect(204);

    const lista = await request(app.getHttpServer()).get('/staff/roles').set(comoAdmin()).expect(200);
    expect((lista.body as { chave: string }[]).map((p) => p.chave)).not.toContain(papel.chave);

    const linha = await db.role.findUniqueOrThrow({ where: { key: papel.chave } });
    expect(linha.deletedAt).not.toBeNull();

    await request(app.getHttpServer())
      .post('/staff/roles')
      .set(comoAdmin())
      .send({ chave: papel.chave, nome: 'De novo', permissoes: ['ticket.read'], canais: [] })
      .expect(409);
  });

  it('o administrador não tira do próprio papel o poder de administrar', async () => {
    const r = await request(app.getHttpServer())
      .patch('/staff/roles/admin')
      .set(comoAdmin())
      .send({ permissoes: ['ticket.read'] })
      .expect(403);
    expect(r.body.mensagem).toContain('próprio papel');
    const admin = await db.role.findUniqueOrThrow({ where: { key: 'admin' } });
    expect(admin.permissions).toEqual(['*']);
  });
});

describe('exclusão pelo painel', () => {
  it('vídeo excluído sai do painel, fica no banco e na auditoria', async () => {
    const v = await request(app.getHttpServer())
      .post('/staff/admin/videos')
      .set(comoAdmin())
      .send({ titulo: `Vídeo de teste ${sufixo()}`, categoria: 'suporte' })
      .expect(201);
    criados.videos.push(v.body.id);

    await request(app.getHttpServer()).delete(`/staff/admin/videos/${v.body.id}`).set(comoAdmin()).expect(204);

    const lista = await request(app.getHttpServer()).get('/staff/admin/videos').set(comoAdmin()).expect(200);
    expect((lista.body as { id: string }[]).map((x) => x.id)).not.toContain(v.body.id);
    expect((await db.video.findUniqueOrThrow({ where: { id: v.body.id } })).deletedAt).not.toBeNull();
    expect(await db.auditLog.count({ where: { action: 'video.delete', entityId: v.body.id } })).toBe(1);

    // Excluir de novo é 404: não existe mais para o painel.
    await request(app.getHttpServer()).delete(`/staff/admin/videos/${v.body.id}`).set(comoAdmin()).expect(404);
  });

  it('oferta excluída sai do painel', async () => {
    const parceiro = await db.partner.findFirstOrThrow({ where: { deletedAt: null, status: 'ativo' } });
    const agora = Date.now();
    const o = await request(app.getHttpServer())
      .post('/staff/admin/offers')
      .set(comoAdmin())
      .send({
        parceiroId: parceiro.id,
        titulo: `Oferta de teste ${sufixo()}`,
        regrasMd: 'Válido no balcão.',
        tipoDeDesconto: 'percentual',
        valorDoDesconto: 10,
        comecaEm: new Date(agora).toISOString(),
        terminaEm: new Date(agora + 86_400_000).toISOString(),
      })
      .expect(201);
    criados.ofertas.push(o.body.id);

    await request(app.getHttpServer()).delete(`/staff/admin/offers/${o.body.id}`).set(comoAdmin()).expect(204);

    const lista = await request(app.getHttpServer()).get('/staff/admin/offers').set(comoAdmin()).expect(200);
    expect((lista.body as { id: string }[]).map((x) => x.id)).not.toContain(o.body.id);
  });

  it('sorteio excluído sai do console', async () => {
    const s = await request(app.getHttpServer())
      .post('/staff/admin/raffles')
      .set(comoAdmin())
      .send({
        titulo: `Sorteio de teste ${sufixo()}`,
        premio: 'Um mês grátis',
        regrasMd: 'Regras do sorteio de teste, só para o e2e.',
        sorteioEm: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        valendo: false,
      })
      .expect(201);
    criados.sorteios.push(s.body.id);

    await request(app.getHttpServer()).delete(`/staff/admin/raffles/${s.body.id}`).set(comoAdmin()).expect(204);

    const lista = await request(app.getHttpServer()).get('/staff/raffles').set(comoAdmin()).expect(200);
    expect((lista.body as { id: string }[]).map((x) => x.id)).not.toContain(s.body.id);
  });
});
