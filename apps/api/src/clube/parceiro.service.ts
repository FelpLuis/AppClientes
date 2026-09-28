import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CategoriaParceiro,
  CupomNoParceiro,
  OfertaDoParceiro,
  PainelDoParceiro,
} from '@updown/contracts';
import { paraBytes } from '@updown/db';
import { ATOR_SISTEMA, type Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { gerarCodigoDeCupom, hashDoCodigo, normalizarCodigo } from './codigo-de-cupom';
import { selo } from './clube.service';

/** O que sobra de um cupom depois que a RLS do parceiro fez o filtro. */
interface CupomCru {
  id: string;
  customerId: string;
  offerId: string;
  nonce: string;
  issuedAt: Date;
  expiresAt: Date;
  redeemedAt: Date | null;
  offer: { title: string };
}

/**
 * Painel do parceiro (§10).
 *
 * A regra desta classe inteira cabe em uma linha: **o parceiro vê o primeiro nome e o
 * código. Nada além disso.**
 *
 * E isso não é promessa da camada de serviço — é o que o banco permite. A política de
 * `customers` exige `app_is_staff()` ou o próprio `customer_id`, e o parceiro não é
 * nenhum dos dois: um `include: { customer: true }` distraído aqui devolveria vazio
 * em vez de vazar cadastro. O primeiro nome que o painel mostra é buscado numa
 * transação separada, em contexto de sistema, pedindo uma coluna só — o caminho é
 * estreito e visível justamente porque atravessa a barreira.
 */
@Injectable()
export class ParceiroService {
  constructor(private readonly uow: UnidadeDeTrabalho) {}

  async painel(ator: Ator): Promise<PainelDoParceiro> {
    return this.uow.executar(ator, async (tx) => {
      const parceiro = await tx.partner.findFirst({ where: { id: ator.partnerId!, deletedAt: null } });
      if (!parceiro) throw new NotFoundException({ mensagem: 'Parceiro não encontrado.' });

      const ofertas = await tx.offer.findMany({
        where: { partnerId: ator.partnerId!, deletedAt: null },
        orderBy: { endsAt: 'desc' },
      });

      const resgatesPorOferta = await tx.coupon.groupBy({
        by: ['offerId'],
        where: { offerId: { in: ofertas.map((o) => o.id) }, redeemedAt: { not: null } },
        _count: { _all: true },
      });
      const resgatados = new Map(resgatesPorOferta.map((r) => [r.offerId, r._count._all]));

      const linhas = ofertas.map((o) => {
        const baixas = resgatados.get(o.id) ?? 0;
        return {
          id: o.id,
          titulo: o.title,
          selo: selo(o.discountType, o.discountValue),
          status: o.status as OfertaDoParceiro['status'],
          comecaEm: o.startsAt.toISOString(),
          terminaEm: o.endsAt.toISOString(),
          cotaTotal: o.totalQuota,
          emitidos: o.emittedCount,
          resgatados: baixas,
          conversao: o.emittedCount === 0 ? 0 : Math.round((baixas / o.emittedCount) * 100),
        } satisfies OfertaDoParceiro;
      });

      const emitidos = linhas.reduce((s, l) => s + l.emitidos, 0);
      const baixados = linhas.reduce((s, l) => s + l.resgatados, 0);

      return {
        parceiro: parceiro.name,
        categoria: parceiro.category as CategoriaParceiro,
        ofertas: linhas,
        emitidos,
        resgatados: baixados,
        conversao: emitidos === 0 ? 0 : Math.round((baixados / emitidos) * 100),
      } satisfies PainelDoParceiro;
    });
  }

  async cupons(ator: Ator, ofertaId?: string): Promise<CupomNoParceiro[]> {
    const cupons = await this.uow.executar(ator, async (tx) =>
      tx.coupon.findMany({
        where: {
          offer: { partnerId: ator.partnerId! },
          ...(ofertaId ? { offerId: ofertaId } : {}),
        },
        include: { offer: { select: { title: true } } },
        orderBy: { issuedAt: 'desc' },
        take: 100,
      }),
    );

    return this.comPrimeiroNome(cupons);
  }

  /**
   * Baixa do cupom, por código digitado ou lido do QR.
   *
   * A busca é por `code_hmac`, não por igualdade de texto: o código em claro não
   * existe no banco. E a baixa é um UPDATE condicionado a `redeemed_at IS NULL` —
   * dois balconistas lendo o mesmo QR ao mesmo tempo, um ganha e o outro ouve "este
   * cupom já foi usado", que é exatamente o que deve acontecer.
   */
  async darBaixa(ator: Ator, codigoBruto: string): Promise<CupomNoParceiro> {
    const codigo = normalizarCodigo(codigoBruto);
    if (!codigo) {
      throw new NotFoundException({
        mensagem: 'Este código não tem o formato de um cupom UpDown. Confira os caracteres.',
      });
    }

    const resultado = await this.uow.executar(ator, async (tx, auditar) => {
      const cupom = await tx.coupon.findFirst({
        where: {
          codeHmac: paraBytes(hashDoCodigo(codigo)),
          // Redundante com a RLS, e é para ser: se um dia alguém afrouxar a política,
          // o cupom de outro parceiro ainda não é baixado aqui.
          offer: { partnerId: ator.partnerId! },
        },
        include: { offer: { select: { title: true } } },
      });

      if (!cupom) {
        await auditar({
          action: 'coupon.redeem_failed',
          entity: 'partner',
          entityId: ator.partnerId,
          actorKind: 'partner',
          actorId: ator.id,
          after: { motivo: 'codigo_desconhecido' },
        });
        return { recusa: 'Cupom não encontrado para as suas ofertas.' } as const;
      }

      if (cupom.redeemedAt) {
        return { recusa: `Este cupom já foi usado em ${emPtBr(cupom.redeemedAt)}.` } as const;
      }

      if (cupom.expiresAt <= new Date()) {
        await auditar({
          action: 'coupon.redeem_failed',
          entity: 'coupon',
          entityId: cupom.id,
          actorKind: 'partner',
          actorId: ator.id,
          after: { motivo: 'expirado', expirou_em: cupom.expiresAt.toISOString() },
        });
        return {
          recusa: 'Este cupom venceu. Peça ao cliente para resgatar de novo no app.',
        } as const;
      }

      const baixados = await tx.coupon.updateMany({
        where: { id: cupom.id, redeemedAt: null },
        data: {
          redeemedAt: new Date(),
          redeemedByPartnerUserId: ator.id,
          redeemedByPartnerUser: ator.id,
        },
      });

      // Zero linhas = outro balconista chegou antes, entre o SELECT e o UPDATE.
      if (baixados.count === 0) {
        return { recusa: 'Este cupom acabou de ser usado em outro caixa.' } as const;
      }

      // Ação sensível: entra na cadeia de auditoria (invariante 1).
      await auditar({
        action: 'coupon.redeem',
        entity: 'coupon',
        entityId: cupom.id,
        actorKind: 'partner',
        actorId: ator.id,
        after: {
          oferta: cupom.offerId,
          parceiro: ator.partnerId,
          usuario_do_parceiro: ator.id,
        },
      });

      return {
        cupom: { ...cupom, redeemedAt: new Date() } satisfies CupomCru,
      } as const;
    });

    if ('recusa' in resultado) throw new ConflictException({ mensagem: resultado.recusa });

    const [comNome] = await this.comPrimeiroNome([resultado.cupom]);
    return comNome!;
  }

  /**
   * O primeiro nome, e só ele.
   *
   * Transação própria, em contexto de sistema, porque a RLS — corretamente — não
   * deixa o parceiro tocar em `customers`. O `select` pede `name`; documento,
   * telefone, endereço e contrato não chegam nem a sair do banco, e o que volta para
   * o painel é a primeira palavra do nome.
   *
   * Este é o único ponto do código em que dado de cliente atravessa para o lado do
   * parceiro. Ele é estreito e está num lugar só de propósito: espalhar a travessia
   * é como o vazamento nasce sem ninguém decidir por ele.
   */
  private async comPrimeiroNome(cupons: CupomCru[]): Promise<CupomNoParceiro[]> {
    if (cupons.length === 0) return [];

    const nomes = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const linhas = await tx.customer.findMany({
        where: { id: { in: [...new Set(cupons.map((c) => c.customerId))] } },
        select: { id: true, name: true },
      });
      return new Map(linhas.map((l) => [l.id, l.name]));
    });

    return cupons.map((c) => ({
      id: c.id,
      codigo: gerarCodigoDeCupom(c.offerId, c.customerId, c.nonce),
      oferta: c.offer.title,
      primeiroNome: primeiroNome(nomes.get(c.customerId)),
      emitidoEm: c.issuedAt.toISOString(),
      expiraEm: c.expiresAt.toISOString(),
      resgatadoEm: c.redeemedAt?.toISOString() ?? null,
    }));
  }
}

/** "Ana Paula Silva" -> "Ana". É o máximo que o parceiro vê de quem está no balcão. */
export function primeiroNome(nome: string | undefined): string {
  if (!nome) return 'Cliente';
  return nome.trim().split(/\s+/)[0] ?? 'Cliente';
}

function emPtBr(data: Date): string {
  return data.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
