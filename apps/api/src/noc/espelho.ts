import type { CanalAtendimento } from '@updown/contracts';
import type { Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';

export const TOPICO_ESPELHO_NOC = 'noc.espelhar';

export interface TarefaDeEspelho {
  ticketId: string;
  /** Mensagens novas a levar. Vazio = só o estado do chamado (aberto, fechado). */
  mensagemIds: string[];
}

/**
 * Canal do app → código do setor no NOC (`sectors.code` lá).
 *
 * TODO(negócio): indicações e cancelamento foram para Comercial e SAC por palpite.
 * Retenção pode ser de outro time; confirmar com quem distribui a fila no NOC.
 */
const SETOR_NO_NOC: Record<CanalAtendimento, string> = {
  suporte: 'atendimento',
  financeiro: 'financeiro',
  vendas: 'comercial',
  indicacoes: 'comercial',
  sac: 'sac',
  cancelamento: 'sac',
};

export function setorNoNoc(canal: string): string | null {
  return SETOR_NO_NOC[canal as CanalAtendimento] ?? null;
}

export function nocLigado(): boolean {
  return Boolean(config().NOC_URL && config().NOC_SEGREDO);
}

/**
 * Enfileira o espelho do chamado no NOC, NA MESMA transação do negócio (invariante 4).
 *
 * Quem escreve no chamado chama isto; quem escreve PORQUE o NOC mandou (resposta do
 * atendente de lá, encerramento de lá) não chama — senão a mensagem voltaria ao NOC
 * como se fosse nova.
 */
export async function espelharNoNoc(tx: Tx, tarefa: TarefaDeEspelho): Promise<void> {
  if (!nocLigado()) return;
  await tx.outbox.create({
    data: {
      topic: TOPICO_ESPELHO_NOC,
      payload: { ticketId: tarefa.ticketId, mensagemIds: tarefa.mensagemIds },
    },
  });
}
