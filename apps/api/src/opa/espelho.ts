import type { Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';

export const TOPICO_ENVIO_OPA = 'opa.enviar';

export interface TarefaDoOpa {
  ticketId: string;
  /** Mensagens do cliente a levar ao Opa. */
  mensagemIds: string[];
  /** O cliente encerrou o chamado no app: encerra o atendimento lá também. */
  encerrar?: boolean;
}

export function opaLigado(): boolean {
  const c = config();
  return Boolean(c.OPA_URL && c.OPA_WEBCHAT_CANAL && c.OPA_WEBCHAT_SEGURANCA && c.OPA_CHAVE_ENTRADA);
}

/**
 * Enfileira o envio ao Webchat do Opa, NA MESMA transação do negócio (invariante 4).
 *
 * Só o que o CLIENTE escreve vai para lá: no Webchat o app fala como o visitante, e
 * resposta do console ou do NOC chegaria ao atendente do Opa como se fosse do cliente.
 */
export async function enviarAoOpa(tx: Tx, tarefa: TarefaDoOpa): Promise<void> {
  if (!opaLigado()) return;
  if (tarefa.mensagemIds.length === 0 && !tarefa.encerrar) return;
  await tx.outbox.create({
    data: {
      topic: TOPICO_ENVIO_OPA,
      payload: { ticketId: tarefa.ticketId, mensagemIds: tarefa.mensagemIds, encerrar: Boolean(tarefa.encerrar) },
    },
  });
}
