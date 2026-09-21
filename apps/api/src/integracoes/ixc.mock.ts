import { Injectable, Logger } from '@nestjs/common';
import { ATOR_SISTEMA } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { Disjuntor } from './disjuntor';
import {
  FalhaDeIntegracao,
  type IxcPort,
  type ResultadoDeLiberacao,
  type SituacaoFinanceira,
} from './portas';

/**
 * IXC **falso** — latência e falha simuladas atrás da mesma interface do real.
 *
 * Lê a situação financeira do espelho no Postgres (§4.5: o IXC é a fonte da verdade e
 * o Postgres guarda uma cópia somente-leitura). Assim o dado que o cliente vê na tela
 * é o mesmo que a regra de negócio usa para decidir a liberação — e não dois números
 * diferentes vindos de dois lugares.
 *
 * TODO: a implementação real chama a API do IXC com token de homologação. Ela substitui
 * esta classe no módulo; o domínio não muda.
 */
@Injectable()
export class IxcMock implements IxcPort {
  private readonly logger = new Logger('ixc-mock');
  private readonly disjuntor = new Disjuntor('ixc');
  private readonly liberacoes = new Map<string, ResultadoDeLiberacao>();

  // Lê o espelho pela unidade de trabalho com ator 'system', e não pelo client
  // direto: o client da aplicação é o papel restrito, sujeito a RLS. Sem contexto de
  // cliente definido, a política nega tudo — e o adaptador concluía "contrato não
  // existe" para um contrato que existe.
  constructor(private readonly uow: UnidadeDeTrabalho) {}

  private async simularRede(): Promise<void> {
    const { MOCK_LATENCY_MS_MIN: min, MOCK_LATENCY_MS_MAX: max, MOCK_FAILURE_RATE: falha } = config();
    await new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));
    if (Math.random() < falha) {
      throw new FalhaDeIntegracao('ixc', 'indisponivel', 'IXC nao respondeu (simulado)');
    }
  }

  async situacaoFinanceira(contratoId: string): Promise<SituacaoFinanceira> {
    return this.disjuntor.executar('situacao', async () => {
      await this.simularRede();

      const contrato = await this.uow.executar(ATOR_SISTEMA, (tx) =>
        tx.contract.findUnique({
          where: { id: contratoId },
          select: { isDelinquent: true, daysOverdue: true, status: true, plan: true },
        }),
      );
      if (!contrato) {
        throw new FalhaDeIntegracao('ixc', 'recusado', 'contrato nao encontrado no IXC');
      }

      return {
        inadimplente: contrato.isDelinquent,
        diasEmAtraso: contrato.daysOverdue,
        // Uma fatura em aberto pelo valor do plano: número plausível para a
        // demonstração, e marcado como DEMO na tela.
        valorEmAbertoCentavos: contrato.isDelinquent ? (contrato.plan?.monthlyPriceCents ?? 0) : 0,
        bloqueado: contrato.status === 'bloqueado',
      };
    });
  }

  async liberarSinalPor48h(
    contratoId: string,
    idempotencyKey: string,
  ): Promise<ResultadoDeLiberacao> {
    return this.disjuntor.executar('liberar', async () => {
      // Idempotência do lado de lá também (§3.3): se a resposta se perdeu e nós
      // repetimos, o IXC devolve a mesma liberação em vez de conceder outra.
      const jaFeita = this.liberacoes.get(idempotencyKey);
      if (jaFeita) {
        this.logger.log({ idempotencyKey }, 'liberacao repetida: devolvendo a mesma resposta');
        return jaFeita;
      }

      await this.simularRede();

      const contrato = await this.uow.executar(ATOR_SISTEMA, (tx) =>
        tx.contract.findUnique({ where: { id: contratoId }, select: { status: true } }),
      );

      // "Não encontrado" e "cancelado" são coisas diferentes, e confundir as duas
      // mostrou ao cliente "contrato cancelado" para um contrato ativo.
      if (!contrato) {
        throw new FalhaDeIntegracao('ixc', 'recusado', 'contrato nao encontrado no IXC');
      }
      if (contrato.status === 'cancelado') {
        const recusa: ResultadoDeLiberacao = {
          aceita: false,
          expiraEm: null,
          protocoloNoIxc: null,
          motivo: 'Contrato cancelado não recebe liberação.',
        };
        this.liberacoes.set(idempotencyKey, recusa);
        return recusa;
      }

      const resultado: ResultadoDeLiberacao = {
        aceita: true,
        expiraEm: new Date(Date.now() + config().TRUST_RELEASE_HOURS * 3600_000),
        protocoloNoIxc: `IXC-${Date.now().toString(36).toUpperCase()}`,
        motivo: null,
      };
      this.liberacoes.set(idempotencyKey, resultado);
      this.logger.log({ contrato: contratoId }, 'sinal liberado por 48 h (simulado)');
      return resultado;
    });
  }
}
