/**
 * Campanhas da home do app (25/09/2026).
 *
 * Contra o Postgres, o Redis e o MinIO do docker-compose — nada de mock de banco
 * (CLAUDE.md). A imagem sobe de verdade pela URL assinada, como o navegador do
 * painel faz.
 *
 * O que estes testes protegem:
 *
 *   - publicar exige a imagem no armazenamento, e imagem de verdade (magic bytes);
 *   - o app só recebe o que está publicado e dentro do período, na ordem do painel;
 *   - cada ponta só abre para quem é dela (painel para `campaign.write`, app para
 *     assinante), e toda escrita deixa elo no `audit_log`.
 *
 * Tudo o que o teste cria sai da base no `afterAll`, pela conexão de dono.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AtendenteAuthService } from '../src/atendente/atendente-auth.service';
import { PNG_DE_TESTE, clientesDoSeed, comToken, entrar, limparLimites, subirApi } from './ajuda';

let app: INestApplication;
let db: PrismaClient;
let tokenDoAdmin: string;
let tokenDoCliente: string;

const criados = { contas: [] as string[], campanhas: [] as string[] };
const sufixo = () => randomUUID().slice(0, 8);
const comoAdmin = () => ({ authorization: `Bearer ${tokenDoAdmin}` });

async function entrarNoConsole(email: string, senha: string): Promise<string> {
  await limparLimites(process.env.REDIS_URL!);
  const r = await request(app.getHttpServer()).post('/staff/login').send({ email, senha }).expect(201);
  return r.body.accessToken as string;
}

async function contaDoConsole(papel: string): Promise<string> {
  const role = await db.role.findUniqueOrThrow({ where: { key: papel } });
  const email = `campanha-${papel}-${sufixo()}@updown.net.br`;
  const conta = await db.staffUser.create({
    data: {
      roleId: role.id,
      email,
      name: `Teste de campanha (${papel})`,
      passwordHash: await AtendenteAuthService.gerarHash('senha-de-teste-123'),
    },
  });
  criados.contas.push(conta.id);
  return entrarNoConsole(email, 'senha-de-teste-123');
}

async function criar(dados: Record<string, unknown>) {
  const r = await request(app.getHttpServer())
    .post('/staff/admin/campaigns')
    .set(comoAdmin())
    .send({ tipo: 'marketing', titulo: `Campanha ${sufixo()}`, ...dados })
    .expect(201);
  criados.campanhas.push(r.body.id);
  return r.body as { id: string; situacao: string; ordem: number };
}

async function subirImagem(id: string, conteudo: Buffer, contentType = 'image/png') {
  const r = await request(app.getHttpServer())
    .post(`/staff/admin/campaigns/${id}/image`)
    .set(comoAdmin())
    .send({ contentType, tamanhoBytes: conteudo.length })
    .expect(201);
  const put = await fetch(r.body.url as string, {
    method: 'PUT',
    headers: { 'content-type': contentType },
    body: conteudo,
  });
  expect(put.ok).toBe(true);
}

const publicar = (id: string) =>
  request(app.getHttpServer()).patch(`/staff/admin/campaigns/${id}`).set(comoAdmin()).send({ publicada: true });

beforeAll(async () => {
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  await limparLimites(process.env.REDIS_URL!);
  app = await subirApi();
  tokenDoAdmin = await contaDoConsole('admin');
  const { pessoaA } = await clientesDoSeed(db);
  tokenDoCliente = (await entrar(app, pessoaA)).accessToken;
}, 60_000);

afterAll(async () => {
  if (criados.campanhas.length) await db.campaign.deleteMany({ where: { id: { in: criados.campanhas } } });
  if (criados.contas.length) await db.staffUser.deleteMany({ where: { id: { in: criados.contas } } });
  await app?.close();
  await db?.$disconnect();
});

describe('publicar campanha', () => {
  it('nasce rascunho e não publica sem imagem', async () => {
    const c = await criar({ tipo: 'manutencao', titulo: 'Manutenção no Centro' });
    expect(c.situacao).toBe('rascunho');

    const r = await publicar(c.id).expect(400);
    expect(r.body.mensagem).toContain('Envie a imagem');
  });

  it('recusa arquivo que não é imagem, mesmo enviado como image/png', async () => {
    const c = await criar({});
    await subirImagem(c.id, Buffer.from('%PDF-1.4 isto nao e imagem'));

    const r = await publicar(c.id).expect(400);
    expect(r.body.mensagem).toContain('não é uma imagem');
  });

  it('com a imagem, vai ao ar e deixa elo no audit_log', async () => {
    const c = await criar({ tipo: 'sorteio', acao: 'sorteio' });
    await subirImagem(c.id, PNG_DE_TESTE);

    const r = await publicar(c.id).expect(200);
    expect(r.body.situacao).toBe('no_ar');
    expect(r.body.imagemUrl).toBeTruthy();

    const elos = await db.auditLog.findMany({
      where: { entity: 'campaign', entityId: c.id },
      select: { action: true },
    });
    expect(elos.map((e) => e.action)).toEqual(
      expect.arrayContaining(['campaign.create', 'campaign.upload', 'campaign.publish']),
    );
  });

  it('ação "link" exige https', async () => {
    await request(app.getHttpServer())
      .post('/staff/admin/campaigns')
      .set(comoAdmin())
      .send({ tipo: 'marketing', titulo: 'Promoção', acao: 'link', link: 'http://updown.com.br' })
      .expect(400);
  });
});

describe('campanhas no app', () => {
  it('só o que está publicado e dentro do período, na ordem do painel', async () => {
    const segunda = await criar({ titulo: `Segunda ${sufixo()}`, ordem: 2 });
    const primeira = await criar({ tipo: 'manutencao', titulo: `Primeira ${sufixo()}`, ordem: 1 });
    const futura = await criar({
      titulo: `Futura ${sufixo()}`,
      comecaEm: new Date(Date.now() + 7 * 86400_000).toISOString(),
    });
    const rascunho = await criar({ titulo: `Rascunho ${sufixo()}` });
    for (const c of [segunda, primeira, futura, rascunho]) await subirImagem(c.id, PNG_DE_TESTE);
    for (const c of [segunda, primeira, futura]) await publicar(c.id).expect(200);

    const r = await request(app.getHttpServer())
      .get('/content/campaigns')
      .set(comToken({ accessToken: tokenDoCliente } as never))
      .expect(200);

    const ids = (r.body as { id: string }[]).map((c) => c.id);
    expect(ids).toContain(primeira.id);
    expect(ids).toContain(segunda.id);
    expect(ids).not.toContain(futura.id);
    expect(ids).not.toContain(rascunho.id);
    expect(ids.indexOf(primeira.id)).toBeLessThan(ids.indexOf(segunda.id));

    // A URL assinada abre a imagem de verdade.
    const item = (r.body as { id: string; imagemUrl: string }[]).find((c) => c.id === primeira.id)!;
    const imagem = await fetch(item.imagemUrl);
    expect(imagem.ok).toBe(true);
  });

  it('excluída some do app na hora', async () => {
    const c = await criar({});
    await subirImagem(c.id, PNG_DE_TESTE);
    await publicar(c.id).expect(200);
    await request(app.getHttpServer()).delete(`/staff/admin/campaigns/${c.id}`).set(comoAdmin()).expect(204);

    const r = await request(app.getHttpServer())
      .get('/content/campaigns')
      .set(comToken({ accessToken: tokenDoCliente } as never))
      .expect(200);
    expect((r.body as { id: string }[]).map((x) => x.id)).not.toContain(c.id);
  });
});

describe('quem entra em cada ponta', () => {
  it('assinante não abre o painel; atendente sem campaign.write também não', async () => {
    await request(app.getHttpServer())
      .get('/staff/admin/campaigns')
      .set(comToken({ accessToken: tokenDoCliente } as never))
      .expect((r) => expect([401, 403]).toContain(r.status));

    const atendente = await contaDoConsole('suporte');
    await request(app.getHttpServer())
      .get('/staff/admin/campaigns')
      .set({ authorization: `Bearer ${atendente}` })
      .expect(403);
  });

  it('a rota do app é só de assinante', async () => {
    await request(app.getHttpServer()).get('/content/campaigns').set(comoAdmin()).expect(403);
  });
});
