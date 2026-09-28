/**
 * Regras da liberação de 48 h (§4.3).
 *
 * TODO(negócio): os três números são **sugestão** até o Financeiro confirmar —
 * 3 por ano, carência de 30 dias, 48 h de duração. Estão em variável de ambiente
 * justamente para mudarem sem tocar em código, mas a liberação já concedida mantém
 * o prazo com que nasceu.
 *
 * A regra fica isolada aqui, e não espalhada no serviço, porque ela vai mudar: quando
 * mudar, muda num lugar só, com teste cobrindo cada caso.
 */

export interface SituacaoDoContrato {
  /** Liberações concedidas nos últimos 12 meses. */
  concedidasNoAno: number;
  /** Quando foi a última, para a carência. */
  ultimaConcedidaEm: Date | null;
  /** Existe liberação ativa agora? */
  temAtiva: boolean;
  ativaAte: Date | null;
  /**
   * Houve liberação vencida e o cliente continua inadimplente?
   * É o caso que o §4.3 manda bloquear: confiamos uma vez e não fomos pagos.
   */
  vencidaSemPagamento: boolean;
  contratoCancelado: boolean;
  /**
   * O contrato está bloqueado AGORA, na fonte da verdade (o IXC, quando ligado).
   * Desbloquear contrato ativo gasta o desbloqueio de confiança do cliente à toa —
   * o IXC não recusa, conferido no contrato 14277 em 23/09/2026.
   */
  bloqueado: boolean;
}

export interface Limites {
  maximoPorAno: number;
  carenciaEmDias: number;
}

export type Veredito =
  | { pode: true; restantesNoAno: number }
  | { pode: false; motivo: string; restantesNoAno: number; proximaEm: Date | null };

export function avaliarLiberacao(s: SituacaoDoContrato, limites: Limites): Veredito {
  const restantes = Math.max(0, limites.maximoPorAno - s.concedidasNoAno);

  if (s.contratoCancelado) {
    return {
      pode: false,
      motivo: 'Contrato cancelado não recebe liberação.',
      restantesNoAno: 0,
      proximaEm: null,
    };
  }

  if (!s.temAtiva && !s.bloqueado) {
    return {
      pode: false,
      // Informação, não recusa: a internet está funcionando e não há o que liberar.
      motivo: 'Seu contrato não está bloqueado: a internet já está liberada.',
      restantesNoAno: restantes,
      proximaEm: null,
    };
  }

  if (s.temAtiva) {
    return {
      pode: false,
      // Não é recusa: é informação. O cliente que já está liberado precisa saber disso
      // em vez de achar que o pedido falhou.
      motivo: 'Você já está com o sinal liberado.',
      restantesNoAno: restantes,
      proximaEm: s.ativaAte,
    };
  }

  if (s.vencidaSemPagamento) {
    return {
      pode: false,
      motivo:
        'A liberação anterior venceu e a fatura continua em aberto. '
        + 'Depois do pagamento, você pode pedir de novo.',
      restantesNoAno: restantes,
      proximaEm: null,
    };
  }

  if (restantes <= 0) {
    return {
      pode: false,
      motivo: `Você já usou as ${limites.maximoPorAno} liberações deste ano.`,
      restantesNoAno: 0,
      proximaEm: proximaVirada(s.ultimaConcedidaEm),
    };
  }

  if (s.ultimaConcedidaEm) {
    const liberaEm = new Date(
      s.ultimaConcedidaEm.getTime() + limites.carenciaEmDias * 86400_000,
    );
    if (liberaEm > new Date()) {
      return {
        pode: false,
        motivo: `A próxima liberação fica disponível em ${formatarData(liberaEm)}.`,
        restantesNoAno: restantes,
        proximaEm: liberaEm,
      };
    }
  }

  return { pode: true, restantesNoAno: restantes };
}

/** Quando a liberação mais antiga sai da janela de 12 meses. */
function proximaVirada(ultima: Date | null): Date | null {
  return ultima ? new Date(ultima.getTime() + 365 * 86400_000) : null;
}

function formatarData(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
}
