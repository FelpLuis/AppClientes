import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { LiberacaoConcedida, SaldoDeLiberacao } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { EventosService } from '../eventos/eventos.service';
import { IXC } from '../integracoes/integracoes.module';
import { FalhaDeIntegracao, type IxcPort } from '../integracoes/portas';
import { avaliarLiberacao, type SituacaoDoContrato } from './politica-liberacao';

/**
 * Liberação de 48 h (§4.3).
 *
 * Duas proteções contra a corrida, e as duas precisam existir:
 *  - a regra de negócio, que lê o histórico e decide;
 *  - o índice único parcial `trust_releases_uma_ativa`, criado na sessão 1.
 *
 * A regra sozinha não basta: dois toques simultâneos leem o mesmo histórico, os dois
 * passam, e o cliente ganha duas liberações. O índice é quem realmente garante — a
 * segunda transação esbarra na violação de unicidade e vira "você já está liberado".
 */
@Injectable()
export class LiberacaoService {
  private readonly logger = new Logger('liberacao');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly eventos: EventosService,
    @Inject(IXC) private readonly ixc: IxcPort,
  ) {}

  private get limites() {
    return {
      maximoPorAno: config().TRUST_RELEASE_MAX_PER_YEAR,
      carenciaEmDias: config().TRUST_RELEASE_COOLDOWN_DAYS,
    };
  }

  /** O saldo aparece ANTES de o cliente pedir (§4.3) — evita pedir e ouvir não. */
  async saldo(ator: Ator, contratoId: string): Promise<SaldoDeLiberacao> {
    return this.uow.executar(ator, async (tx) => {
      const situacao = await this.situacaoDoContrato(tx, contratoId);
      const veredito = avaliarLiberacao(situacao, this.limites);

      return {
        podePedir: veredito.pode,
        restantesNoAno: veredito.restantesNoAno,
        limiteAnual: this.limites.maximoPorAno,
        motivo: veredito.pode ? null : veredito.motivo,
        proximaLiberacaoEm: veredito.pode ? null : (veredito.proximaEm?.toISOString() ?? null),
        ativaAte: situacao.ativaAte?.toISOString() ?? null,
      } satisfies SaldoDeLiberacao;
    });
  }

  async conceder(
    ator: Ator,
    contratoId: string,
    dados: { chamadoId?: string },
    chaveDeIdempotencia: string,
  ): Promise<LiberacaoConcedida> {
    // A chamada ao IXC acontece ANTES da transação: manter uma transação aberta
    // durante 2,5 s de rede prende conexão do pool e aumenta a janela de corrida.
    // Se o IXC recusar, nada é gravado.
    const noIxc = await this.ixc
      .liberarSinalPor48h(contratoId, chaveDeIdempotencia)
      .catch((erro: unknown) => {
        if (erro instanceof FalhaDeIntegracao) {
          throw new ConflictException({ mensagem: erro.mensagemParaOCliente });
        }
        throw erro;
      });

    if (!noIxc.aceita) {
      await this.registrarRecusa(ator, contratoId, noIxc.motivo ?? 'recusado pelo IXC');
      throw new ConflictException({
        mensagem: noIxc.motivo ?? 'Não foi possível liberar agora. Fale com a gente.',
      });
    }

    const resultado = await this.uow.executar(ator, async (tx, auditar) => {
      const situacao = await this.situacaoDoContrato(tx, contratoId);
      const veredito = avaliarLiberacao(situacao, this.limites);

      if (!veredito.pode) {
        await auditar({
          action: 'trust_release.denied',
          entity: 'contract',
          entityId: contratoId,
          after: { motivo: veredito.motivo, restantes: veredito.restantesNoAno },
        });
        return { recusa: veredito.motivo } as const;
      }

      const expiraEm = noIxc.expiraEm ?? new Date(Date.now() + config().TRUST_RELEASE_HOURS * 3600_000);

      try {
        const liberacao = await tx.trustRelease.create({
          data: {
            contractId: contratoId,
            expiresAt: expiraEm,
            grantedBy: ator.kind === 'staff' ? 'staff' : 'customer_self',
            actorId: ator.id!,
            ixcResponse: {
              protocolo: noIxc.protocoloNoIxc,
              simulado: config().IXC_MODE === 'mock',
            },
          },
        });

        await auditar({
          action: 'trust_release.grant',
          entity: 'trust_release',
          entityId: liberacao.id,
          after: {
            contrato: contratoId,
            expira_em: expiraEm.toISOString(),
            protocolo_ixc: noIxc.protocoloNoIxc,
            restantes_depois: veredito.restantesNoAno - 1,
            chamado: dados.chamadoId ?? null,
          },
        });

        return {
          concedida: {
            id: liberacao.id,
            concedidaEm: liberacao.grantedAt.toISOString(),
            expiraEm: expiraEm.toISOString(),
            restantesNoAno: veredito.restantesNoAno - 1,
          } satisfies LiberacaoConcedida,
        } as const;
      } catch (erro) {
        // P2002 = violação de unicidade. É o índice parcial da sessão 1 fazendo o
        // trabalho: outra transação concedeu entre a nossa leitura e a escrita.
        if (ehViolacaoDeUnicidade(erro)) {
          this.logger.warn({ contrato: contratoId }, 'corrida na liberacao: a segunda perdeu');
          return { recusa: 'Você já está com o sinal liberado.' } as const;
        }
        throw erro;
      }
    });

    if ('recusa' in resultado) {
      throw new ConflictException({ mensagem: resultado.recusa });
    }

    if (dados.chamadoId) {
      await this.avisarNoChamado(ator, dados.chamadoId, resultado.concedida.expiraEm);
    }
    return resultado.concedida;
  }

  private async situacaoDoContrato(tx: Tx, contratoId: string): Promise<SituacaoDoContrato> {
    const contrato = await tx.contract.findFirst({
      where: { id: contratoId, deletedAt: null },
      select: { status: true, isDelinquent: true },
    });
    if (!contrato) throw new NotFoundException({ mensagem: 'Contrato não encontrado.' });

    const umAnoAtras = new Date(Date.now() - 365 * 86400_000);
    const agora = new Date();

    const doAno = await tx.trustRelease.findMany({
      where: { contractId: contratoId, grantedAt: { gte: umAnoAtras }, revokedAt: null },
      orderBy: { grantedAt: 'desc' },
      select: { grantedAt: true, expiresAt: true },
    });

    const ativa = doAno.find((l) => l.expiresAt > agora) ?? null;

    // §4.3: liberação que venceu e o cliente segue inadimplente. Confiamos uma vez e
    // não fomos pagos — é o caso que a regra manda bloquear.
    const vencidaSemPagamento =
      contrato.isDelinquent && doAno.some((l) => l.expiresAt <= agora);

    return {
      concedidasNoAno: doAno.length,
      ultimaConcedidaEm: doAno[0]?.grantedAt ?? null,
      temAtiva: Boolean(ativa),
      ativaAte: ativa?.expiresAt ?? null,
      vencidaSemPagamento,
      contratoCancelado: contrato.status === 'cancelado',
    };
  }

  private async registrarRecusa(ator: Ator, contratoId: string, motivo: string): Promise<void> {
    // Transação própria: a recusa precisa ficar gravada mesmo com o 409 sendo lançado
    // logo depois. Mesma lição do reuso de refresh na sessão 2.
    await this.uow.executar(ator, async (_tx, auditar) => {
      await auditar({
        action: 'trust_release.denied',
        entity: 'contract',
        entityId: contratoId,
        after: { motivo, origem: 'ixc' },
      });
    });
  }

  /** O resultado vira mensagem de sistema no chamado, para ficar na conversa. */
  private async avisarNoChamado(ator: Ator, chamadoId: string, expiraEm: string): Promise<void> {
    const quando = new Date(expiraEm).toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

    const mensagem = await this.uow.executar(ator, async (tx) => {
      const chamado = await tx.ticket.findFirst({ where: { id: chamadoId }, select: { id: true } });
      if (!chamado) return null;
      return tx.message.create({
        data: {
          ticketId: chamadoId,
          senderKind: 'system',
          kind: 'sistema',
          body: `Seu sinal foi liberado e fica ativo até ${quando}.`,
          metadata: { evento: 'trust_release.grant', expira_em: expiraEm },
        },
      });
    });

    if (!mensagem) return;
    await this.eventos.mensagemNova(ator.customerId, chamadoId, {
      id: mensagem.id,
      chamadoId,
      tipo: 'sistema',
      remetente: 'system',
      remetenteNome: null,
      texto: mensagem.body,
      midias: [],
      idNoApp: null,
      criadaEm: mensagem.createdAt.toISOString(),
      lidaEm: null,
    });
  }
}

/** P2002 do Prisma é violação de unicidade — aqui, o índice `trust_releases_uma_ativa`. */
function ehViolacaoDeUnicidade(erro: unknown): boolean {
  return (
    typeof erro === 'object' &&
    erro !== null &&
    (erro as { code?: string }).code === 'P2002'
  );
}
