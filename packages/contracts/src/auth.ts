import { z } from 'zod';
import { plataforma } from './enums';

/** So digitos. O documento nunca trafega formatado: menos variacao, menos erro. */
const documento = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ''))
  .refine((v) => v.length === 11 || v.length === 14, {
    message: 'Informe um CPF (11 digitos) ou CNPJ (14 digitos).',
  });

/** Identifica o aparelho sem tocar em IMEI: o app monta e envia sempre o mesmo. */
const impressaoDoAparelho = z.string().min(8).max(200);

export const pedirOtp = z.object({
  documento,
  aparelho: impressaoDoAparelho,
});
export type PedirOtp = z.infer<typeof pedirOtp>;

/**
 * Resposta IDENTICA quando o documento existe e quando nao existe.
 * Se a rota distinguisse os dois casos, viraria consulta de base de clientes:
 * qualquer um descobriria quem e assinante testando documentos.
 */
export const respostaPedirOtp = z.object({
  enviado: z.literal(true),
  destinoMascarado: z.string(),
  expiraEmSegundos: z.number().int().positive(),
});
export type RespostaPedirOtp = z.infer<typeof respostaPedirOtp>;

export const verificarOtp = z.object({
  documento,
  codigo: z.string().regex(/^\d{6}$/, 'O codigo tem 6 digitos.'),
  aparelho: impressaoDoAparelho,
  plataforma,
  versaoApp: z.string().min(1).max(20),
  tokenPush: z.string().max(500).optional(),
});
export type VerificarOtp = z.infer<typeof verificarOtp>;

export const renovarSessao = z.object({
  refreshToken: z.string().min(20),
});
export type RenovarSessao = z.infer<typeof renovarSessao>;

export const sessao = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiraEm: z.number().int().positive(),
  cliente: z.object({
    id: z.string().uuid(),
    nome: z.string(),
    documentoMascarado: z.string(),
    ehEmpresa: z.boolean(),
  }),
  /** O "ID do app" da §4.1 — e ele que o sorteio usa para provar "app ativo". */
  appInstallId: z.string().uuid(),
});
export type Sessao = z.infer<typeof sessao>;

/** Conteudo do JWT de acesso. `sub` e o cliente; `sid` e a sessao que o emitiu. */
export const conteudoToken = z.object({
  sub: z.string().uuid(),
  sid: z.string().uuid(),
  aid: z.string().uuid(),
  emp: z.boolean(),
  iat: z.number(),
  exp: z.number(),
});
export type ConteudoToken = z.infer<typeof conteudoToken>;
