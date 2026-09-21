import { describe, expect, it } from 'vitest';
import { esquemaConfig } from './config';

const base = {
  DATABASE_URL: 'postgresql://x',
  DATABASE_URL_APP: 'postgresql://y',
  REDIS_URL: 'redis://z',
  S3_ENDPOINT: 'http://localhost:9000',
  MINIO_ROOT_USER: 'u',
  MINIO_ROOT_PASSWORD: 'p',
  FIELD_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
  DOC_HASH_PEPPER: Buffer.alloc(32, 1).toString('base64'),
  JWT_SECRET: 'x'.repeat(40),
};

describe('bandeira do sorteio', () => {
  it('a string "false" desliga a bandeira', () => {
    // O bug real: z.coerce.boolean() faz Boolean('false'), que e true. A trava que
    // segura o sorteio ate a autorizacao legal sair estava lendo como ligada.
    expect(esquemaConfig.parse({ ...base, RAFFLE_LIVE: 'false' }).RAFFLE_LIVE).toBe(false);
  });

  it('desligada por padrao quando a variavel nao existe', () => {
    expect(esquemaConfig.parse(base).RAFFLE_LIVE).toBe(false);
  });

  it('so liga com valor afirmativo explicito', () => {
    for (const valor of ['true', '1', 'sim', 'YES', 'On']) {
      expect(esquemaConfig.parse({ ...base, RAFFLE_LIVE: valor }).RAFFLE_LIVE, valor).toBe(true);
    }
    for (const valor of ['false', '0', 'nao', '', 'talvez']) {
      expect(esquemaConfig.parse({ ...base, RAFFLE_LIVE: valor }).RAFFLE_LIVE, valor).toBe(false);
    }
  });
});

describe('tempo de vida do token de acesso', () => {
  it('aceita a forma legivel do .env e entrega segundos', () => {
    expect(esquemaConfig.parse({ ...base, JWT_ACCESS_TTL: '15m' }).JWT_ACCESS_TTL).toBe(900);
    expect(esquemaConfig.parse({ ...base, JWT_ACCESS_TTL: '2h' }).JWT_ACCESS_TTL).toBe(7200);
  });
});

describe('chaves de criptografia', () => {
  it('recusa chave que nao tem 32 bytes', () => {
    const r = esquemaConfig.safeParse({ ...base, FIELD_ENCRYPTION_KEY: 'curta' });
    expect(r.success).toBe(false);
  });
});
