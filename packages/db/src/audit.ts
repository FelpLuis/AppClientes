/**
 * Auditoria encadeada, append-only (§5.1 do plano, invariante 1 do CLAUDE.md).
 *
 * Cada registro guarda `hash = sha256(prev_hash || payload canonico)`. Alterar um
 * evento antigo quebra todos os elos seguintes, e `scripts/verificar-auditoria.ts`
 * aponta exatamente onde. E o que permite provar que ninguem — nem quem tem acesso
 * administrativo ao banco — reescreveu o passado.
 *
 * Grava na MESMA transacao do negocio: se a regra falhar, a auditoria nao fica orfa,
 * e se a auditoria falhar, o negocio nao acontece.
 */
import { createHash } from 'node:crypto';

export const HASH_GENESIS = Buffer.alloc(32, 0);

export type AtorKind = 'customer' | 'staff' | 'partner' | 'ai' | 'system';

export interface EventoAuditoria {
  actorKind: AtorKind;
  actorId?: string | null;
  /** Verbo pontilhado: trust_release.grant, wifi.change, doc.reveal, raffle.draw. */
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
  requestId: string;
  /** Default: agora. Explicito em teste e em reprocessamento. */
  occurredAt?: Date;
}

export interface RegistroAuditoria {
  id: bigint;
  occurredAt: Date;
  actorKind: AtorKind;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
  prevHash: Buffer;
  hash: Buffer;
}

/** O minimo que appendAudit precisa: serve para o client do Prisma e para o pg. */
export interface ExecutorSql {
  $queryRawUnsafe<T = unknown>(sql: string, ...valores: unknown[]): Promise<T>;
}

/**
 * Serializacao canonica. Sem ela o hash nao reproduz: `{"a":1,"b":2}` e
 * `{"b":2,"a":1}` sao o mesmo objeto para o JavaScript e strings diferentes para
 * o sha256. Regras: chaves ordenadas, `undefined` vira ausencia, Date vira ISO,
 * Buffer vira base64, numero nao finito e recusado.
 */
export function serializarCanonico(valor: unknown): string {
  return JSON.stringify(canonicalizar(valor));
}

function canonicalizar(valor: unknown): unknown {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) return valor.toISOString();
  if (Buffer.isBuffer(valor)) return valor.toString('base64');
  if (Array.isArray(valor)) return valor.map(canonicalizar);
  if (typeof valor === 'bigint') return valor.toString();
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) {
      throw new Error('Auditoria nao aceita NaN nem Infinity: o hash nao reproduziria.');
    }
    return valor;
  }
  if (typeof valor === 'object') {
    const entradas = Object.entries(valor as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const saida: Record<string, unknown> = {};
    for (const [k, v] of entradas) saida[k] = canonicalizar(v);
    return saida;
  }
  return valor;
}

/**
 * O PostgreSQL normaliza uuid e inet ao gravar. Normalizamos antes de calcular o
 * hash, senao o valor conferido na releitura nao seria o valor hasheado.
 */
function normalizarUuid(v: string | null | undefined): string | null {
  return v == null || v === '' ? null : v.toLowerCase();
}

function normalizarIp(v: string | null | undefined): string | null {
  if (v == null || v === '') return null;
  const ip = v.toLowerCase().trim();
  return ip.startsWith('::ffff:') && ip.includes('.') ? ip.slice(7) : ip;
}

interface EventoNormalizado {
  occurredAt: Date;
  actorKind: AtorKind;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

/** Payload que entra no hash. A ordem aqui e irrelevante: serializarCanonico ordena. */
function payloadDoEvento(e: EventoNormalizado): string {
  return serializarCanonico({
    occurred_at: e.occurredAt.toISOString(),
    actor_kind: e.actorKind,
    actor_id: e.actorId,
    action: e.action,
    entity: e.entity,
    entity_id: e.entityId,
    before: e.before ?? null,
    after: e.after ?? null,
    ip: e.ip,
    user_agent: e.userAgent,
    request_id: e.requestId,
  });
}

export function calcularHash(prevHash: Buffer, payloadCanonico: string): Buffer {
  return createHash('sha256')
    .update(prevHash)
    .update(Buffer.from(payloadCanonico, 'utf8'))
    .digest();
}

/**
 * Acrescenta um elo na cadeia. Precisa receber o client DA TRANSACAO do negocio.
 *
 * A trava advisory serializa os appends concorrentes: sem ela, duas transacoes leem
 * o mesmo prev_hash e a cadeia bifurca. E de transacao — solta sozinha no COMMIT.
 */
export async function appendAudit(
  tx: ExecutorSql,
  evento: EventoAuditoria,
): Promise<RegistroAuditoria> {
  if (!evento.requestId) {
    throw new Error('request_id e obrigatorio: e ele que liga o log ao chamado do cliente.');
  }

  await tx.$queryRawUnsafe('SELECT audit_log_travar()');

  const [ultimo] = await tx.$queryRawUnsafe<{ hash: Buffer }[]>(
    'SELECT audit_log_ultimo_hash() AS hash',
  );
  const prevHash = ultimo ? Buffer.from(ultimo.hash) : HASH_GENESIS;

  const e: EventoNormalizado = {
    occurredAt: evento.occurredAt ?? new Date(),
    actorKind: evento.actorKind,
    actorId: normalizarUuid(evento.actorId),
    action: evento.action,
    entity: evento.entity,
    entityId: normalizarUuid(evento.entityId),
    before: evento.before ?? null,
    after: evento.after ?? null,
    ip: normalizarIp(evento.ip),
    userAgent: evento.userAgent ?? null,
    requestId: evento.requestId.toLowerCase(),
  };

  const hash = calcularHash(prevHash, payloadDoEvento(e));

  const [linha] = await tx.$queryRawUnsafe<{ id: bigint }[]>(
    `INSERT INTO audit_log
       (occurred_at, actor_kind, actor_id, action, entity, entity_id,
        before, after, ip, user_agent, request_id, prev_hash, hash)
     VALUES ($1::timestamptz, $2, $3::uuid, $4, $5, $6::uuid,
             $7::jsonb, $8::jsonb, $9::inet, $10, $11::uuid, $12, $13)
     RETURNING id`,
    e.occurredAt,
    e.actorKind,
    e.actorId,
    e.action,
    e.entity,
    e.entityId,
    e.before === null ? null : serializarCanonico(e.before),
    e.after === null ? null : serializarCanonico(e.after),
    e.ip,
    e.userAgent,
    e.requestId,
    prevHash,
    hash,
  );

  if (!linha) throw new Error('INSERT em audit_log nao devolveu id.');
  return { ...e, id: BigInt(linha.id), prevHash, hash };
}

export interface EloQuebrado {
  id: bigint;
  motivo: 'prev_hash' | 'hash';
  esperado: string;
  encontrado: string;
}

export interface ResultadoVerificacao {
  total: number;
  integra: boolean;
  quebras: EloQuebrado[];
  ultimoHash: string | null;
}

/**
 * Rele a cadeia e confere os DOIS vinculos de cada elo: se o prev_hash aponta para
 * o hash anterior e se o proprio hash reproduz a partir do payload. Conferir so um
 * deixaria passar metade das adulteracoes.
 */
export function verificarCadeia(registros: RegistroAuditoria[]): ResultadoVerificacao {
  const quebras: EloQuebrado[] = [];
  let anterior: Buffer = HASH_GENESIS;

  for (const r of registros) {
    if (!r.prevHash.equals(anterior)) {
      quebras.push({
        id: r.id,
        motivo: 'prev_hash',
        esperado: anterior.toString('hex'),
        encontrado: r.prevHash.toString('hex'),
      });
    }
    const recalculado = calcularHash(r.prevHash, payloadDoEvento(r));
    if (!recalculado.equals(r.hash)) {
      quebras.push({
        id: r.id,
        motivo: 'hash',
        esperado: recalculado.toString('hex'),
        encontrado: r.hash.toString('hex'),
      });
    }
    anterior = r.hash;
  }

  return {
    total: registros.length,
    integra: quebras.length === 0,
    quebras,
    ultimoHash: registros.length ? anterior.toString('hex') : null,
  };
}

interface LinhaAuditoria {
  id: bigint | number | string;
  occurred_at: Date;
  actor_kind: AtorKind;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  user_agent: string | null;
  request_id: string;
  prev_hash: Buffer | Uint8Array;
  hash: Buffer | Uint8Array;
}

function daLinha(b: LinhaAuditoria): RegistroAuditoria {
  return {
    id: BigInt(b.id),
    occurredAt: new Date(b.occurred_at),
    actorKind: b.actor_kind,
    actorId: b.actor_id,
    action: b.action,
    entity: b.entity,
    entityId: b.entity_id,
    before: b.before ?? null,
    after: b.after ?? null,
    ip: b.ip,
    userAgent: b.user_agent,
    requestId: b.request_id,
    prevHash: Buffer.from(b.prev_hash),
    hash: Buffer.from(b.hash),
  };
}

/** Le a cadeia inteira em blocos e verifica. Usado por scripts/verificar-auditoria.ts. */
export async function verificarCadeiaNoBanco(
  db: ExecutorSql,
  tamanhoDoBloco = 1000,
): Promise<ResultadoVerificacao> {
  const todos: RegistroAuditoria[] = [];
  let ultimoId = '0';

  for (;;) {
    const bloco = await db.$queryRawUnsafe<LinhaAuditoria[]>(
      `SELECT id, occurred_at, actor_kind, actor_id, action, entity, entity_id,
              before, after, host(ip) AS ip, user_agent, request_id, prev_hash, hash
         FROM audit_log WHERE id > $1::bigint ORDER BY id LIMIT $2`,
      ultimoId,
      tamanhoDoBloco,
    );
    if (bloco.length === 0) break;
    for (const b of bloco) todos.push(daLinha(b));
    const fim = bloco[bloco.length - 1];
    if (!fim) break;
    ultimoId = String(fim.id);
  }

  return verificarCadeia(todos);
}
