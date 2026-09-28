import { Injectable, Logger } from '@nestjs/common';
import { ATOR_SISTEMA } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { Disjuntor, REGRA_PADRAO } from './disjuntor';
import { IxcAcoes } from './ixc.acoes';
import { IxcCobranca } from './ixc.cobranca';
import { IxcHttp } from './ixc.http';
import {
  FalhaDeIntegracao,
  FaturaDeOutroContrato,
  type FaturaNoIxc,
  type IxcPort,
  type PixNoIxc,
  type ResultadoDeLiberacao,
  type SituacaoFinanceira,
} from './portas';

/** O que o `cliente_contrato` do IXC devolve e nos interessa. Tudo chega como texto. */
interface ContratoNoIxc {
  id?: string;
  status_internet?: string;
  nao_bloquear_ate?: string;
}

/** Título a receber (`fn_areceber`). */
interface TituloNoIxc {
  id?: string;
  id_contrato?: string;
  status?: string;
  data_vencimento?: string;
  valor?: string;
  valor_aberto?: string;
  pagamento_data?: string;
  linha_digitavel?: string;
}

const dataValida = (v: unknown): string | null => {
  const d = texto(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !d.startsWith('0000') ? d : null;
};

const centavos = (v: unknown): number => Math.round((Number(texto(v)) || 0) * 100);

/**
 * Título do IXC → fatura do app. `status`: A aberto, P parcial, R recebido,
 * C cancelado. Cancelado não chega aqui (sai no filtro da consulta).
 */
export function paraFatura(t: TituloNoIxc, hoje: string): FaturaNoIxc {
  const vencimento = dataValida(t.data_vencimento) ?? '';
  const paga = texto(t.status).toUpperCase() === 'R';
  return {
    id: texto(t.id),
    vencimento,
    valorCentavos: centavos(t.valor),
    valorEmAbertoCentavos: paga ? 0 : centavos(t.valor_aberto || t.valor),
    situacao: paga ? 'paga' : vencimento && vencimento < hoje ? 'vencida' : 'aberta',
    pagaEm: paga ? dataValida(t.pagamento_data) : null,
    // Paga não tem o que copiar: mostrar o código ali convida a pagar duas vezes.
    linhaDigitavel: paga ? null : texto(t.linha_digitavel) || null,
  };
}

/**
 * `status_internet` do IXC que significam "bloqueado": manual (CM), automático (CA)
 * e financeiro em atraso (FA). Ativo (A), desativado (D) e aguardando assinatura
 * (AA) não têm o que desbloquear — o desbloqueio de confiança só serve a bloqueio.
 */
const STATUS_BLOQUEADO = new Set(['CM', 'CA', 'FA']);

const texto = (v: unknown): string => String(v ?? '').trim();

export function estaBloqueado(contrato: ContratoNoIxc): boolean {
  return STATUS_BLOQUEADO.has(texto(contrato.status_internet).toUpperCase());
}

/**
 * `nao_bloquear_ate` (AAAA-MM-DD) → fim daquele dia em São Paulo. O IXC libera "até
 * o dia", e é esse o prazo que o cliente precisa ver — não as 48 h de uma regra que o
 * IXC não usa (ele liberou por 1 dia no teste de 23/09/2026).
 */
export function fimDoDia(data: string | undefined): Date | null {
  const d = texto(data);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d.startsWith('0000')) return null;
  return new Date(`${d}T23:59:59-03:00`);
}

/** Hoje em São Paulo, AAAA-MM-DD — o fuso em que o IXC vence os títulos. */
function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

/**
 * IXC de verdade: situação financeira lida na hora e desbloqueio de confiança.
 *
 * Implementação única da `IxcPort`. Duas decisões do negócio
 * (23/09/2026) moram aqui:
 *
 *  - **O IXC manda nas regras.** Prazo e limite são os do parâmetro de desbloqueio
 *    de confiança do IXC; o prazo que volta ao app é o `nao_bloquear_ate` dele.
 *  - **Só desbloqueia contrato bloqueado.** O IXC aceita desbloquear contrato ativo e
 *    gasta o recurso do cliente — conferido no contrato 14277. Então o estado é lido
 *    de novo aqui, imediatamente antes, e contrato ativo nem chega à chamada.
 */
@Injectable()
export class IxcRealNoErp implements IxcPort {
  private readonly logger = new Logger('ixc-real');
  private readonly disjuntor = new Disjuntor('ixc');
  /**
   * A escrita tem disjuntor e tempo próprios: o desbloqueio levou 5,3 s em produção,
   * e o limite padrão de 10 s ficaria perto demais. O `fetch` corta em
   * `IXC_ACAO_TIMEOUT_MS` (20 s); o disjuntor, um pouco depois.
   */
  private readonly disjuntorDeAcao = new Disjuntor('ixc', { ...REGRA_PADRAO, timeoutMs: 25_000 });

  constructor(
    private readonly http: IxcHttp,
    private readonly acoes: IxcAcoes,
    private readonly cobranca: IxcCobranca,
    private readonly uow: UnidadeDeTrabalho,
    private readonly redis: RedisService,
  ) {}

  async situacaoFinanceira(contratoId: string): Promise<SituacaoFinanceira> {
    return this.disjuntor.executar('situacao', async () => {
      const ixcId = await this.ixcIdDo(contratoId);
      const contrato = await this.contratoNoIxc(ixcId);

      const { registros } = await this.http.listar<TituloNoIxc>({
        tabela: 'fn_areceber',
        campo: 'id_contrato',
        valor: ixcId,
        // Só os em aberto: num contrato antigo, as 100 primeiras linhas por id são
        // todas pagas e os atrasados nunca apareceriam.
        alemDisso: [{ campo: 'status', valor: 'A' }],
        porPagina: 200,
        timeoutMs: 10_000,
      });

      const hoje = hojeEmSaoPaulo();
      const vencidos = registros.filter((t) => {
        const venc = texto(t.data_vencimento);
        return /^\d{4}-\d{2}-\d{2}$/.test(venc) && venc < hoje;
      });
      const maisAntigo = vencidos.map((t) => texto(t.data_vencimento)).sort()[0];
      const diasEmAtraso = maisAntigo
        ? Math.floor((Date.parse(hoje) - Date.parse(maisAntigo)) / 86_400_000)
        : 0;
      const valorEmAbertoCentavos = Math.round(
        vencidos.reduce((soma, t) => soma + (Number(texto(t.valor_aberto) || texto(t.valor)) || 0), 0) *
          100,
      );

      return {
        inadimplente: vencidos.length > 0,
        diasEmAtraso,
        valorEmAbertoCentavos,
        bloqueado: estaBloqueado(contrato),
        simulado: false,
      };
    });
  }

  async liberarSinalPor48h(contratoId: string, idempotencyKey: string): Promise<ResultadoDeLiberacao> {
    // Idempotência do lado de cá: o IXC não tem chave de idempotência, e repetir o
    // pedido gastaria o desbloqueio do cliente de novo. A resposta fica 24 h.
    const chave = `ixc:liberacao:${idempotencyKey}`;
    const guardada = await this.redis.cliente.get(chave).catch(() => null);
    if (guardada) return reviver(guardada);

    // Dois toques ao mesmo tempo, com chaves diferentes (dois aparelhos), não podem
    // virar duas chamadas ao ERP. Trava por contrato enquanto a primeira responde.
    const trava = `ixc:liberacao:trava:${contratoId}`;
    const pegou = await this.redis.cliente.set(trava, '1', 'EX', 60, 'NX');
    if (pegou !== 'OK') {
      throw new FalhaDeIntegracao('ixc', 'recusado', 'desbloqueio do contrato ja em andamento');
    }

    try {
      const ixcId = await this.disjuntor.executar('liberar-consulta', () => this.ixcIdDo(contratoId));
      const antes = await this.disjuntor.executar('liberar-consulta', () => this.contratoNoIxc(ixcId));

      let resultado: ResultadoDeLiberacao;
      if (!estaBloqueado(antes)) {
        resultado = {
          aceita: false,
          expiraEm: null,
          protocoloNoIxc: null,
          motivo: 'Seu contrato não está bloqueado: a internet já está liberada.',
          simulado: false,
        };
      } else {
        const resposta = await this.disjuntorDeAcao.executar('liberar', () =>
          this.acoes.desbloqueioDeConfianca(ixcId),
        );
        if (!resposta.ok) {
          // A recusa do IXC já vem em português e explica o motivo (restrição por
          // uso sem pagamento, contrato aguardando assinatura…): vai direto ao cliente.
          resultado = {
            aceita: false,
            expiraEm: null,
            protocoloNoIxc: null,
            motivo: resposta.mensagem || 'O desbloqueio não foi aceito. Fale com a gente.',
            simulado: false,
          };
        } else {
          // O prazo é o que o IXC gravou. Se a releitura falhar, o serviço cai no
          // prazo padrão — o desbloqueio já aconteceu e não pode virar erro.
          const depois = await this.contratoNoIxc(ixcId).catch(() => null);
          resultado = {
            aceita: true,
            expiraEm: fimDoDia(depois?.nao_bloquear_ate),
            protocoloNoIxc: `IXC ${ixcId} ${hojeEmSaoPaulo()}`,
            motivo: null,
            simulado: false,
          };
          this.logger.log({ contrato: contratoId }, 'desbloqueio de confianca feito no IXC');
        }
      }

      await this.redis.cliente.set(chave, JSON.stringify(resultado), 'EX', 86_400).catch(() => null);
      return resultado;
    } finally {
      await this.redis.cliente.del(trava).catch(() => 0);
    }
  }

  async faturas(contratoId: string): Promise<FaturaNoIxc[]> {
    return this.disjuntor.executar('faturas', async () => {
      const ixcId = await this.ixcIdDo(contratoId);
      const { registros } = await this.http.listar<TituloNoIxc>({
        tabela: 'fn_areceber',
        campo: 'id_contrato',
        valor: ixcId,
        alemDisso: [{ campo: 'status', operador: '!=', valor: 'C' }],
        ordem: { campo: 'data_vencimento', sentido: 'desc' },
        porPagina: 24,
        timeoutMs: 10_000,
      });
      const hoje = hojeEmSaoPaulo();
      const todas = registros.map((r) => paraFatura(r, hoje));
      // Em aberto primeiro, da que vence antes; depois as pagas, da mais recente,
      // só as seis últimas — o cliente abre esta tela para pagar, não para auditar.
      const abertas = todas
        .filter((f) => f.situacao !== 'paga')
        .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
      const pagas = todas.filter((f) => f.situacao === 'paga').slice(0, 6);
      return [...abertas, ...pagas];
    });
  }

  async boletoPdf(contratoId: string, faturaId: string): Promise<Buffer> {
    await this.exigirFaturaDoContrato(contratoId, faturaId);
    return this.disjuntor.executar('boleto', () => this.cobranca.boletoPdf(faturaId));
  }

  async pix(contratoId: string, faturaId: string): Promise<PixNoIxc> {
    const titulo = await this.exigirFaturaDoContrato(contratoId, faturaId);
    const pix = await this.disjuntor.executar('pix', () => this.cobranca.pix(faturaId));
    return { ...pix, valorCentavos: centavos(titulo.valor_aberto || titulo.valor) };
  }

  /**
   * A fatura é deste contrato e pode ser paga? Sem esta conferência, trocar o número
   * da fatura na chamada daria o boleto — nome, endereço, valor — de outro cliente.
   *
   * A recusa sai **fora** do disjuntor: número errado é resposta do cliente, não
   * falha do IXC. Dentro, cinco números errados abririam o circuito — e o boleto de
   * todos os clientes ficaria "instável" por um minuto.
   */
  private async exigirFaturaDoContrato(contratoId: string, faturaId: string): Promise<TituloNoIxc> {
    if (!/^\d+$/.test(faturaId)) throw new FaturaDeOutroContrato();
    const titulo = await this.disjuntor.executar('fatura', async () => {
      const ixcId = await this.ixcIdDo(contratoId);
      const { registros } = await this.http.listar<TituloNoIxc>({
        tabela: 'fn_areceber',
        campo: 'id',
        valor: faturaId,
        porPagina: 1,
        timeoutMs: 10_000,
      });
      const t = registros[0];
      const status = texto(t?.status).toUpperCase();
      const podePagar = t && texto(t.id_contrato) === ixcId && status !== 'C' && status !== 'R';
      return podePagar ? t : null;
    });
    if (!titulo) throw new FaturaDeOutroContrato();
    return titulo;
  }

  /** Nosso contrato → `cliente_contrato.id` no IXC. */
  private async ixcIdDo(contratoId: string): Promise<string> {
    const ixcId = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const c = await tx.contract.findFirst({
        where: { id: contratoId, deletedAt: null },
        select: { ixcContractId: true },
      });
      return c?.ixcContractId ?? null;
    });
    if (ixcId === null) {
      this.logger.error({ contrato: contratoId }, 'contrato sem ixc_contract_id');
      throw new FalhaDeIntegracao('ixc', 'recusado', 'contrato sem vinculo com o IXC');
    }
    return String(ixcId);
  }

  private async contratoNoIxc(ixcId: string): Promise<ContratoNoIxc> {
    const { registros } = await this.http.listar<ContratoNoIxc>({
      tabela: 'cliente_contrato',
      campo: 'id',
      valor: ixcId,
      porPagina: 1,
      timeoutMs: 10_000,
    });
    const contrato = registros[0];
    if (!contrato) throw new FalhaDeIntegracao('ixc', 'recusado', 'contrato nao encontrado no IXC');
    return contrato;
  }
}

/** A resposta guardada no Redis, com a data de volta ao tipo certo. */
function reviver(json: string): ResultadoDeLiberacao {
  const r = JSON.parse(json) as Omit<ResultadoDeLiberacao, 'expiraEm'> & { expiraEm: string | null };
  return { ...r, expiraEm: r.expiraEm ? new Date(r.expiraEm) : null };
}
