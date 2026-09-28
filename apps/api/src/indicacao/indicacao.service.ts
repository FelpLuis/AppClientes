import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ConverterIndicacao,
  Indicacao,
  PainelDeIndicacao,
  RegistrarIndicacao,
  StatusIndicacao,
  StatusRecompensa,
} from '@updown/contracts';
import { MENSAGEM_ANTIFRAUDE } from '@updown/contracts';
import { hashDoc, mascararDoc, normalizarDoc, paraBytes } from '@updown/db';
import { ATOR_SISTEMA, type Ator } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { codigoDeIndicacao, hashDeEndereco } from './codigo-de-indicacao';
import {
  avaliarIndicacao,
  emReais,
  podeRecompensar,
  situacaoEmTexto,
} from './politica-antifraude';

/**
 * Indique e Ganhe (§12).
 *
 * A linha que este serviço não cruza: **o documento do indicado nunca é persistido.**
 * Ele entra pelo corpo do request, vira `doc_hash` na primeira linha do caso de uso e
 * o valor em claro morre com a requisição. Não vai para o banco, não vai para o log —
 * `redacao.ts` já cobre `req.body.documento` — e não vai para a mensagem de erro.
 *
 * A pessoa indicada ainda não é cliente e não consentiu com nada. Guardar o CPF dela
 * porque um assinante digitou num formulário é tratar dado pessoal sem base legal.
 */
@Injectable()
export class IndicacaoService {
  constructor(private readonly uow: UnidadeDeTrabalho) {}

  private get limites() {
    return { maximoPorPeriodo: config().REFERRAL_MAX_PER_MONTH };
  }

  async painel(ator: Ator): Promise<PainelDeIndicacao> {
    return this.uow.executar(ator, async (tx) => {
      const codigo = codigoDeIndicacao(ator.customerId!);
      const indicacoes = await tx.referral.findMany({
        where: { referrerCustomerId: ator.customerId!, deletedAt: null },
        include: { reward: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });

      const valor = config().REFERRAL_REWARD_CENTS;
      const inicioDoPeriodo = comecoDoMes();
      const noPeriodo = indicacoes.filter((i) => i.createdAt >= inicioDoPeriodo).length;

      const creditado = indicacoes
        .filter((i) => i.reward?.status === 'creditado')
        .reduce((s, i) => s + (i.reward?.amountCents ?? 0), 0);
      const aprovado = indicacoes
        .filter((i) => i.reward?.status === 'aprovado')
        .reduce((s, i) => s + (i.reward?.amountCents ?? 0), 0);

      return {
        codigo,
        link: `${config().PUBLIC_WEB_URL}/indique/${codigo}`,
        mensagemParaCompartilhar:
          `Assino a UpDown Internet e indico. Use meu código ${codigo} ao contratar ` +
          `e a gente ganha ${emReais(valor)} de crédito cada um.`,
        recompensaPorIndicacaoCentavos: valor,
        enviadas: indicacoes.length,
        convertidas: indicacoes.filter((i) => i.status === 'convertido').length,
        creditoTotalCentavos: creditado,
        creditoPendenteCentavos: aprovado,
        restantesNoPeriodo: Math.max(0, this.limites.maximoPorPeriodo - noPeriodo),
        limiteNoPeriodo: this.limites.maximoPorPeriodo,
        indicacoes: indicacoes.map((i) => this.paraTela(i)),
        regrasMd: REGRAS_MD(valor),
      } satisfies PainelDeIndicacao;
    });
  }

  /**
   * Registra uma indicação.
   *
   * O antifraude roda com hashes dos dois lados — nunca com documento em claro — e o
   * veredito vai para o `audit_log` mesmo quando nega: uma recusa que não deixa rastro
   * é uma recusa que ninguém consegue contestar depois.
   */
  async registrar(ator: Ator, dados: RegistrarIndicacao): Promise<Indicacao> {
    const digitos = normalizarDoc(dados.documento);
    if (digitos.length !== 11 && digitos.length !== 14) {
      throw new ConflictException({
        mensagem: 'Confira o CPF ou CNPJ da pessoa que você quer indicar.',
      });
    }

    // Do request para o hash na primeira linha. Daqui para baixo `docHash` é tudo
    // que existe deste documento dentro do processo.
    const docHash = hashDoc(dados.documento);
    const enderecoHash = dados.endereco ? hashDeEndereco(dados.endereco) : null;

    const resultado = await this.uow.executar(ator, async (tx, auditar) => {
      const eu = await tx.customer.findFirstOrThrow({
        where: { id: ator.customerId! },
        select: { docHash: true },
      });

      // Consultas que atravessam o cliente (existe contrato neste endereço? este
      // documento já é cliente?) precisam enxergar além do próprio dono — por isso
      // rodam em contexto de sistema, com `select` do que é estritamente necessário.
      const mundo = await this.olharAlemDoCliente(docHash, ator.customerId!);

      const minhas = await tx.referral.count({
        where: { referrerCustomerId: ator.customerId!, createdAt: { gte: comecoDoMes() } },
      });

      const veredito = avaliarIndicacao(
        {
          docHashIndicado: docHash,
          docHashIndicador: Buffer.from(eu.docHash),
          enderecoHashIndicado: enderecoHash,
          enderecosDoIndicador: mundo.enderecosDoIndicador,
          aparelhoIndicado: null,
          aparelhosDoIndicador: mundo.aparelhosDoIndicador,
          indicadoJaECliente: mundo.indicadoJaECliente,
          jaIndicadoPorAlguem: mundo.jaIndicadoPorAlguem,
          feitasNoPeriodo: minhas,
        },
        this.limites,
      );

      if (!veredito.pode) {
        await auditar({
          action: 'referral.denied',
          entity: 'customer',
          entityId: ator.customerId,
          // O documento NÃO entra aqui. O que fica é o motivo, que é o que importa
          // quando alguém quiser entender a recusa seis meses depois.
          after: { motivo: veredito.motivo, restantes: veredito.restantesNoPeriodo },
        });
        return { recusa: MENSAGEM_ANTIFRAUDE[veredito.motivo] } as const;
      }

      const indicacao = await tx.referral.create({
        data: {
          referrerCustomerId: ator.customerId!,
          referredDocHash: paraBytes(docHash),
          referredAddressHash: enderecoHash ? paraBytes(enderecoHash) : null,
          code: codigoDeIndicacao(ator.customerId!),
          status: 'enviado',
          rewardAmountCents: config().REFERRAL_REWARD_CENTS,
        },
        include: { reward: true },
      });

      await auditar({
        action: 'referral.create',
        entity: 'referral',
        entityId: indicacao.id,
        after: {
          codigo: indicacao.code,
          // Mascarado, e derivado do que o cliente digitou — não de nada guardado.
          indicado: mascararDoc(dados.documento),
          recompensa_centavos: indicacao.rewardAmountCents,
        },
      });

      return { indicacao } as const;
    });

    if ('recusa' in resultado) throw new ConflictException({ mensagem: resultado.recusa });
    return this.paraTela(resultado.indicacao);
  }

  /**
   * Conversão.
   *
   * Em produção vem do webhook do IXC ("contrato ativado", "fatura paga"); na
   * demonstração, do console. Os dois caem aqui — o que muda é o adaptador, não a
   * regra. E a regra é: **crédito só com contrato ativo e primeira fatura paga.**
   */
  async converter(ator: Ator, dados: ConverterIndicacao): Promise<Indicacao> {
    const docHash = hashDoc(dados.documento);

    const resultado = await this.uow.executar(ator, async (tx, auditar) => {
      // `convertido` entra na busca, e isso não é descuido: o IXC manda dois eventos
      // em momentos diferentes — "contrato ativado" e, dias depois, "fatura paga". O
      // primeiro converte sem creditar; o segundo precisa reencontrar a MESMA
      // indicação para creditar. Procurar só por `enviado`/`cadastrado` fazia a
      // recompensa sumir justamente no caso em que ela era devida.
      //
      // Quem impede o crédito dobrado é `reward: null` aqui e o UNIQUE em
      // `referral_rewards.referral_id` no banco — porque o webhook repete.
      const indicacao = await tx.referral.findFirst({
        where: {
          referredDocHash: paraBytes(docHash),
          status: { in: ['enviado', 'cadastrado', 'convertido'] },
          reward: null,
          // Excluída pelo painel não converte nem gera recompensa. A antifraude, ao
          // contrário, continua contando com ela: excluir não zera limite de ninguém.
          deletedAt: null,
        },
        include: { reward: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!indicacao) {
        throw new NotFoundException({
          mensagem: 'Não há indicação aberta para este documento.',
        });
      }

      const contrato = await tx.contract.findFirst({
        where: { id: dados.contratoId },
        select: { id: true, status: true, customerId: true },
      });
      if (!contrato) throw new NotFoundException({ mensagem: 'Contrato não encontrado.' });

      const veredito = podeRecompensar({
        contratoAtivo: contrato.status === 'ativo',
        primeiraFaturaPaga: dados.primeiraFaturaPaga,
        jaRecompensada: indicacao.reward !== null,
      });

      const agora = new Date();

      if (!veredito.pode) {
        // A conversão fica registrada mesmo sem crédito: o cliente indicado ativou o
        // contrato, e a tela do indicador precisa dizer "falta a primeira fatura" em
        // vez de continuar dizendo "aguardando cadastro".
        const atualizada = await tx.referral.update({
          where: { id: indicacao.id },
          data: {
            status: contrato.status === 'ativo' ? 'convertido' : 'cadastrado',
            convertedContractId: contrato.id,
            convertedAt: contrato.status === 'ativo' ? agora : null,
          },
          include: { reward: true },
        });

        await auditar({
          action: 'referral.convert_pending',
          entity: 'referral',
          entityId: indicacao.id,
          after: { motivo: veredito.motivo, contrato: contrato.id },
        });

        return { indicacao: atualizada } as const;
      }

      await tx.referral.update({
        where: { id: indicacao.id },
        data: {
          status: 'convertido',
          convertedContractId: contrato.id,
          convertedAt: agora,
          firstInvoicePaidAt: agora,
          rewardStatus: 'aprovado',
          rewardedAt: agora,
        },
        include: { reward: true },
      });

      // Lançamento financeiro em tabela própria: ele vai virar linha no IXC e precisa
      // de identidade. O UNIQUE em `referral_id` é quem impede creditar duas vezes se
      // o webhook do IXC repetir — e ele repete.
      await tx.referralReward.create({
        data: {
          referralId: indicacao.id,
          customerId: indicacao.referrerCustomerId,
          amountCents: indicacao.rewardAmountCents || config().REFERRAL_REWARD_CENTS,
          status: 'aprovado',
        },
      });

      await auditar({
        action: 'referral.reward',
        entity: 'referral',
        entityId: indicacao.id,
        after: {
          indicador: indicacao.referrerCustomerId,
          contrato: contrato.id,
          valor_centavos: indicacao.rewardAmountCents,
        },
      });

      return { indicacao: await this.recarregar(tx, indicacao.id) } as const;
    });

    return this.paraTela(resultado.indicacao);
  }

  /**
   * As perguntas que não cabem dentro do próprio cliente.
   *
   * "Já existe contrato neste endereço?" e "este documento já é cliente?" atravessam a
   * RLS por necessidade — e por isso ficam aqui, em uma transação de sistema, com
   * `select` mínimo e devolvendo **booleano**, nunca a linha. Quem chama não recebe
   * dado de terceiro; recebe a resposta da pergunta.
   */
  private async olharAlemDoCliente(
    docHash: Buffer,
    indicadorId: string,
  ): Promise<{
    indicadoJaECliente: boolean;
    jaIndicadoPorAlguem: boolean;
    enderecosDoIndicador: Buffer[];
    aparelhosDoIndicador: Buffer[];
  }> {
    return this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const cliente = await tx.customer.findFirst({
        where: { docHash: paraBytes(docHash), deletedAt: null },
        select: { id: true },
      });

      const jaIndicado = await tx.referral.findFirst({
        where: { referredDocHash: paraBytes(docHash), status: { notIn: ['recusado', 'expirado'] } },
        select: { id: true },
      });

      const contratos = await tx.contract.findMany({
        where: { customerId: indicadorId, deletedAt: null },
        select: { addressHash: true },
      });

      const instalacoes = await tx.appInstall.findMany({
        where: { customerId: indicadorId, revokedAt: null },
        select: { deviceHash: true },
      });

      return {
        indicadoJaECliente: cliente !== null,
        jaIndicadoPorAlguem: jaIndicado !== null,
        enderecosDoIndicador: contratos.flatMap((c) =>
          c.addressHash ? [Buffer.from(c.addressHash)] : [],
        ),
        aparelhosDoIndicador: instalacoes.map((i) => Buffer.from(i.deviceHash)),
      };
    });
  }

  private async recarregar(tx: Tx, id: string) {
    return tx.referral.findFirstOrThrow({ where: { id }, include: { reward: true } });
  }

  private paraTela(i: {
    id: string;
    referredDocHash: Uint8Array | null;
    status: string;
    rewardStatus: string;
    rewardAmountCents: number;
    createdAt: Date;
    convertedAt: Date | null;
    reward: { status: string; amountCents: number } | null;
  }): Indicacao {
    const statusRecompensa = (i.reward?.status ?? i.rewardStatus) as StatusRecompensa;
    return {
      id: i.id,
      // Não dá para mascarar o documento: ele não existe mais, só o hash. O que a
      // tela mostra é o que sabemos — e é o suficiente, porque quem indicou lembra
      // quem indicou.
      indicado: 'Convite enviado',
      status: i.status as StatusIndicacao,
      statusRecompensa,
      situacao: situacaoEmTexto(i.status, statusRecompensa, i.reward?.amountCents ?? i.rewardAmountCents),
      criadaEm: i.createdAt.toISOString(),
      convertidaEm: i.convertedAt?.toISOString() ?? null,
      recompensaCentavos: i.reward?.amountCents ?? i.rewardAmountCents,
    };
  }
}

function comecoDoMes(): Date {
  const agora = new Date();
  return new Date(agora.getFullYear(), agora.getMonth(), 1);
}

const REGRAS_MD = (centavos: number) => `
### Como funciona

1. Compartilhe seu código com quem ainda não é cliente.
2. A pessoa informa o código ao contratar.
3. Quando o contrato dela ativar **e a primeira fatura for paga**, você recebe
   **${emReais(centavos)}** de crédito na sua fatura seguinte.

### O que não vale

- Indicar você mesmo, outro contrato no seu endereço ou usar o mesmo aparelho.
- Indicar quem já é cliente da UpDown.
- Mais de ${config().REFERRAL_MAX_PER_MONTH} indicações por mês.

> Guardamos apenas um código derivado do documento de quem você indicou — nunca o
> documento. Enquanto a pessoa não for cliente, ela não tem cadastro conosco.
`.trim();
