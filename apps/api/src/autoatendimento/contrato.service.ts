import { Injectable } from '@nestjs/common';
import type { ContratoDoCliente } from '@updown/contracts';
import { decryptOptional } from '@updown/db';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';

/**
 * Os contratos do assinante.
 *
 * Existe para o app ter como endereçar as ações de autoatendimento: elas são todas
 * `/devices/:contratoId/...` e `/contracts/:contratoId/...`, e a sessão só carrega o
 * cliente. Sem esta rota o app teria que adivinhar o contrato — ou pior, receber o id
 * dentro do token e nunca mais poder trocar.
 *
 * Não há `where customerId` aqui de propósito: a RLS filtra (invariante 6). A lista
 * volta vazia para quem não tem contrato, nunca com o contrato de outro.
 */
@Injectable()
export class ContratoService {
  constructor(private readonly uow: UnidadeDeTrabalho) {}

  async meus(ator: Ator): Promise<ContratoDoCliente[]> {
    return this.uow.executar(ator, async (tx) => {
      const contratos = await tx.contract.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        include: { plan: { select: { name: true, speedDownMbps: true, speedUpMbps: true } } },
      });

      return contratos.map((c) => ({
        id: c.id,
        // O nome do contrato no IXC é o que o cliente reconhece; o da vitrine só
        // serve para contrato sem esse espelho (base antiga, seed).
        plano: c.ixcPlanName || c.plan?.name || 'Plano UpDown',
        velocidadeDownMbps: c.plan?.speedDownMbps ?? 0,
        velocidadeUpMbps: c.plan?.speedUpMbps ?? 0,
        status: c.status as ContratoDoCliente['status'],
        // O endereço fica cifrado em repouso e só é decifrado na resposta — para o
        // cliente conferir de qual ponto estamos falando quando ele tem mais de um.
        enderecoResumido: decryptOptional(c.addressEnc ? Buffer.from(c.addressEnc) : null),
        inadimplente: c.isDelinquent,
        diasEmAtraso: c.daysOverdue,
        // Espelho do IXC de verdade. O campo fica no contrato porque o APK já
        // instalado exige a chave.
        simulado: false,
      }));
    });
  }
}
