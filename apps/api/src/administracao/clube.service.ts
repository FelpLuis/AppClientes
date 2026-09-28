import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type {
  CriarOferta,
  CriarParceiro,
  CriarUsuarioDoParceiro,
  EditarOferta,
  EditarParceiro,
  OfertaNoPainel,
  ParceiroNoPainel,
} from '@updown/contracts';
import { decryptField, encryptField, hmacComPepper, mascararDoc, paraBytes } from '@updown/db';
import * as argon2 from 'argon2';
import type { Ator } from '../comum/contexto';
import { SessoesDeAtendente } from '../comum/sessoes-de-atendente';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';

/**
 * Clube de benefícios pelo painel: parceiros, quem entra no painel do parceiro, e as
 * ofertas (descontos) que aparecem no app.
 *
 * O CNPJ segue a regra do documento do cliente (invariante 5): cifrado em repouso e
 * buscado por HMAC. O painel só vê mascarado.
 *
 * Excluir é lógico (`deleted_at`). Cupom já emitido continua valendo: o cliente
 * resgatou com a promessa da oferta, e é o balcão do parceiro que o honra.
 */
@Injectable()
export class ClubeDoPainelService {
  private readonly logger = new Logger('clube-painel');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly sessoes: SessoesDeAtendente,
  ) {}

  // ---------------------------------------------------------------- parceiros

  async parceiros(ator: Ator): Promise<ParceiroNoPainel[]> {
    const parceiros = await this.uow.executar(ator, (tx) =>
      tx.partner.findMany({
        where: { deletedAt: null },
        orderBy: { name: 'asc' },
        include: {
          users: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
          _count: { select: { offers: { where: { status: 'publicada', deletedAt: null } } } },
        },
      }),
    );
    return parceiros.map((p) => ({
      id: p.id,
      nome: p.name,
      categoria: p.category,
      site: p.siteUrl,
      status: p.status as ParceiroNoPainel['status'],
      cnpjMascarado: mascararCnpj(p.cnpjEnc),
      usuarios: p.users.map((u) => ({ id: u.id, email: u.email, nome: u.name, ativo: u.status === 'ativo' })),
      ofertasPublicadas: p._count.offers,
    }));
  }

  async criarParceiro(ator: Ator, dados: CriarParceiro): Promise<ParceiroNoPainel> {
    const cnpjHash = paraBytes(hmacComPepper(dados.cnpj, 'parceiro'));
    const id = await this.uow.executar(ator, async (tx, auditar) => {
      const jaExiste = await tx.partner.findUnique({ where: { cnpjHash } });
      if (jaExiste) throw new ConflictException({ mensagem: 'Já existe um parceiro com este CNPJ.' });
      const criado = await tx.partner.create({
        data: {
          name: dados.nome,
          cnpjHash,
          cnpjEnc: paraBytes(encryptField(dados.cnpj)),
          category: dados.categoria,
          siteUrl: dados.site ?? null,
          status: 'ativo',
          contractSignedAt: new Date(),
        },
      });
      // Nunca o CNPJ na auditoria: ela guarda o que aconteceu, não o documento.
      await auditar({ action: 'partner.create', entity: 'partner', entityId: criado.id, after: { nome: dados.nome } });
      return criado.id;
    });
    return this.parceiro(ator, id);
  }

  async editarParceiro(ator: Ator, id: string, dados: EditarParceiro): Promise<ParceiroNoPainel> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.partner.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Parceiro não encontrado.' });
      await tx.partner.update({
        where: { id },
        data: {
          ...(dados.nome !== undefined ? { name: dados.nome } : {}),
          ...(dados.categoria !== undefined ? { category: dados.categoria } : {}),
          ...(dados.site !== undefined ? { siteUrl: dados.site } : {}),
          ...(dados.status !== undefined ? { status: dados.status } : {}),
          updatedAt: new Date(),
        },
      });
      // Parceiro suspenso ou encerrado não pode continuar com oferta no app.
      if (dados.status === 'suspenso' || dados.status === 'encerrado') {
        await tx.offer.updateMany({
          where: { partnerId: id, status: 'publicada' },
          data: { status: 'pausada', updatedAt: new Date() },
        });
      }
      await auditar({ action: 'partner.update', entity: 'partner', entityId: id, after: { ...dados } });
    });
    return this.parceiro(ator, id);
  }

  async criarUsuario(ator: Ator, parceiroId: string, dados: CriarUsuarioDoParceiro): Promise<ParceiroNoPainel> {
    // Mesmos parâmetros das senhas do console (atendente-auth.service).
    const hash = await argon2.hash(dados.senha, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    await this.uow.executar(ator, async (tx, auditar) => {
      const parceiro = await tx.partner.findFirst({ where: { id: parceiroId, deletedAt: null } });
      if (!parceiro) throw new NotFoundException({ mensagem: 'Parceiro não encontrado.' });
      const emUso = await tx.partnerUser.findUnique({ where: { email: dados.email } });
      if (emUso) {
        throw new ConflictException({
          mensagem: emUso.deletedAt
            ? 'Este e-mail já foi usado num acesso excluído. Use outro endereço.'
            : 'Este e-mail já entra no painel de um parceiro.',
        });
      }
      const criado = await tx.partnerUser.create({
        data: { partnerId: parceiroId, email: dados.email, name: dados.nome, passwordHash: hash },
      });
      // A senha não vai para a auditoria nem em hash.
      await auditar({
        action: 'partner.user_create',
        entity: 'partner_user',
        entityId: criado.id,
        after: { parceiro: parceiroId, email: dados.email },
      });
    });
    return this.parceiro(ator, parceiroId);
  }

  async alternarUsuario(ator: Ator, usuarioId: string, ativo: boolean): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const u = await tx.partnerUser.findFirst({ where: { id: usuarioId, deletedAt: null } });
      if (!u) throw new NotFoundException({ mensagem: 'Usuário não encontrado.' });
      await tx.partnerUser.update({
        where: { id: usuarioId },
        data: { status: ativo ? 'ativo' : 'suspenso', updatedAt: new Date() },
      });
      await auditar({
        action: ativo ? 'partner.user_enable' : 'partner.user_disable',
        entity: 'partner_user',
        entityId: usuarioId,
        after: { email: u.email },
      });
    });
    if (!ativo) await this.cortarSessoes([usuarioId]);
  }

  /**
   * Parceiro excluído leva junto as ofertas e os acessos ao painel dele: oferta sem
   * parceiro no app seria cupom que ninguém honra, e acesso de parceiro que não existe
   * mais é porta aberta.
   */
  async excluirParceiro(ator: Ator, id: string): Promise<void> {
    const acessosDoParceiro = await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.partner.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Parceiro não encontrado.' });
      const agora = new Date();
      await tx.partner.update({
        where: { id },
        data: { deletedAt: agora, status: 'encerrado', updatedAt: agora },
      });
      await tx.offer.updateMany({
        where: { partnerId: id, status: 'publicada' },
        data: { status: 'pausada' },
      });
      const ofertas = await tx.offer.updateMany({
        where: { partnerId: id, deletedAt: null },
        data: { deletedAt: agora, updatedAt: agora },
      });
      const ids = (
        await tx.partnerUser.findMany({ where: { partnerId: id, deletedAt: null }, select: { id: true } })
      ).map((u) => u.id);
      const acessos = await tx.partnerUser.updateMany({
        where: { id: { in: ids } },
        data: { deletedAt: agora, status: 'suspenso', updatedAt: agora },
      });
      await auditar({
        action: 'partner.delete',
        entity: 'partner',
        entityId: id,
        before: { nome: atual.name, status: atual.status },
        after: { removido: true, ofertas: ofertas.count, acessos: acessos.count },
      });
      return ids;
    });
    await this.cortarSessoes(acessosDoParceiro);
  }

  async excluirUsuario(ator: Ator, usuarioId: string): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const u = await tx.partnerUser.findFirst({ where: { id: usuarioId, deletedAt: null } });
      if (!u) throw new NotFoundException({ mensagem: 'Usuário não encontrado.' });
      await tx.partnerUser.update({
        where: { id: usuarioId },
        data: { deletedAt: new Date(), status: 'suspenso', updatedAt: new Date() },
      });
      await auditar({
        action: 'partner.user_delete',
        entity: 'partner_user',
        entityId: usuarioId,
        before: { email: u.email, parceiro: u.partnerId },
        after: { removido: true },
      });
    });
    await this.cortarSessoes([usuarioId]);
  }

  /** Depois do COMMIT, como no console: o Redis não participa do rollback. */
  private async cortarSessoes(ids: string[]): Promise<void> {
    for (const id of ids) {
      try {
        await this.sessoes.revogar(id);
      } catch (e) {
        this.logger.error(
          { usuario: id, erro: e instanceof Error ? e.message : 'desconhecido' },
          'acesso do parceiro alterado, mas a sessao aberta NAO foi cortada',
        );
      }
    }
  }

  private async parceiro(ator: Ator, id: string): Promise<ParceiroNoPainel> {
    const todos = await this.parceiros(ator);
    const p = todos.find((x) => x.id === id);
    if (!p) throw new NotFoundException({ mensagem: 'Parceiro não encontrado.' });
    return p;
  }

  // ------------------------------------------------------------------ ofertas

  async ofertas(ator: Ator): Promise<OfertaNoPainel[]> {
    const ofertas = await this.uow.executar(ator, (tx) =>
      tx.offer.findMany({
        where: { deletedAt: null, partner: { deletedAt: null } },
        orderBy: [{ status: 'asc' }, { endsAt: 'desc' }],
        include: { partner: { select: { name: true } } },
      }),
    );
    if (ofertas.length === 0) return [];
    const usados = await this.uow.executar(ator, (tx) =>
      tx.coupon.groupBy({
        by: ['offerId'],
        where: { offerId: { in: ofertas.map((o) => o.id) }, redeemedAt: { not: null } },
        _count: { _all: true },
      }),
    );
    const usadosPorOferta = new Map(usados.map((u) => [u.offerId, u._count._all]));
    return ofertas.map((o) => paraOferta(o, usadosPorOferta.get(o.id) ?? 0));
  }

  async criarOferta(ator: Ator, dados: CriarOferta): Promise<OfertaNoPainel> {
    const oferta = await this.uow.executar(ator, async (tx, auditar) => {
      const parceiro = await tx.partner.findFirst({ where: { id: dados.parceiroId, deletedAt: null } });
      if (!parceiro) throw new NotFoundException({ mensagem: 'Parceiro não encontrado.' });
      const criada = await tx.offer.create({
        data: {
          partnerId: dados.parceiroId,
          title: dados.titulo,
          rulesMd: dados.regrasMd,
          discountType: dados.tipoDeDesconto,
          discountValue: dados.tipoDeDesconto === 'brinde' ? 0 : dados.valorDoDesconto,
          totalQuota: dados.limiteTotal ?? null,
          perCustomerQuota: dados.limitePorCliente ?? 1,
          startsAt: new Date(dados.comecaEm),
          endsAt: new Date(dados.terminaEm),
          // Nasce rascunho: publicar é um segundo passo, conferido, no painel.
          status: 'rascunho',
        },
        include: { partner: { select: { name: true } } },
      });
      await auditar({ action: 'offer.create', entity: 'offer', entityId: criada.id, after: { titulo: dados.titulo } });
      return criada;
    });
    return paraOferta(oferta, 0);
  }

  async editarOferta(ator: Ator, id: string, dados: EditarOferta): Promise<OfertaNoPainel> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.offer.findFirst({ where: { id, deletedAt: null }, include: { partner: true } });
      if (!atual) throw new NotFoundException({ mensagem: 'Oferta não encontrada.' });
      if (dados.status === 'publicada' && atual.partner.status !== 'ativo') {
        throw new ConflictException({
          mensagem: 'O parceiro desta oferta não está ativo. Reative o parceiro antes de publicar.',
        });
      }
      const termina = dados.terminaEm ? new Date(dados.terminaEm) : atual.endsAt;
      const comeca = dados.comecaEm ? new Date(dados.comecaEm) : atual.startsAt;
      if (termina <= comeca) {
        throw new ConflictException({ mensagem: 'O fim precisa ser depois do começo.' });
      }
      await tx.offer.update({
        where: { id },
        data: {
          ...(dados.titulo !== undefined ? { title: dados.titulo } : {}),
          ...(dados.regrasMd !== undefined ? { rulesMd: dados.regrasMd } : {}),
          ...(dados.valorDoDesconto !== undefined ? { discountValue: dados.valorDoDesconto } : {}),
          ...(dados.limiteTotal !== undefined ? { totalQuota: dados.limiteTotal } : {}),
          ...(dados.limitePorCliente !== undefined ? { perCustomerQuota: dados.limitePorCliente } : {}),
          startsAt: comeca,
          endsAt: termina,
          ...(dados.status !== undefined ? { status: dados.status } : {}),
          updatedAt: new Date(),
        },
      });
      await auditar({ action: 'offer.update', entity: 'offer', entityId: id, after: { ...dados } });
    });
    const todas = await this.ofertas(ator);
    return todas.find((o) => o.id === id)!;
  }

  async excluirOferta(ator: Ator, id: string): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.offer.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Oferta não encontrada.' });
      await tx.offer.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          ...(atual.status === 'publicada' ? { status: 'pausada' } : {}),
          updatedAt: new Date(),
        },
      });
      await auditar({
        action: 'offer.delete',
        entity: 'offer',
        entityId: id,
        before: { titulo: atual.title, status: atual.status, emitidos: atual.emittedCount },
        after: { removido: true },
      });
    });
  }
}

function mascararCnpj(envelope: Uint8Array): string {
  try {
    return mascararDoc(decryptField(Buffer.from(envelope)));
  } catch {
    // Chave de cifra trocada ou dado corrompido: o painel mostra que existe, não quebra.
    return '**.***.***/****-**';
  }
}

function paraOferta(
  o: {
    id: string;
    partnerId: string;
    title: string;
    rulesMd: string;
    discountType: string;
    discountValue: number;
    totalQuota: number | null;
    perCustomerQuota: number;
    emittedCount: number;
    startsAt: Date;
    endsAt: Date;
    status: string;
    partner: { name: string };
  },
  usados: number,
): OfertaNoPainel {
  return {
    id: o.id,
    parceiroId: o.partnerId,
    parceiro: o.partner.name,
    titulo: o.title,
    regrasMd: o.rulesMd,
    tipoDeDesconto: o.discountType as OfertaNoPainel['tipoDeDesconto'],
    valorDoDesconto: o.discountValue,
    limiteTotal: o.totalQuota,
    limitePorCliente: o.perCustomerQuota,
    emitidos: o.emittedCount,
    usados,
    comecaEm: o.startsAt.toISOString(),
    terminaEm: o.endsAt.toISOString(),
    status: o.status as OfertaNoPainel['status'],
  };
}
