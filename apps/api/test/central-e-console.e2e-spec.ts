/**
 * Login do console com `STAFF_MFA=false`. Contra o Postgres e o Redis do
 * docker-compose, com os dados do seed — nada de mock de banco (CLAUDE.md).
 *
 * A entrada do assinante pela Central (`/auth/central`) nao tem e2e: ela confere a
 * senha no IXC de producao, e teste automatico nao pode consultar cadastro de
 * cliente real. A regra fica em `central.real.test.ts`.
 */
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { limparLimites, subirApi } from './ajuda';

let app: INestApplication;
let db: PrismaClient;

beforeAll(async () => {
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  await limparLimites(process.env.REDIS_URL!);
  app = await subirApi();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await db?.$disconnect();
});

describe('login do console com STAFF_MFA desligado', () => {
  it('a senha sozinha ja devolve a sessao, e a auditoria diz que foi sem MFA', async () => {
    await limparLimites(process.env.REDIS_URL!);

    const r = await request(app.getHttpServer())
      .post('/staff/login')
      .send({ email: 'admin', senha: 'admin' })
      .expect(201);

    expect(r.body.accessToken).toBeTruthy();
    expect(r.body.atendente.papel).toBe('admin');
    expect(r.body.precisaDeTotp).toBeUndefined();

    const login = await db.auditLog.findFirst({
      where: { action: 'staff.login' },
      orderBy: { id: 'desc' },
    });
    // Sem isto, a cadeia nao distinguiria acesso com e sem segundo fator — e a
    // pergunta "quem entrou sem MFA?" nao teria resposta no dia em que precisar.
    expect((login?.after as { mfa?: boolean } | null)?.mfa).toBe(false);
  });

  it('senha errada continua sendo recusada', async () => {
    await limparLimites(process.env.REDIS_URL!);
    await request(app.getHttpServer())
      .post('/staff/login')
      .send({ email: 'admin', senha: 'admin-errado' })
      .expect(401);
  });
});
