import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import {
  HASH_GENESIS,
  appendAudit,
  calcularHash,
  serializarCanonico,
  verificarCadeia,
  verificarCadeiaNoBanco,
  type ExecutorSql,
  type RegistroAuditoria,
} from './audit';

// Nada de mock de banco (CLAUDE.md): fala com o Postgres do docker-compose.
// Tudo roda dentro de uma transacao que termina em ROLLBACK, entao o teste nao
// deixa elo sobrando na cadeia real.
class ExecutorPg implements ExecutorSql {
  constructor(private readonly c: Client) {}
  async $queryRawUnsafe<T = unknown>(sql: string, ...valores: unknown[]): Promise<T> {
    const r = await this.c.query(sql, valores);
    return r.rows as T;
  }
}

let cliente: Client;
let tx: ExecutorPg;

beforeAll(async () => {
  cliente = new Client({ connectionString: process.env.DATABASE_URL });
  await cliente.connect();
  await cliente.query('BEGIN');
  tx = new ExecutorPg(cliente);
});

afterAll(async () => {
  await cliente.query('ROLLBACK');
  await cliente.end();
});

const REQ = '11111111-1111-4111-8111-111111111111';

describe('serializacao canonica', () => {
  it('ordem das chaves nao muda a saida', () => {
    expect(serializarCanonico({ b: 2, a: 1 })).toBe(serializarCanonico({ a: 1, b: 2 }));
  });

  it('ordena tambem em objeto aninhado', () => {
    expect(serializarCanonico({ x: { z: 1, y: 2 } })).toBe(serializarCanonico({ x: { y: 2, z: 1 } }));
  });

  it('undefined some, null fica', () => {
    expect(serializarCanonico({ a: undefined, b: null })).toBe('{"b":null}');
  });

  it('nao aceita NaN: o hash nao reproduziria', () => {
    expect(() => serializarCanonico({ a: NaN })).toThrow(/NaN/);
  });

  it('ordem do array e significativa e preservada', () => {
    expect(serializarCanonico([1, 2])).not.toBe(serializarCanonico([2, 1]));
  });
});

describe('cadeia gravada no banco', () => {
  it('o elo novo aponta para o ultimo hash gravado', async () => {
    // Nao assume cadeia vazia: o banco de demonstracao ja tem o evento do seed.
    // Com a tabela vazia, audit_log_ultimo_hash() devolve o genesis — coberto
    // pelos testes em memoria mais abaixo.
    const [antes] = await tx.$queryRawUnsafe<{ hash: Buffer }[]>(
      'SELECT audit_log_ultimo_hash() AS hash',
    );
    const anterior = Buffer.from(antes!.hash);

    const r = await appendAudit(tx, {
      actorKind: 'system',
      action: 'teste.primeiro',
      entity: 'teste',
      requestId: REQ,
    });

    expect(r.prevHash.equals(anterior)).toBe(true);
    expect(r.hash).toHaveLength(32);
  });

  it('cada elo seguinte aponta para o hash do anterior', async () => {
    const a = await appendAudit(tx, {
      actorKind: 'staff',
      actorId: '22222222-2222-4222-8222-222222222222',
      action: 'doc.reveal',
      entity: 'customer',
      entityId: '33333333-3333-4333-8333-333333333333',
      before: { mascarado: true },
      after: { mascarado: false, justificativa: 'conferencia de titularidade' },
      ip: '10.0.0.7',
      userAgent: 'console/1.0',
      requestId: REQ,
    });
    const b = await appendAudit(tx, {
      actorKind: 'customer',
      action: 'wifi.change',
      entity: 'device_action',
      requestId: REQ,
    });
    expect(b.prevHash.equals(a.hash)).toBe(true);
  });

  it('a cadeia relida do banco reproduz os hashes', async () => {
    // Este e o teste que importa: confere que o hash calculado em TypeScript
    // reproduz a partir do que o PostgreSQL de fato gravou (jsonb reordena
    // chaves, inet e uuid normalizam).
    const resultado = await verificarCadeiaNoBanco(tx);
    expect(resultado.total).toBeGreaterThanOrEqual(3);
    expect(resultado.quebras).toEqual([]);
    expect(resultado.integra).toBe(true);
  });

  it('exige request_id', async () => {
    await expect(
      appendAudit(tx, { actorKind: 'system', action: 'x', entity: 'y', requestId: '' }),
    ).rejects.toThrow(/request_id/);
  });
});

describe('deteccao de adulteracao', () => {
  function elo(id: bigint, prev: Buffer, action: string): RegistroAuditoria {
    const base = {
      id,
      occurredAt: new Date('2026-09-18T12:00:00.000Z'),
      actorKind: 'system' as const,
      actorId: null,
      action,
      entity: 'teste',
      entityId: null,
      before: null,
      after: null,
      ip: null,
      userAgent: null,
      requestId: REQ,
      prevHash: prev,
    };
    const hash = calcularHash(
      prev,
      serializarCanonico({
        occurred_at: base.occurredAt.toISOString(),
        actor_kind: base.actorKind,
        actor_id: null,
        action: base.action,
        entity: base.entity,
        entity_id: null,
        before: null,
        after: null,
        ip: null,
        user_agent: null,
        request_id: base.requestId,
      }),
    );
    return { ...base, hash };
  }

  it('cadeia intacta passa', () => {
    const a = elo(1n, HASH_GENESIS, 'um');
    const b = elo(2n, a.hash, 'dois');
    expect(verificarCadeia([a, b]).integra).toBe(true);
  });

  it('alterar o conteudo de um elo e apontado pelo id', () => {
    const a = elo(1n, HASH_GENESIS, 'um');
    const b = elo(2n, a.hash, 'dois');
    const adulterado = { ...a, action: 'outro' };
    const r = verificarCadeia([adulterado, b]);
    expect(r.integra).toBe(false);
    expect(r.quebras.map((q) => ({ id: q.id, motivo: q.motivo }))).toContainEqual({
      id: 1n,
      motivo: 'hash',
    });
  });

  it('remover um elo do meio quebra o encadeamento', () => {
    const a = elo(1n, HASH_GENESIS, 'um');
    const b = elo(2n, a.hash, 'dois');
    const c = elo(3n, b.hash, 'tres');
    const r = verificarCadeia([a, c]);
    expect(r.integra).toBe(false);
    expect(r.quebras[0]?.motivo).toBe('prev_hash');
    expect(r.quebras[0]?.id).toBe(3n);
  });

  it('cadeia vazia e integra', () => {
    expect(verificarCadeia([])).toMatchObject({ integra: true, total: 0, ultimoHash: null });
  });
});
