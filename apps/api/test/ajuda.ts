import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { PrismaClient, decryptField } from '@updown/db';
import { Redis } from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { carregarConfig } from '../src/config/config';
import { RequestIdMiddleware } from '../src/comum/request-id.middleware';
import { ContextoMiddleware } from '../src/comum/contexto.middleware';

export const CODIGO_OTP = '000000';

/**
 * `ajustar` troca provedor para o teste — só porta de integração externa (IXC,
 * ACS). Banco e Redis continuam os de verdade.
 */
export async function subirApi(
  ajustar: (m: TestingModuleBuilder) => TestingModuleBuilder = (m) => m,
): Promise<INestApplication> {
  carregarConfig();
  const modulo = await ajustar(Test.createTestingModule({ imports: [AppModule] })).compile();
  const app = modulo.createNestApplication({ logger: ['error', 'warn'], rawBody: true });
  // O AppModule registra os middlewares por NestModule.configure(); o TestingModule
  // honra isso, mas deixamos explicito para o teste nao depender dessa ordem.
  app.use(new RequestIdMiddleware().use.bind(new RequestIdMiddleware()));
  app.use(new ContextoMiddleware().use.bind(new ContextoMiddleware()));
  await app.init();
  return app;
}

/**
 * Zera os contadores de limite de taxa.
 *
 * Nao e "burlar o limite": o limite e por IP, e todos os testes saem do mesmo IP.
 * Sem isto, o quinto login da suite falha por 429 e o teste mente sobre o que quebrou.
 */
export async function limparLimites(url: string): Promise<void> {
  const redis = new Redis(url);
  const chaves = await redis.keys('taxa:*');
  if (chaves.length > 0) await redis.del(...chaves);
  await redis.quit();
}

export interface ClienteDeTeste {
  documento: string;
  customerId: string;
  nome: string;
  ehEmpresa: boolean;
}

/** Pega clientes reais do seed. O documento sai cifrado do banco e e decifrado aqui. */
export async function clientesDoSeed(db: PrismaClient): Promise<{
  pessoaA: ClienteDeTeste;
  pessoaB: ClienteDeTeste;
  empresa: ClienteDeTeste;
}> {
  const pessoas = await db.customer.findMany({
    where: { docType: 'CPF' },
    orderBy: { id: 'asc' },
    take: 2,
  });
  const empresas = await db.customer.findMany({
    where: { docType: 'CNPJ' },
    orderBy: { id: 'asc' },
    take: 1,
  });

  const paraTeste = (c: (typeof pessoas)[number]): ClienteDeTeste => ({
    documento: decryptField(Buffer.from(c.docEnc)),
    customerId: c.id,
    nome: c.name,
    ehEmpresa: c.docType === 'CNPJ',
  });

  return {
    pessoaA: paraTeste(pessoas[0]!),
    pessoaB: paraTeste(pessoas[1]!),
    empresa: paraTeste(empresas[0]!),
  };
}

export interface SessaoDeTeste {
  accessToken: string;
  refreshToken: string;
  customerId: string;
  appInstallId: string;
}

export async function entrar(
  app: INestApplication,
  cliente: ClienteDeTeste,
  aparelho = `aparelho-de-teste-${randomUUID()}`,
): Promise<SessaoDeTeste> {
  // O limite e de 5 OTP por hora por documento E por IP, e a suite inteira sai do
  // mesmo IP. Zerar aqui nao e burlar o limite: ele tem teste proprio na suite.
  await limparLimites(process.env.REDIS_URL!);

  await request(app.getHttpServer())
    .post('/auth/otp')
    .send({ documento: cliente.documento, aparelho })
    .expect(200);

  const r = await request(app.getHttpServer())
    .post('/auth/verify')
    .send({
      documento: cliente.documento,
      codigo: CODIGO_OTP,
      aparelho,
      plataforma: 'android',
      versaoApp: '1.0.0-teste',
    })
    .expect(200);

  return {
    accessToken: r.body.accessToken,
    refreshToken: r.body.refreshToken,
    customerId: r.body.cliente.id,
    appInstallId: r.body.appInstallId,
  };
}

export const comToken = (sessao: SessaoDeTeste) => ({
  Authorization: `Bearer ${sessao.accessToken}`,
});

/** PNG 1x1 valido — exercita o caminho real de upload e de magic bytes. */
export const PNG_DE_TESTE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
