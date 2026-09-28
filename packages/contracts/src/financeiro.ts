import { z } from 'zod';

/**
 * Faturas do contrato, 2ª via do boleto e PIX (§4.4).
 *
 * A fonte da verdade é o IXC: nada daqui é guardado no nosso banco. A lista, o PDF e
 * o PIX são lidos na hora, para o cliente nunca pagar um valor que já mudou.
 */

export const situacaoDaFatura = z.enum(['aberta', 'vencida', 'paga']);
export type SituacaoDaFatura = z.infer<typeof situacaoDaFatura>;

export const fatura = z.object({
  /** Id do título no IXC. É por ele que se pede o boleto e o PIX. */
  id: z.string(),
  /** AAAA-MM-DD. */
  vencimento: z.string(),
  valorCentavos: z.number().int().nonnegative(),
  /** O que falta pagar. Zero quando paga. */
  valorEmAbertoCentavos: z.number().int().nonnegative(),
  situacao: situacaoDaFatura,
  /** AAAA-MM-DD, quando paga. */
  pagaEm: z.string().nullable(),
  /** Código de barras em números, para copiar no app do banco. `null` sem boleto. */
  linhaDigitavel: z.string().nullable(),
});
export type Fatura = z.infer<typeof fatura>;

export const listaDeFaturas = z.object({
  faturas: z.array(fatura),
  /** Veio de adaptador falso: a tela marca com o selo DEMO. */
  simulado: z.boolean(),
});
export type ListaDeFaturas = z.infer<typeof listaDeFaturas>;

/**
 * Link curto para abrir o PDF do boleto no navegador do celular.
 *
 * O app não guarda o PDF nem precisa de plugin de arquivo: o link vale alguns
 * minutos, leva um código aleatório — nunca documento, contrato ou nome — e o
 * navegador mostra, baixa e compartilha.
 */
export const linkDoBoleto = z.object({
  url: z.string().url(),
  expiraEmSegundos: z.number().int().positive(),
});
export type LinkDoBoleto = z.infer<typeof linkDoBoleto>;

export const pixDaFatura = z.object({
  /** O "PIX copia e cola". */
  copiaECola: z.string(),
  /** QR Code em PNG, base64 sem o prefixo `data:`. `null` quando o IXC não manda. */
  qrCodePngBase64: z.string().nullable(),
  valorCentavos: z.number().int().nonnegative(),
  simulado: z.boolean(),
});
export type PixDaFatura = z.infer<typeof pixDaFatura>;
