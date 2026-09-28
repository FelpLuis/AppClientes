import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CreditarIndicacao,
  CriarSorteio,
  EditarSorteio,
  IndicacaoNoPainel,
  RecusarIndicacao,
  SorteioNoConsole,
} from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { SorteioService } from '../sorteio/sorteio.service';

/** Quem pode entrar num sorteio: a regra aplicada no fechamento, escrita para o cliente. */
const ELEGIBILIDADE = 'contrato ativo + adimplente + app visto nos ultimos 30 dias';

/**
 * Indicações e sorteios pelo painel.
 *
 * Operar o sorteio (comprometer, fechar, apurar, revelar) continua no fluxo de
 * quatro passos que já existia. Aqui entra o que faltava antes dele: criar e editar
 * — e editar só em rascunho. Depois do commit, mudar regra ou prêmio seria mudar o
 * sorteio depois de publicado o compromisso, que é exatamente o que o commit impede.
 */
@Injectable()
export class EngajamentoDoPainelService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly sorteios: SorteioService,
  ) {}

  // --------------------------------------------------------------- indicações

  async indicacoes(ator: Ator, status?: string): Promise<IndicacaoNoPainel[]> {
    const lista = await this.uow.executar(ator, (tx) =>
      tx.referral.findMany({
        where: { deletedAt: null, ...(status ? { status } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: { referrer: { select: { name: true } }, reward: true },
      }),
    );
    return lista.map((r) => ({
      id: r.id,
      codigo: r.code,
      indicador: r.referrer.name,
      status: r.status as IndicacaoNoPainel['status'],
      recompensa: r.rewardStatus as IndicacaoNoPainel['recompensa'],
      recompensaCentavos: r.reward?.amountCents ?? r.rewardAmountCents,
      motivoDaRecusa: r.rejectionReason,
      criadaEm: r.createdAt.toISOString(),
      convertidaEm: r.convertedAt?.toISOString() ?? null,
      creditadaEm: r.reward?.creditedAt?.toISOString() ?? null,
    }));
  }

  async recusarIndicacao(ator: Ator, id: string, dados: RecusarIndicacao): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const r = await tx.referral.findFirst({ where: { id, deletedAt: null }, include: { reward: true } });
      if (!r) throw new NotFoundException({ mensagem: 'Indicação não encontrada.' });
      if (r.reward?.status === 'creditado') {
        throw new ConflictException({
          mensagem: 'Esta indicação já teve o crédito lançado. Estorne no IXC antes de recusar.',
        });
      }
      await tx.referral.update({
        where: { id },
        data: { status: 'recusado', rejectionReason: dados.motivo, rewardStatus: 'negado', updatedAt: new Date() },
      });
      if (r.reward) {
        await tx.referralReward.update({ where: { id: r.reward.id }, data: { status: 'estornado' } });
      }
      await auditar({ action: 'referral.reject', entity: 'referral', entityId: id, after: { motivo: dados.motivo } });
    });
  }

  /**
   * Marca o crédito como lançado. O lançamento em si é feito no IXC por quem tem
   * acesso ao financeiro; aqui fica o registro — e a referência para conferir.
   */
  async creditarIndicacao(ator: Ator, id: string, dados: CreditarIndicacao): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const r = await tx.referral.findFirst({ where: { id, deletedAt: null }, include: { reward: true } });
      if (!r) throw new NotFoundException({ mensagem: 'Indicação não encontrada.' });
      if (!r.reward || r.rewardStatus !== 'aprovado') {
        throw new ConflictException({
          mensagem: 'Só indicação convertida, com recompensa aprovada, pode ser creditada.',
        });
      }
      const agora = new Date();
      await tx.referralReward.update({
        where: { id: r.reward.id },
        data: { status: 'creditado', creditedAt: agora, ixcReference: dados.referenciaNoIxc },
      });
      await tx.referral.update({ where: { id }, data: { rewardStatus: 'creditado', updatedAt: agora } });
      await auditar({
        action: 'referral.credit',
        entity: 'referral',
        entityId: id,
        after: { valor_centavos: r.reward.amountCents, referencia_ixc: dados.referenciaNoIxc },
      });
    });
  }

  /**
   * Some do painel e do app do indicador. A antifraude continua contando com ela —
   * excluir não pode zerar o limite mensal de ninguém — e a recompensa já lançada
   * continua em `referral_rewards`.
   */
  async excluirIndicacao(ator: Ator, id: string): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const r = await tx.referral.findFirst({ where: { id, deletedAt: null } });
      if (!r) throw new NotFoundException({ mensagem: 'Indicação não encontrada.' });
      await tx.referral.update({ where: { id }, data: { deletedAt: new Date(), updatedAt: new Date() } });
      await auditar({
        action: 'referral.delete',
        entity: 'referral',
        entityId: id,
        before: { status: r.status, recompensa: r.rewardStatus },
        after: { removido: true },
      });
    });
  }

  // ----------------------------------------------------------------- sorteios

  async criarSorteio(ator: Ator, dados: CriarSorteio): Promise<SorteioNoConsole> {
    const id = await this.uow.executar(ator, async (tx, auditar) => {
      const criado = await tx.raffle.create({
        data: {
          title: dados.titulo,
          prizeDescription: dados.premio,
          rulesMd: dados.regrasMd,
          drawAt: new Date(dados.sorteioEm),
          opensAt: dados.abreEm ? new Date(dados.abreEm) : null,
          authorizationNumber: dados.numeroDaAutorizacao ?? null,
          simulated: !dados.valendo,
          eligibilityRef: ELEGIBILIDADE,
          status: 'rascunho',
        },
      });
      await auditar({
        action: 'raffle.create',
        entity: 'raffle',
        entityId: criado.id,
        after: { titulo: dados.titulo, valendo: dados.valendo },
      });
      return criado.id;
    });
    return this.doConsole(ator, id);
  }

  async editarSorteio(ator: Ator, id: string, dados: EditarSorteio): Promise<SorteioNoConsole> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.raffle.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Sorteio não encontrado.' });
      if (atual.status !== 'rascunho') {
        throw new ConflictException({
          mensagem:
            'Este sorteio já foi comprometido. Mudar regra, prêmio ou data agora quebraria a ' +
            'prova pública — crie outro sorteio.',
        });
      }
      await tx.raffle.update({
        where: { id },
        data: {
          ...(dados.titulo !== undefined ? { title: dados.titulo } : {}),
          ...(dados.premio !== undefined ? { prizeDescription: dados.premio } : {}),
          ...(dados.regrasMd !== undefined ? { rulesMd: dados.regrasMd } : {}),
          ...(dados.sorteioEm !== undefined ? { drawAt: new Date(dados.sorteioEm) } : {}),
          ...(dados.abreEm !== undefined ? { opensAt: dados.abreEm ? new Date(dados.abreEm) : null } : {}),
          ...(dados.numeroDaAutorizacao !== undefined
            ? { authorizationNumber: dados.numeroDaAutorizacao }
            : {}),
          ...(dados.valendo !== undefined ? { simulated: !dados.valendo } : {}),
          updatedAt: new Date(),
        },
      });
      await auditar({ action: 'raffle.update', entity: 'raffle', entityId: id, after: { ...dados } });
    });
    return this.doConsole(ator, id);
  }

  /**
   * Some do app e do console. A página pública de verificação continua respondendo:
   * quem já tinha o link de um sorteio comprometido precisa continuar conseguindo
   * conferir — excluir não pode virar jeito de esconder um resultado.
   */
  async excluirSorteio(ator: Ator, id: string): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.raffle.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Sorteio não encontrado.' });
      await tx.raffle.update({ where: { id }, data: { deletedAt: new Date(), updatedAt: new Date() } });
      await auditar({
        action: 'raffle.delete',
        entity: 'raffle',
        entityId: id,
        before: { titulo: atual.title, status: atual.status },
        after: { removido: true },
      });
    });
  }

  private async doConsole(ator: Ator, id: string): Promise<SorteioNoConsole> {
    const todos = await this.sorteios.paraOConsole(ator);
    const s = todos.find((x) => x.id === id);
    if (!s) throw new NotFoundException({ mensagem: 'Sorteio não encontrado.' });
    return s;
  }
}
