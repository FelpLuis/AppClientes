import { Injectable } from '@nestjs/common';
import { appendAudit, type EventoAuditoria } from '@updown/db';
import { Prisma } from '@updown/db';
import { exigirContexto, type Ator } from './contexto';
import { PrismaService } from './prisma.service';

export type Tx = Prisma.TransactionClient;

/**
 * O que o caso de uso informa ao auditar. request_id e IP vêm do contexto.
 *
 * O ator também vem do contexto, mas pode ser dito explicitamente: o login roda em
 * contexto de sistema (ainda não há cliente identificado) e mesmo assim quem entrou
 * foi o cliente. Sem esse escape, a linha do tempo diria "Sistema entrou no app".
 */
export type EventoDeNegocio = Pick<EventoAuditoria, 'action' | 'entity'> &
  Partial<Pick<EventoAuditoria, 'entityId' | 'before' | 'after' | 'actorKind' | 'actorId'>>;

export type Auditar = (evento: EventoDeNegocio) => Promise<void>;

/**
 * Transacao de negocio com contexto de RLS e auditoria embutidos.
 *
 * Tres coisas acontecem juntas ou nao acontecem:
 *   1. `SET LOCAL app.customer_id` — a RLS passa a filtrar por este cliente;
 *   2. o trabalho de negocio;
 *   3. os eventos de auditoria, na MESMA transacao (invariante 1).
 *
 * Se a regra falha, a auditoria nao fica orfa. Se a auditoria falha, o negocio nao
 * acontece. O `SET LOCAL` morre no COMMIT, e e isso que impede o contexto de um
 * cliente vazar para a proxima requisicao que pegar a mesma conexao do pool.
 */
@Injectable()
export class UnidadeDeTrabalho {
  constructor(private readonly prisma: PrismaService) {}

  async executar<T>(ator: Ator, trabalho: (tx: Tx, auditar: Auditar) => Promise<T>): Promise<T> {
    const ctx = exigirContexto();

    return this.prisma.$transaction(
      async (tx: Tx) => {
        await tx.$executeRawUnsafe('SELECT set_config($1, $2, true)', 'app.actor_kind', ator.kind);
        await tx.$executeRawUnsafe(
          'SELECT set_config($1, $2, true)',
          'app.customer_id',
          ator.customerId ?? '',
        );
        // Sempre definido, inclusive vazio: sem isto a variavel sobreviveria da
        // requisicao anterior que pegou a mesma conexao, e um cliente veria os
        // cupons do parceiro que passou por aqui antes dele.
        await tx.$executeRawUnsafe(
          'SELECT set_config($1, $2, true)',
          'app.partner_id',
          ator.partnerId ?? '',
        );
        // Departamentos do atendente (016). Lista separada por virgula porque
        // `set_config` so guarda texto — `app_staff_canais()` refaz o array do outro
        // lado. Sempre definido, inclusive vazio, pelo mesmo motivo do partner_id:
        // sobra de conexao do pool nao pode virar escopo emprestado. Vazio NAO e
        // "todos"; e "nenhum", e a politica nega.
        await tx.$executeRawUnsafe(
          'SELECT set_config($1, $2, true)',
          'app.staff_channels',
          (ator.canais ?? []).join(','),
        );

        const auditar: Auditar = async (evento) => {
          await appendAudit(tx, {
            ...evento,
            actorKind: evento.actorKind ?? ator.kind,
            actorId: evento.actorId ?? ator.id,
            requestId: ctx.requestId,
            ip: ctx.ip,
            userAgent: ctx.userAgent,
          });
        };

        return trabalho(tx, auditar);
      },
      // O e2e sobe contêiner e faz upload no meio da transacao; 5 s (o padrao) aperta.
      { timeout: 20000, maxWait: 10000 },
    );
  }
}
