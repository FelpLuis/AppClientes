import { Injectable, NotFoundException } from '@nestjs/common';
import type { CriarPlano, EditarPlano, PlanoNoPainel } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';

interface LinhaDePlano {
  id: string;
  name: string;
  subtitle: string | null;
  speedDownMbps: number;
  speedUpMbps: number;
  monthlyPriceCents: number;
  highlights: string[];
  ordem: number;
  status: string;
  updatedAt: Date;
  _count: { contracts: number };
}

const comContagem = { _count: { select: { contracts: true } } } as const;

/**
 * Planos da vitrine do app, pelo console (migration 019).
 *
 * Quem muda preço é o Comercial, e a vitrine tem de bater com o site. Toda mudança
 * vai para o `audit_log` com o antes e o depois: preço errado no app é reclamação no
 * Procon, e a primeira pergunta é "quem mudou e quando".
 *
 * Desligar (`status = 'descontinuado'`) tira da vitrine e mantém o plano de quem já
 * tem. Excluir é lógico, como todo o painel (migration 017).
 */
@Injectable()
export class PlanosDoPainelService {
  constructor(private readonly uow: UnidadeDeTrabalho) {}

  async listar(ator: Ator): Promise<PlanoNoPainel[]> {
    const planos = await this.uow.executar(ator, (tx) =>
      tx.plan.findMany({
        where: { deletedAt: null },
        orderBy: [{ ordem: 'asc' }, { speedDownMbps: 'asc' }],
        include: comContagem,
      }),
    );
    return planos.map(paraPainel);
  }

  async criar(ator: Ator, dados: CriarPlano): Promise<PlanoNoPainel> {
    const plano = await this.uow.executar(ator, async (tx, auditar) => {
      const criado = await tx.plan.create({
        data: {
          name: dados.nome,
          subtitle: dados.subtitulo || null,
          speedDownMbps: dados.descidaMbps,
          speedUpMbps: dados.subidaMbps,
          monthlyPriceCents: dados.mensalidadeCentavos,
          highlights: limpar(dados.destaques ?? []),
          ordem: dados.ordem ?? 1,
          status: dados.ativo === false ? 'descontinuado' : 'ativo',
        },
        include: comContagem,
      });
      await auditar({
        action: 'plan.create',
        entity: 'plan',
        entityId: criado.id,
        after: resumo(criado),
      });
      return criado;
    });
    return paraPainel(plano);
  }

  async editar(ator: Ator, id: string, dados: EditarPlano): Promise<PlanoNoPainel> {
    const plano = await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.plan.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Plano não encontrado.' });
      const atualizado = await tx.plan.update({
        where: { id },
        data: {
          ...(dados.nome !== undefined ? { name: dados.nome } : {}),
          ...(dados.subtitulo !== undefined ? { subtitle: dados.subtitulo || null } : {}),
          ...(dados.descidaMbps !== undefined ? { speedDownMbps: dados.descidaMbps } : {}),
          ...(dados.subidaMbps !== undefined ? { speedUpMbps: dados.subidaMbps } : {}),
          ...(dados.mensalidadeCentavos !== undefined
            ? { monthlyPriceCents: dados.mensalidadeCentavos }
            : {}),
          ...(dados.destaques !== undefined ? { highlights: limpar(dados.destaques) } : {}),
          ...(dados.ordem !== undefined ? { ordem: dados.ordem } : {}),
          ...(dados.ativo !== undefined ? { status: dados.ativo ? 'ativo' : 'descontinuado' } : {}),
          updatedAt: new Date(),
        },
        include: comContagem,
      });
      await auditar({
        action: 'plan.update',
        entity: 'plan',
        entityId: id,
        before: resumo(atual),
        after: resumo(atualizado),
      });
      return atualizado;
    });
    return paraPainel(plano);
  }

  async excluir(ator: Ator, id: string): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.plan.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Plano não encontrado.' });
      await tx.plan.update({
        where: { id },
        data: { deletedAt: new Date(), status: 'descontinuado', updatedAt: new Date() },
      });
      await auditar({
        action: 'plan.delete',
        entity: 'plan',
        entityId: id,
        before: resumo(atual),
        after: { removido: true },
      });
    });
  }
}

/** Sem repetida: o cartão do app mostra cada uma com um check. */
function limpar(destaques: string[]): string[] {
  return [...new Set(destaques.map((d) => d.trim()).filter(Boolean))];
}

function resumo(p: Omit<LinhaDePlano, '_count' | 'id' | 'updatedAt'>) {
  return {
    nome: p.name,
    subtitulo: p.subtitle,
    descida_mbps: p.speedDownMbps,
    subida_mbps: p.speedUpMbps,
    mensalidade_centavos: p.monthlyPriceCents,
    destaques: p.highlights,
    ordem: p.ordem,
    status: p.status,
  };
}

function paraPainel(p: LinhaDePlano): PlanoNoPainel {
  return {
    id: p.id,
    nome: p.name,
    subtitulo: p.subtitle,
    descidaMbps: p.speedDownMbps,
    subidaMbps: p.speedUpMbps,
    mensalidadeCentavos: p.monthlyPriceCents,
    destaques: p.highlights,
    ordem: p.ordem,
    ativo: p.status === 'ativo',
    contratos: p._count.contracts,
    atualizadoEm: p.updatedAt.toISOString(),
  };
}
