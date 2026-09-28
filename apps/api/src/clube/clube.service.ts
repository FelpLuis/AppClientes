import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type {
  ConsultaDoClube,
  Cupom,
  ImpedimentoDeResgate,
  OfertaDoClube,
  CategoriaParceiro,
  TipoDesconto,
} from '@updown/contracts';
import { paraBytes } from '@updown/db';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import {
  conteudoDoQr,
  gerarCodigoDeCupom,
  gerarNonce,
  hashDoCodigo,
} from './codigo-de-cupom';

/** Quanto tempo o cupom vale depois de resgatado. TODO(negócio): confirmar com o Comercial. */
const DIAS_DE_VALIDADE = 30;

/**
 * Clube de Cupons (§10).
 *
 * A regra difícil aqui não é listar oferta, é **não furar a cota**. Duas pessoas
 * tocando no botão ao mesmo tempo, ou a mesma pessoa tocando duas vezes, leem o mesmo
 * contador e passam as duas por qualquer `if`. Por isso a cota mora no banco:
 *
 *  - cota total → `offers.emitted_count` com `CHECK (emitted_count <= total_quota)`,
 *    incrementado pelo gatilho `coupons_cotas`, que trava a linha da oferta;
 *  - cota por cliente → `UNIQUE (offer_id, customer_id, sequencia)`.
 *
 * O serviço ainda checa antes, mas só para dar uma mensagem decente. **Quem garante é
 * a constraint** — e é por isso que o `catch` de violação abaixo não é defensivo
 * demais: ele é o caminho normal quando dois toques chegam juntos.
 */
@Injectable()
export class ClubeService {
  private readonly logger = new Logger('clube');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  async ofertas(ator: Ator, consulta: ConsultaDoClube): Promise<OfertaDoClube[]> {
    return this.uow.executar(ator, async (tx) => {
      const agora = new Date();
      const ofertas = await tx.offer.findMany({
        where: {
          status: 'publicada',
          deletedAt: null,
          startsAt: { lte: agora },
          endsAt: { gt: agora },
          partner: {
            status: 'ativo',
            deletedAt: null,
            ...(consulta.categoria ? { category: consulta.categoria } : {}),
          },
          ...(consulta.busca
            ? {
                OR: [
                  { title: { contains: consulta.busca, mode: 'insensitive' as const } },
                  { partner: { name: { contains: consulta.busca, mode: 'insensitive' as const } } },
                ],
              }
            : {}),
        },
        include: { partner: true },
        orderBy: [{ endsAt: 'asc' }],
      });

      // Um SELECT para todos os cupons do cliente nestas ofertas, em vez de um por
      // cartão: a aba do clube abre com 8 ofertas na tela e N+1 aqui é visível.
      const meusCupons = await tx.coupon.findMany({
        where: { customerId: ator.customerId!, offerId: { in: ofertas.map((o) => o.id) } },
        select: { id: true, offerId: true, redeemedAt: true },
      });
      const porOferta = new Map<string, typeof meusCupons>();
      for (const c of meusCupons) {
        porOferta.set(c.offerId, [...(porOferta.get(c.offerId) ?? []), c]);
      }

      const contratoAtivo = await tx.contract.findFirst({
        where: { customerId: ator.customerId!, status: 'ativo', deletedAt: null },
        select: { id: true },
      });

      const logos = new Map<string, string | null>();
      for (const oferta of ofertas) {
        if (oferta.partner.logoKey && !logos.has(oferta.partner.logoKey)) {
          logos.set(
            oferta.partner.logoKey,
            await this.armazenamento.urlParaLer(oferta.partner.logoKey).catch(() => null),
          );
        }
      }

      return ofertas.map((oferta) => {
        const meus = porOferta.get(oferta.id) ?? [];
        const restantes =
          oferta.totalQuota === null ? null : Math.max(0, oferta.totalQuota - oferta.emittedCount);

        let impedimento: ImpedimentoDeResgate | null = null;
        if (!contratoAtivo) impedimento = 'contrato_inativo';
        else if (restantes !== null && restantes <= 0) impedimento = 'cota_esgotada';
        else if (meus.length >= oferta.perCustomerQuota) impedimento = 'ja_resgatou';

        return {
          id: oferta.id,
          parceiroId: oferta.partnerId,
          parceiro: oferta.partner.name,
          categoria: oferta.partner.category as CategoriaParceiro,
          logoUrl: oferta.partner.logoKey ? (logos.get(oferta.partner.logoKey) ?? null) : null,
          siteUrl: oferta.partner.siteUrl,
          titulo: oferta.title,
          regrasMd: oferta.rulesMd,
          tipoDesconto: oferta.discountType as TipoDesconto,
          valorDesconto: oferta.discountValue,
          selo: selo(oferta.discountType, oferta.discountValue),
          terminaEm: oferta.endsAt.toISOString(),
          restantes,
          podeResgatar: impedimento === null,
          impedimento,
          cupomId: meus[0]?.id ?? null,
        } satisfies OfertaDoClube;
      });
    });
  }

  async meusCupons(ator: Ator): Promise<Cupom[]> {
    return this.uow.executar(ator, async (tx) => {
      const cupons = await tx.coupon.findMany({
        where: { customerId: ator.customerId! },
        include: { offer: { include: { partner: true } }, baixadoPor: true },
        orderBy: { issuedAt: 'desc' },
        take: 50,
      });

      // O código em claro NÃO está no banco — só o HMAC dele. Para a tela desenhar o
      // QR de novo, o código é rederivado da mesma tripla (oferta, cliente, nonce).
      // É por isso que o nonce é coluna: ele não é segredo, o pepper é.
      return cupons.map((c) => {
        const codigo = gerarCodigoDeCupom(c.offerId, c.customerId, c.nonce);
        return {
          id: c.id,
          ofertaId: c.offerId,
          oferta: c.offer.title,
          parceiro: c.offer.partner.name,
          categoria: c.offer.partner.category as CategoriaParceiro,
          codigo,
          qr: conteudoDoQr(codigo),
          selo: selo(c.offer.discountType, c.offer.discountValue),
          regrasMd: c.offer.rulesMd,
          emitidoEm: c.issuedAt.toISOString(),
          expiraEm: c.expiresAt.toISOString(),
          resgatadoEm: c.redeemedAt?.toISOString() ?? null,
          resgatadoPor: c.baixadoPor?.name ?? null,
        } satisfies Cupom;
      });
    });
  }

  /**
   * Resgate.
   *
   * Sem `Idempotency-Key` obrigatória aqui, ao contrário do reboot: o segundo toque
   * não causa dano — ele esbarra na cota e vira "você já tem este cupom". A chave
   * continua aceita pelo interceptor, e é o que o app manda.
   */
  async resgatar(ator: Ator, ofertaId: string): Promise<Cupom> {
    const resultado = await this.uow.executar(ator, async (tx, auditar) => {
      const agora = new Date();
      const oferta = await tx.offer.findFirst({
        where: { id: ofertaId, deletedAt: null, partner: { deletedAt: null } },
        include: { partner: true },
      });
      if (!oferta || oferta.status !== 'publicada') {
        throw new NotFoundException({ mensagem: 'Esta oferta não está mais disponível.' });
      }
      if (oferta.endsAt <= agora || oferta.startsAt > agora) {
        return { recusa: 'Esta oferta não está no ar neste momento.' } as const;
      }

      const contrato = await tx.contract.findFirst({
        where: { customerId: ator.customerId!, status: 'ativo', deletedAt: null },
        select: { id: true },
      });
      if (!contrato) {
        return {
          recusa: 'O clube é para contratos ativos. Fale com a gente para reativar o seu.',
        } as const;
      }

      const nonce = gerarNonce();
      const codigo = gerarCodigoDeCupom(ofertaId, ator.customerId!, nonce);
      const expiraEm = new Date(agora.getTime() + DIAS_DE_VALIDADE * 86400_000);

      try {
        const cupom = await tx.coupon.create({
          data: {
            offerId: ofertaId,
            customerId: ator.customerId!,
            codeHmac: paraBytes(hashDoCodigo(codigo)),
            nonce,
            expiresAt: expiraEm,
          },
        });

        // O código não entra no audit_log: ele é o segredo que vale o desconto, e o
        // log é lido pelo supervisor. Fica o id do cupom, que é o que rastreia.
        await auditar({
          action: 'coupon.issue',
          entity: 'coupon',
          entityId: cupom.id,
          after: {
            oferta: ofertaId,
            parceiro: oferta.partner.name,
            expira_em: expiraEm.toISOString(),
            sequencia: cupom.sequencia,
          },
        });

        return { cupom, oferta, codigo } as const;
      } catch (erro) {
        const cota = qualCotaEstourou(erro);
        if (!cota) throw erro;

        this.logger.warn(
          { oferta: ofertaId, cliente: ator.customerId, cota },
          'cota do cupom barrou o resgate — a constraint fez o trabalho',
        );

        // Qual das duas cotas estourou sai do PRÓPRIO erro, e não de uma consulta.
        // Consultar aqui seria consultar dentro de uma transação já abortada pelo
        // Postgres: o `SELECT` seguinte falha com "current transaction is aborted" e
        // o cliente recebe 500 em vez do 409 que a constraint acabou de produzir.
        return {
          recusa:
            cota === 'por_cliente'
              ? 'Você já resgatou esta oferta. Veja o cupom em "Meus cupons".'
              : 'Os cupons desta oferta acabaram. Novos lotes aparecem aqui.',
        } as const;
      }
    });

    if ('recusa' in resultado) throw new ConflictException({ mensagem: resultado.recusa });

    const { cupom, oferta, codigo } = resultado;
    return {
      id: cupom.id,
      ofertaId: oferta.id,
      oferta: oferta.title,
      parceiro: oferta.partner.name,
      categoria: oferta.partner.category as CategoriaParceiro,
      codigo,
      qr: conteudoDoQr(codigo),
      selo: selo(oferta.discountType, oferta.discountValue),
      regrasMd: oferta.rulesMd,
      emitidoEm: cupom.issuedAt.toISOString(),
      expiraEm: cupom.expiresAt.toISOString(),
      resgatadoEm: null,
      resgatadoPor: null,
    } satisfies Cupom;
  }

}

/** Texto do selo do cartão. Em um lugar só — ele aparece na lista e no cupom. */
export function selo(tipo: string, valor: number): string {
  if (tipo === 'percentual') return `${valor}% OFF`;
  if (tipo === 'reais') return `R$ ${(valor / 100).toFixed(2).replace('.', ',')} OFF`;
  return 'Brinde';
}

/**
 * P2002 (unicidade, a cota por cliente) e 23514 (CHECK, a cota total).
 *
 * Os dois chegam por caminhos diferentes do Prisma: o primeiro tipado, o segundo
 * como erro cru do Postgres vindo do `RAISE` do gatilho.
 */
export type CotaEstourada = 'por_cliente' | 'total';

/**
 * Qual cota o banco recusou — ou `null` quando o erro é outra coisa.
 *
 * Os dois caminhos chegam diferente:
 *
 *  - **cota por cliente** vem do índice `coupons_cota_por_cliente` (o Prisma tipa e
 *    entrega `P2002`) ou do `RAISE` do gatilho, que chega como erro cru do Postgres
 *    embrulhado em `PrismaClientUnknownRequestError`, sem `code` tipado;
 *  - **cota total** vem do `CHECK offers_cota_total`, também cru.
 *
 * Casar por texto é frágil, e é por isso que o gatilho levanta uma mensagem própria
 * (`cota por cliente esgotada`) além de nomear a constraint: se um dos dois mudar, o
 * outro ainda identifica.
 */
export function qualCotaEstourou(erro: unknown): CotaEstourada | null {
  if (typeof erro !== 'object' || erro === null) return null;
  const e = erro as { code?: string; message?: string };
  const texto = typeof e.message === 'string' ? e.message : '';

  if (texto.includes('offers_cota_total')) return 'total';
  if (
    e.code === 'P2002' ||
    e.code === '23505' ||
    texto.includes('coupons_cota_por_cliente') ||
    texto.includes('cota por cliente esgotada')
  ) {
    return 'por_cliente';
  }
  // 23514 sem nome de constraint: o único CHECK que o INSERT de cupom pode violar é
  // o da cota total.
  if (e.code === '23514') return 'total';
  return null;
}
