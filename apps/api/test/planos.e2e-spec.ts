/**
 * Planos editáveis pelo console (28/09/2026, migration 019).
 *
 * Contra o Postgres e o Redis do docker-compose — nada de mock de banco (CLAUDE.md).
 *
 * O que estes testes protegem:
 *
 *   - o que o console grava é o que a vitrine do app mostra: nome, subtítulo,
 *     preço, destaques e ordem;
 *   - "tirar da vitrine" e excluir somem com o plano do app;
 *   - só quem tem `plan.write` mexe, e toda mudança deixa elo no `audit_log` com o
 *     antes e o depois (preço mudado sem rastro é reclamação sem resposta).
 *
 * Tudo o que o teste cria sai da base no `afterAll`, pela conexão de dono.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AtendenteAuthService } from '../src/atendente/atendente-auth.service';
import { clientesDoSeed, entrar, limparLimites, subirApi } from './ajuda';

let app: INestApplication;
let db: PrismaClient;
let tokenDoAdmin: string;
let tokenDoSuporte: string;
let tokenDoCliente: string;

const criados = { contas: [] as string[], planos: [] as string[] };
const sufixo = () => randomUUID().slice(0, 8);
const como = (token: string) => ({ authorization: `Bearer ${token}` });

async function contaDoConsole(papel: string): Promise<string> {
  const role = await db.role.findUniqueOrThrow({ where: { key: papel } });
  const email = `plano-${papel}-${sufixo()}@updown.net.br`;
  const conta = await db.staffUser.create({
    data: {
      roleId: role.id,
      email,
      name: `Teste de plano (${papel})`,
      passwordHash: await AtendenteAuthService.gerarHash('senha-de-teste-123'),
    },
  });
  criados.contas.push(conta.id);
  await limparLimites(process.env.REDIS_URL!);
  const r = await request(app.getHttpServer())
    .post('/staff/login')
    .send({ email, senha: 'senha-de-teste-123' })
    .expect(201);
  return r.body.accessToken as string;
}

async function criar(dados: Record<string, unknown> = {}) {
  const r = await request(app.getHttpServer())
    .post('/staff/admin/plans')
    .set(como(tokenDoAdmin))
    .send({
      nome: `Plano ${sufixo()}`,
      descidaMbps: 850,
      subidaMbps: 425,
      mensalidadeCentavos: 11990,
      ...dados,
    })
    .expect(201);
  criados.planos.push(r.body.id);
  return r.body as { id: string; nome: string; ativo: boolean; destaques: string[] };
}

async function vitrine() {
  const r = await request(app.getHttpServer()).get('/content/plans').set(como(tokenDoCliente)).expect(200);
  return r.body as {
    planos: { id: string; nome: string; subtitulo: string | null; mensalidadeCentavos: number; destaques: string[] }[];
    urlDoSite: string;
  };
}

beforeAll(async () => {
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  await limparLimites(process.env.REDIS_URL!);
  app = await subirApi();
  tokenDoAdmin = await contaDoConsole('admin');
  tokenDoSuporte = await contaDoConsole('suporte');
  const { pessoaA } = await clientesDoSeed(db);
  tokenDoCliente = (await entrar(app, pessoaA)).accessToken;
}, 60_000);

afterAll(async () => {
  if (criados.planos.length) await db.plan.deleteMany({ where: { id: { in: criados.planos } } });
  if (criados.contas.length) await db.staffUser.deleteMany({ where: { id: { in: criados.contas } } });
  await app?.close();
  await db?.$disconnect();
});

describe('planos pelo console', () => {
  it('o que o console cadastra aparece na vitrine do app', async () => {
    const p = await criar({
      subtitulo: 'Wi-Fi na casa toda com 3 roteadores',
      destaques: ['Wi-Fi 6', 'Wi-Fi 6 ', '100% fibra óptica'],
    });
    // Repetida sai: cada uma vira um check no cartão.
    expect(p.destaques).toEqual(['Wi-Fi 6', '100% fibra óptica']);

    const v = await vitrine();
    const noApp = v.planos.find((x) => x.id === p.id);
    expect(noApp?.subtitulo).toBe('Wi-Fi na casa toda com 3 roteadores');
    expect(noApp?.destaques).toEqual(['Wi-Fi 6', '100% fibra óptica']);
    expect(v.urlDoSite).toMatch(/^https:\/\/.+\/planos$/);
  });

  it('mudar o preço vale na hora e deixa o antes e o depois no audit_log', async () => {
    const p = await criar();
    await request(app.getHttpServer())
      .patch(`/staff/admin/plans/${p.id}`)
      .set(como(tokenDoAdmin))
      .send({ mensalidadeCentavos: 12990 })
      .expect(200);

    expect((await vitrine()).planos.find((x) => x.id === p.id)?.mensalidadeCentavos).toBe(12990);

    const elo = await db.auditLog.findFirstOrThrow({
      where: { entity: 'plan', entityId: p.id, action: 'plan.update' },
    });
    expect(elo.before).toMatchObject({ mensalidade_centavos: 11990 });
    expect(elo.after).toMatchObject({ mensalidade_centavos: 12990 });
  });

  it('tirar da vitrine e excluir somem com o plano do app', async () => {
    const fora = await criar();
    const excluido = await criar();

    await request(app.getHttpServer())
      .patch(`/staff/admin/plans/${fora.id}`)
      .set(como(tokenDoAdmin))
      .send({ ativo: false })
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/staff/admin/plans/${excluido.id}`)
      .set(como(tokenDoAdmin))
      .expect(204);

    const ids = (await vitrine()).planos.map((x) => x.id);
    expect(ids).not.toContain(fora.id);
    expect(ids).not.toContain(excluido.id);

    // Fora da vitrine continua no console; excluído não.
    const r = await request(app.getHttpServer()).get('/staff/admin/plans').set(como(tokenDoAdmin)).expect(200);
    const noConsole = (r.body as { id: string }[]).map((x) => x.id);
    expect(noConsole).toContain(fora.id);
    expect(noConsole).not.toContain(excluido.id);
  });

  it('recusa preço ilegível e quem não tem plan.write', async () => {
    await request(app.getHttpServer())
      .post('/staff/admin/plans')
      .set(como(tokenDoAdmin))
      .send({ nome: 'Plano sem velocidade', descidaMbps: 0, subidaMbps: 0, mensalidadeCentavos: 9990 })
      .expect(400);

    await request(app.getHttpServer()).get('/staff/admin/plans').set(como(tokenDoSuporte)).expect(403);
  });
});
