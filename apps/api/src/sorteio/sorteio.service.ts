import { Injectable } from '@nestjs/common';
import type { SorteioNaHome } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';

/**
 * Leitura do sorteio para a home.
 *
 * Só leitura: participar, apurar e conferir o resultado são da sessão 5. O que existe
 * aqui é o bastante para o cartão da home mostrar dado do banco — quantos bilhetes o
 * cliente tem e quando é o sorteio — em vez de número inventado na tela.
 */
@Injectable()
export class SorteioService {
  constructor(private readonly uow: UnidadeDeTrabalho) {}

  async atual(ator: Ator): Promise<SorteioNaHome | null> {
    return this.uow.executar(ator, async (tx) => {
      const sorteio = await tx.raffle.findFirst({
        where: { status: { in: ['aberto', 'comprometido'] }, drawAt: { gt: new Date() } },
        orderBy: { drawAt: 'asc' },
      });
      if (!sorteio) return null;

      const bilhetes = await tx.raffleEntry.count({ where: { raffleId: sorteio.id } });

      // Por que o cliente não tem bilhete: a resposta honesta evita o chamado
      // "por que eu não estou concorrendo?" — que é o que acontece quando a tela
      // só mostra zero e cala.
      let motivoSemBilhete: string | null = null;
      if (bilhetes === 0) {
        const contrato = await tx.contract.findFirst({
          where: { customerId: ator.customerId ?? undefined, deletedAt: null },
          select: { isDelinquent: true },
        });
        motivoSemBilhete = contrato?.isDelinquent
          ? 'Para concorrer, a fatura precisa estar em dia.'
          : 'Seus bilhetes aparecem aqui assim que o sorteio abrir.';
      }

      return {
        id: sorteio.id,
        titulo: sorteio.title,
        premio: sorteio.prizeDescription,
        sorteioEm: sorteio.drawAt.toISOString(),
        bilhetes,
        // Travado por bandeira até a autorização legal sair (§9.3 do plano).
        valendo: config().RAFFLE_LIVE,
        motivoSemBilhete,
      } satisfies SorteioNaHome;
    });
  }
}
