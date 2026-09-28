/**
 * Troca da senha do app (a senha da Central do Assinante, gravada no IXC).
 *
 * Contra o Postgres e o Redis do docker-compose — nada de mock de banco. A única
 * peça trocada é a porta da Central: a de verdade grava no IXC de produção, e teste
 * automático não pode mexer em cadastro de cliente real. A regra do adaptador tem
 * teste próprio em `central.troca-de-senha.test.ts`.
 *
 * O que estes testes protegem:
 *   - a senha atual errada não troca nada e vira 403 (não 401: o app renovaria e
 *     repetiria a conferência no IXC);
 *   - a troca derruba as sessões dos outros aparelhos e mantém a deste;
 *   - o duplo toque com a mesma chave chama o IXC uma vez só;
 *   - nenhuma das duas senhas aparece no `audit_log`.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CENTRAL } from '../src/integracoes/integracoes.module';
import type { CentralPort, ResultadoDaTrocaDeSenha } from '../src/integracoes/portas';
import { clientesDoSeed, comToken, entrar, limparLimites, subirApi, type ClienteDeTeste } from './ajuda';

const SENHA_ATUAL = 'Atual2026x';
const SENHA_NOVA = 'Nova2026yz';

const trocarSenha = vi.fn<CentralPort['trocarSenha']>();
const centralFalsa: CentralPort = {
  autenticar: async () => null,
  trocarSenha,
};

let app: INestApplication;
let db: PrismaClient;
let cliente: ClienteDeTeste;

beforeAll(async () => {
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  cliente = (await clientesDoSeed(db)).pessoaA;
  app = await subirApi((m) => m.overrideProvider(CENTRAL).useValue(centralFalsa));
}, 60_000);

afterAll(async () => {
  await app?.close();
  await db?.$disconnect();
});

beforeEach(async () => {
  trocarSenha.mockReset();
  trocarSenha.mockImplementation(async (_doc, atual): Promise<ResultadoDaTrocaDeSenha> =>
    atual === SENHA_ATUAL ? 'trocada' : 'senha_atual_nao_confere',
  );
  await limparLimites(process.env.REDIS_URL!);
});

const pedir = (token: { Authorization: string }, corpo: object, chave = randomUUID()) =>
  request(app.getHttpServer())
    .post('/auth/password')
    .set(token)
    .set('Idempotency-Key', chave)
    .send(corpo);

describe('troca da senha do app', () => {
  it('senha atual errada: 403, nada trocado, recusa auditada', async () => {
    const sessao = await entrar(app, cliente);

    const r = await pedir(comToken(sessao), { senhaAtual: 'errada', senhaNova: SENHA_NOVA }).expect(403);

    expect(r.body.mensagem).toBe('A senha atual não confere.');
    const recusa = await db.auditLog.findFirst({
      where: { action: 'auth.password_change_failed', entityId: cliente.customerId },
      orderBy: { id: 'desc' },
    });
    expect((recusa?.after as { motivo?: string } | null)?.motivo).toBe('senha_atual');
  });

  it('troca, derruba os outros aparelhos e mantém este', async () => {
    const outro = await entrar(app, cliente);
    const este = await entrar(app, cliente);

    const r = await pedir(comToken(este), { senhaAtual: SENHA_ATUAL, senhaNova: SENHA_NOVA }).expect(200);

    expect(r.body.outrasSessoesEncerradas).toBeGreaterThanOrEqual(1);
    expect(trocarSenha).toHaveBeenCalledWith(cliente.documento, SENHA_ATUAL, SENHA_NOVA);

    // O outro aparelho não renova mais; este renova.
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: outro.refreshToken })
      .expect(401);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: este.refreshToken })
      .expect(200);

    const auditoria = await db.auditLog.findFirst({
      where: { action: 'auth.password_changed', entityId: cliente.customerId },
      orderBy: { id: 'desc' },
    });
    expect(auditoria).not.toBeNull();
    const gravado = JSON.stringify({ antes: auditoria?.before, depois: auditoria?.after });
    expect(gravado).not.toContain(SENHA_ATUAL);
    expect(gravado).not.toContain(SENHA_NOVA);
  });

  it('duplo toque com a mesma chave chama o IXC uma vez', async () => {
    const sessao = await entrar(app, cliente);
    const chave = randomUUID();
    const corpo = { senhaAtual: SENHA_ATUAL, senhaNova: SENHA_NOVA };

    const primeira = await pedir(comToken(sessao), corpo, chave).expect(200);
    const segunda = await pedir(comToken(sessao), corpo, chave).expect(200);

    expect(segunda.body).toEqual(primeira.body);
    expect(trocarSenha).toHaveBeenCalledTimes(1);
  });

  it('sem chave de idempotência não chega ao IXC', async () => {
    const sessao = await entrar(app, cliente);

    await request(app.getHttpServer())
      .post('/auth/password')
      .set(comToken(sessao))
      .send({ senhaAtual: SENHA_ATUAL, senhaNova: SENHA_NOVA })
      .expect(400);
    expect(trocarSenha).not.toHaveBeenCalled();
  });

  it('senha nova fraca é recusada antes do IXC', async () => {
    const sessao = await entrar(app, cliente);

    const r = await pedir(comToken(sessao), { senhaAtual: SENHA_ATUAL, senhaNova: '12345678' }).expect(400);

    expect(JSON.stringify(r.body)).toContain('menos óbvia');
    expect(trocarSenha).not.toHaveBeenCalled();
  });

  it('IXC fora do ar: 503 dizendo que a senha atual continua valendo', async () => {
    const { FalhaDeIntegracao } = await import('../src/integracoes/portas');
    trocarSenha.mockRejectedValueOnce(new FalhaDeIntegracao('ixc', 'timeout', 'teste'));
    const sessao = await entrar(app, cliente);

    const r = await pedir(comToken(sessao), { senhaAtual: SENHA_ATUAL, senhaNova: SENHA_NOVA }).expect(503);

    expect(r.body.mensagem).toContain('A senha atual continua valendo');
  });

  it('sem sessão, 401', async () => {
    await request(app.getHttpServer())
      .post('/auth/password')
      .set('Idempotency-Key', randomUUID())
      .send({ senhaAtual: SENHA_ATUAL, senhaNova: SENHA_NOVA })
      .expect(401);
  });
});
