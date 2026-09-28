import { z } from 'zod';

/**
 * Teste de velocidade contra o servidor da UpDown.
 *
 * O ping não carrega informação útil: importa o tempo de ida e volta que o app mede
 * em torno dele.
 */
export const pingDeVelocidade = z.object({
  servidor: z.string(),
  /** Maior bloco que o download aceita, em bytes. */
  maximoDownloadBytes: z.number().int().positive(),
  /** Maior corpo que o upload aceita, em bytes. */
  maximoUploadBytes: z.number().int().positive(),
});
export type PingDeVelocidade = z.infer<typeof pingDeVelocidade>;

/**
 * De onde o pedido do app saiu, para o cartão "Meu Wi-Fi".
 *
 * Não devolve o IP: o app não precisa dele para dizer "é a nossa rede", e endereço
 * na tela vira captura de tela no grupo da família.
 */
export const origemDaConexao = z.object({
  /** `null`: a API não tem as faixas da rede configuradas e não sabe dizer. */
  naRedeDaUpdown: z.boolean().nullable(),
});
export type OrigemDaConexao = z.infer<typeof origemDaConexao>;

export const uploadDeVelocidade = z.object({
  bytes: z.number().int().nonnegative(),
});
export type UploadDeVelocidade = z.infer<typeof uploadDeVelocidade>;
