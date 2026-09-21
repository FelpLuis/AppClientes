import type { MotivoAntifraude } from '@updown/contracts';

/**
 * Antifraude do indique-e-ganhe (§12).
 *
 * Função pura, isolada e com teste por caso — como a política da liberação de 48 h.
 * Os números vão mudar quando o Comercial decidir, e quando mudarem, mudam num lugar
 * só.
 *
 * O que ela impede, em ordem de quanto dinheiro custa deixar passar:
 *
 *  1. **indicar a si mesmo** — mesmo documento. É a fraude de um minuto;
 *  2. **indicar a própria casa** — mesmo endereço. É como o "meu primo que mora
 *     comigo" vira R$ 50 toda vez que alguém troca de titular;
 *  3. **indicar do mesmo aparelho** — a conta indicada e a indicadora saíram do mesmo
 *     celular. Pega a fábrica de contas;
 *  4. **indicar quem já é cliente** — não há aquisição nenhuma;
 *  5. **indicar demais** — o limite por período segura o comportamento de quem
 *     descobriu o programa e passou a cadastrar lista telefônica.
 *
 * O que ela NÃO faz é decidir sobre a recompensa: isso depende de contrato ativo e
 * primeira fatura paga, que só se sabe depois. Ver `podeRecompensar`.
 */

export interface PedidoDeIndicacao {
  /** Hash do documento do indicado. Nunca o documento. */
  docHashIndicado: Buffer;
  docHashIndicador: Buffer;
  /** Hash do endereço do indicado, quando informado. */
  enderecoHashIndicado: Buffer | null;
  /** Endereços dos contratos do indicador, em hash. */
  enderecosDoIndicador: Buffer[];
  aparelhoIndicado: Buffer | null;
  aparelhosDoIndicador: Buffer[];
  /** O indicado já tem cadastro de cliente? */
  indicadoJaECliente: boolean;
  /** Este documento já foi indicado — por qualquer assinante. */
  jaIndicadoPorAlguem: boolean;
  /** Quantas o indicador já fez no período corrente. */
  feitasNoPeriodo: number;
}

export interface LimitesDeIndicacao {
  maximoPorPeriodo: number;
}

export type VereditoDeIndicacao =
  | { pode: true; restantesNoPeriodo: number }
  | { pode: false; motivo: MotivoAntifraude; restantesNoPeriodo: number };

function algumIgual(alvo: Buffer | null, lista: Buffer[]): boolean {
  if (!alvo) return false;
  return lista.some((b) => b.length === alvo.length && b.equals(alvo));
}

export function avaliarIndicacao(
  pedido: PedidoDeIndicacao,
  limites: LimitesDeIndicacao,
): VereditoDeIndicacao {
  const restantes = Math.max(0, limites.maximoPorPeriodo - pedido.feitasNoPeriodo);
  const negar = (motivo: MotivoAntifraude): VereditoDeIndicacao => ({
    pode: false,
    motivo,
    restantesNoPeriodo: restantes,
  });

  // Documento primeiro: é a checagem mais barata e a fraude mais óbvia.
  if (
    pedido.docHashIndicado.length === pedido.docHashIndicador.length &&
    pedido.docHashIndicado.equals(pedido.docHashIndicador)
  ) {
    return negar('autoindicacao_documento');
  }

  if (pedido.indicadoJaECliente) return negar('ja_e_cliente');
  if (pedido.jaIndicadoPorAlguem) return negar('ja_indicado');

  if (algumIgual(pedido.enderecoHashIndicado, pedido.enderecosDoIndicador)) {
    return negar('autoindicacao_endereco');
  }

  if (algumIgual(pedido.aparelhoIndicado, pedido.aparelhosDoIndicador)) {
    return negar('autoindicacao_aparelho');
  }

  // O limite fica por último: as outras negativas dizem algo específico ao cliente, e
  // "você atingiu o limite" esconderia que a indicação era inválida de qualquer jeito.
  if (restantes <= 0) return negar('limite_no_periodo');

  return { pode: true, restantesNoPeriodo: restantes };
}

export interface SituacaoDaConversao {
  contratoAtivo: boolean;
  primeiraFaturaPaga: boolean;
  jaRecompensada: boolean;
}

/**
 * A recompensa (§12).
 *
 * As duas condições são obrigatórias, e a segunda é a que importa: contrato ativo sem
 * fatura paga é exatamente o formato da indicação circular — cadastra, coleta o
 * crédito, cancela antes de pagar.
 */
export function podeRecompensar(situacao: SituacaoDaConversao): { pode: boolean; motivo: string } {
  if (situacao.jaRecompensada) {
    return { pode: false, motivo: 'Esta indicação já foi creditada.' };
  }
  if (!situacao.contratoAtivo) {
    return { pode: false, motivo: 'O contrato da pessoa indicada ainda não está ativo.' };
  }
  if (!situacao.primeiraFaturaPaga) {
    return { pode: false, motivo: 'Aguardando o pagamento da primeira fatura.' };
  }
  return { pode: true, motivo: 'Crédito aprovado.' };
}

/** Texto para a tela de acompanhamento, por estado da indicação. */
export function situacaoEmTexto(
  status: string,
  statusRecompensa: string,
  valorCentavos: number,
): string {
  if (status === 'recusado') return 'Indicação não validada.';
  if (status === 'expirado') return 'Prazo encerrado sem cadastro.';
  if (status === 'enviado') return 'Convite enviado, aguardando cadastro.';
  if (status === 'cadastrado') return 'Cadastrou! Falta o contrato ativar.';
  if (statusRecompensa === 'creditado') {
    return `Virou cliente — ${emReais(valorCentavos)} creditados.`;
  }
  if (statusRecompensa === 'aprovado') {
    return `Virou cliente — ${emReais(valorCentavos)} na próxima fatura.`;
  }
  return 'Virou cliente! Aguardando a primeira fatura ser paga.';
}

export function emReais(centavos: number): string {
  return `R$ ${(centavos / 100).toFixed(2).replace('.', ',')}`;
}
