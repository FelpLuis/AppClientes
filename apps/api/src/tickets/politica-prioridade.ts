import type { CanalAtendimento } from '@updown/contracts';

export interface EntradaDePrioridade {
  canal: CanalAtendimento;
  ehEmpresa: boolean;
  inadimplente: boolean;
}

export const PRIORIDADE_MAXIMA = 1;
export const PRIORIDADE_PADRAO = 3;

/**
 * Prioridade na fila do atendente. 1 e a mais alta, 5 a mais baixa.
 *
 * A regra fica isolada aqui, e nao espalhada no servico, porque ela vai mudar:
 * o negocio ainda vai querer mexer nos pesos, e quando mexer tem que ser num lugar
 * so, com teste cobrindo cada combinacao.
 */
export function calcularPrioridade(entrada: EntradaDePrioridade): number {
  // Regra do documento: CNPJ em vendas ou suporte vai para o topo. Empresa parada
  // e o cliente que perde dinheiro por minuto — e o que mais cancela.
  if (entrada.ehEmpresa && (entrada.canal === 'vendas' || entrada.canal === 'suporte')) {
    return PRIORIDADE_MAXIMA;
  }

  // Cancelamento e onde a retencao acontece. Depois que o cliente decide, acabou.
  if (entrada.canal === 'cancelamento') return 2;

  // CNPJ em qualquer outro canal ainda passa na frente de pessoa fisica.
  if (entrada.ehEmpresa) return 2;

  // Inadimplente no financeiro quer pagar. Atender rapido e receber mais rapido.
  if (entrada.canal === 'financeiro' && entrada.inadimplente) return 2;

  // SAC vai para a diretoria e nao tem urgencia operacional.
  if (entrada.canal === 'sac') return 4;

  return PRIORIDADE_PADRAO;
}

/**
 * Prazo da primeira resposta. Minutos, nao horas: o cliente conta em minutos.
 * TODO(negocio): o SLA de 5 min para CNPJ e sugestao; a Operacao precisa confirmar.
 */
export function calcularSla(
  entrada: EntradaDePrioridade,
  minutos: { cnpj: number; padrao: number },
): number {
  return entrada.ehEmpresa ? minutos.cnpj : minutos.padrao;
}
