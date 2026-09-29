import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Assinatura das chamadas entre o app e o NOC, nos dois sentidos.
 *
 * O timestamp entra no que é assinado: sem ele, quem capturasse uma chamada "encerrar
 * conversa" poderia repeti-la amanhã. Com ele, a cópia vale por `JANELA_SEGUNDOS`.
 */
export const JANELA_SEGUNDOS = 300;

export const CABECALHO_TIMESTAMP = 'x-updown-timestamp';
export const CABECALHO_ASSINATURA = 'x-updown-assinatura';

export function assinar(segredo: string, timestamp: number, corpo: string | Buffer): string {
  const h = createHmac('sha256', segredo);
  h.update(`${timestamp}.`);
  h.update(corpo);
  return `sha256=${h.digest('hex')}`;
}

export type ResultadoDaConferencia = 'ok' | 'sem_assinatura' | 'fora_da_janela' | 'invalida';

export function conferir(
  segredo: string,
  timestampBruto: string | undefined,
  assinatura: string | undefined,
  corpo: Buffer,
  agoraSegundos: number = Math.floor(Date.now() / 1000),
): ResultadoDaConferencia {
  if (!timestampBruto || !assinatura) return 'sem_assinatura';
  const timestamp = Number(timestampBruto);
  if (!Number.isInteger(timestamp) || Math.abs(agoraSegundos - timestamp) > JANELA_SEGUNDOS) {
    return 'fora_da_janela';
  }
  const esperada = Buffer.from(assinar(segredo, timestamp, corpo));
  const recebida = Buffer.from(assinatura.trim().toLowerCase());
  // timingSafeEqual explode com tamanhos diferentes; comparar o tamanho antes não
  // vaza nada que o formato "sha256=<64 hex>" já não diga.
  if (esperada.length !== recebida.length) return 'invalida';
  return timingSafeEqual(esperada, recebida) ? 'ok' : 'invalida';
}
