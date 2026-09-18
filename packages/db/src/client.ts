/**
 * Dois clients, de proposito (§6.2).
 *
 *   prisma       -> DATABASE_URL_APP, papel updown_app, SUJEITO a RLS. E o da API.
 *   prismaDono() -> DATABASE_URL, papel dono, IGNORA RLS. So migration e seed.
 *
 * Se a API usasse o client do dono, a RLS seria enfeite: o dono da tabela nao e
 * filtrado por politica nenhuma.
 */
import { PrismaClient } from '@prisma/client';

let compartilhado: PrismaClient | undefined;

export function prisma(): PrismaClient {
  compartilhado ??= new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
  return compartilhado;
}

export function prismaDono(): PrismaClient {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL nao definida (papel dono, usado por migration e seed).');
  return new PrismaClient({ datasourceUrl: url });
}

/**
 * Define o contexto que as politicas de RLS leem. Tem que rodar DENTRO da transacao:
 * SET LOCAL morre no COMMIT, e e isso que impede o contexto de um cliente vazar
 * para a proxima requisicao que pegar a mesma conexao do pool.
 */
export async function definirContexto(
  tx: { $executeRawUnsafe(sql: string, ...v: unknown[]): Promise<number> },
  contexto: { customerId?: string | null; actorKind: 'customer' | 'staff' | 'ai' | 'system' },
): Promise<void> {
  await tx.$executeRawUnsafe('SELECT set_config($1, $2, true)', 'app.actor_kind', contexto.actorKind);
  await tx.$executeRawUnsafe(
    'SELECT set_config($1, $2, true)',
    'app.customer_id',
    contexto.customerId ?? '',
  );
}

export type { PrismaClient };
