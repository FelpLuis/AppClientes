import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { LiberacaoConcedida, SaldoDeLiberacao } from '@updown/contracts';
import { ATOR_SISTEMA, type Ator } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { EventosService } from '../eventos/eventos.service';
import { IXC } from '../integracoes/integracoes.module';
import { FalhaDeIntegracao, type IxcPort, type SituacaoFinanceira } from '../integracoes/portas';
import { espelharNoNoc } from '../noc/espelho';
import { avaliarLiberacao, type SituacaoDoContrato } from './politica-liberacao';

/** Liberação que chegou ao fim do prazo: sai do índice de "ativa", mas conta no ano. */
const MOTIVO_VENCEU = 'venceu';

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
    await this.uow.executar(ator, (tx) => this.exigirContrato(tx, contratoId));
    // Com o IXC fora do ar o saldo ainda aparece, pela cópia local: é tela de
    // consulta, e "não conseguimos agora" no lugar do cartão inteiro não ajuda.
    const aoVivo = await this.situacaoAoVivo(contratoId).catch(() => null);

    return this.uow.executar(ator, async (tx) => {
      const situacao = await this.situacaoDoContrato(tx, contratoId, aoVivo);
      const veredito = avaliarLiberacao(situacao, this.limites);

      return {
        podePedir: veredito.pode,
        restantesNoAno: veredito.restantesNoAno,
        limiteAnual: this.limites.maximoPorAno,
        motivo: veredito.pode ? null : veredito.motivo,
        proximaLiberacaoEm: veredito.pode ? null : (veredito.proximaEm?.toISOString() ?? null),
        ativaAte: situacao.ativaAte?.toISOString() ?? null,
        bloqueado: situacao.bloqueado,
        simulado: false,
      } satisfies SaldoDeLiberacao;
    });
  }

  /**
   * A situação na fonte da verdade, e a cópia local atualizada com ela.
   *
   * É chamada externa dentro do request, exceção consciente ao §3.3, como o login da
   * Central: o cliente precisa ver agora se está bloqueado, e o app espera a
   * resposta na mesma tela. Decisão de 23/09/2026, registrada em docs/PROGRESSO.md.
   */
  private async situacaoAoVivo(contratoId: string): Promise<SituacaoFinanceira | null> {
    const s = await this.ixc.situacaoFinanceira(contratoId);
    await this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const atual = await tx.contract.findUnique({ where: { id: contratoId }, select: { status: true } });
      if (!atual) return;
      // Só alterna entre bloqueado e ativo: suspenso e cancelado são decisões que o
      // espelho do IXC traz pela sincronização, não esta consulta.
      const status =
        s.bloqueado ? 'bloqueado' : atual.status === 'bloqueado' ? 'ativo' : atual.status;
      await tx.contract.update({
        where: { id: contratoId },
        data: { status, isDelinquent: s.inadimplente, daysOverdue: s.diasEmAtraso },
      });
    });
    return s;
  }

  async conceder(
    ator: Ator,
    contratoId: string,
    dados: { chamadoId?: string },
    chaveDeIdempotencia: string,
  ): Promise<LiberacaoConcedida> {
    await this.uow.executar(ator, (tx) => this.exigirContrato(tx, contratoId));
    const aoVivo = await this.situacaoAoVivo(contratoId).catch((erro: unknown) => {
      if (erro instanceof FalhaDeIntegracao) {
        throw new ConflictException({ mensagem: erro.mensagemParaOCliente });
      }
      throw erro;
    });

    // A regra do app ANTES do IXC. Na ordem inversa, uma recusa daqui chegaria
    // depois de o IXC já ter desbloqueado — o cliente leria "não pode" com o
    // desbloqueio de confiança dele gasto.
    const previa = await this.uow.executar(ator, async (tx, auditar) => {
      const veredito = avaliarLiberacao(
        await this.situacaoDoContrato(tx, contratoId, aoVivo),
        this.limites,
      );
      if (!veredito.pode) {
        await auditar({
          action: 'trust_release.denied',
          entity: 'contract',
          entityId: contratoId,
          after: { motivo: veredito.motivo, restantes: veredito.restantesNoAno, origem: 'app' },
        });
      }
      return veredito;
    });
    if (!previa.pode) throw new ConflictException({ mensagem: previa.motivo });

    // A chamada ao IXC acontece fora da transação: manter uma transação aberta
    // durante segundos de rede prende conexão do pool e aumenta a janela de corrida.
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

    // Liberação vencida sai do índice de "uma ativa por contrato". Sem isto a
    // primeira liberação de um contrato bloqueava todas as seguintes para sempre: o
    // índice só olha `revoked_at`, e nada preenchia o campo quando o prazo acabava.
    // O motivo `venceu` mantém a liberação na conta do ano. Transação de sistema: é
    // manutenção do histórico, não ação do cliente.
    await this.uow.executar(ATOR_SISTEMA, (tx) =>
      tx.trustRelease.updateMany({
        where: { contractId: contratoId, revokedAt: null, expiresAt: { lte: new Date() } },
        data: { revokedAt: new Date(), reason: MOTIVO_VENCEU },
      }),
    );

    const veredito = previa;
    const resultado = await this.uow.executar(ator, async (tx, auditar) => {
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
              simulado: noIxc.simulado,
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

  private async exigirContrato(tx: Tx, contratoId: string): Promise<void> {
    // A RLS já esconde contrato de outro cliente; aqui ele vira 404, não 403 — 403
    // confirmaria que existe.
    const existe = await tx.contract.findFirst({
      where: { id: contratoId, deletedAt: null },
      select: { id: true },
    });
    if (!existe) throw new NotFoundException({ mensagem: 'Contrato não encontrado.' });
  }

  private async situacaoDoContrato(
    tx: Tx,
    contratoId: string,
    aoVivo: SituacaoFinanceira | null,
  ): Promise<SituacaoDoContrato> {
    const contrato = await tx.contract.findFirst({
      where: { id: contratoId, deletedAt: null },
      select: { status: true, isDelinquent: true },
    });
    if (!contrato) throw new NotFoundException({ mensagem: 'Contrato não encontrado.' });

    const umAnoAtras = new Date(Date.now() - 365 * 86400_000);
    const agora = new Date();
    const inadimplente = aoVivo?.inadimplente ?? contrato.isDelinquent;

    const doAno = await tx.trustRelease.findMany({
      where: {
        contractId: contratoId,
        grantedAt: { gte: umAnoAtras },
        // Vencida conta no ano; revogada por outro motivo (anulada, simulada) não.
        OR: [{ revokedAt: null }, { reason: MOTIVO_VENCEU }],
      },
      orderBy: { grantedAt: 'desc' },
      select: { grantedAt: true, expiresAt: true },
    });

    const ativa = doAno.find((l) => l.expiresAt > agora) ?? null;

    // §4.3: liberação que venceu e o cliente segue inadimplente. Confiamos uma vez e
    // não fomos pagos — é o caso que a regra manda bloquear.
    const vencidaSemPagamento = inadimplente && doAno.some((l) => l.expiresAt <= agora);

    return {
      concedidasNoAno: doAno.length,
      ultimaConcedidaEm: doAno[0]?.grantedAt ?? null,
      temAtiva: Boolean(ativa),
      ativaAte: ativa?.expiresAt ?? null,
      vencidaSemPagamento,
      contratoCancelado: contrato.status === 'cancelado',
      bloqueado: aoVivo?.bloqueado ?? contrato.status === 'bloqueado',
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
      const criada = await tx.message.create({
        data: {
          ticketId: chamadoId,
          senderKind: 'system',
          kind: 'sistema',
          body: `Seu sinal foi liberado e fica ativo até ${quando}.`,
          metadata: { evento: 'trust_release.grant', expira_em: expiraEm },
        },
      });
      await espelharNoNoc(tx, { ticketId: chamadoId, mensagemIds: [criada.id] });
      return criada;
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
