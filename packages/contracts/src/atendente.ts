import { z } from 'zod';

/**
 * Identidade do atendente (§6.1).
 *
 * Senha Argon2id **e** TOTP obrigatório — não é opcional nem "quando der". Quem entra
 * no console vê o chamado de todo assinante; uma senha vazada sozinha não pode abrir
 * essa porta.
 */
export const loginAtendente = z.object({
  email: z.string().email('Informe o e-mail corporativo.'),
  senha: z.string().min(8, 'A senha tem pelo menos 8 caracteres.'),
  /** Código do aplicativo autenticador. Ausente na primeira etapa. */
  totp: z.string().regex(/^[0-9]{6}$/).optional(),
});
export type LoginAtendente = z.infer<typeof loginAtendente>;

/** Primeira etapa: senha aceita, mas falta o segundo fator. */
export const desafioDeSegundoFator = z.object({
  precisaDeTotp: z.literal(true),
  /** Só no primeiro acesso: o segredo para cadastrar no aplicativo autenticador. */
  segredoParaCadastro: z.string().nullable(),
  urlParaQrCode: z.string().nullable(),
});
export type DesafioDeSegundoFator = z.infer<typeof desafioDeSegundoFator>;

export const sessaoDeAtendente = z.object({
  accessToken: z.string(),
  expiraEm: z.number().int().positive(),
  atendente: z.object({
    id: z.string().uuid(),
    nome: z.string(),
    email: z.string(),
    papel: z.string(),
    permissoes: z.array(z.string()),
  }),
});
export type SessaoDeAtendente = z.infer<typeof sessaoDeAtendente>;

/**
 * Revelar o documento do cliente (§6.3, minimização).
 *
 * A justificativa é obrigatória e fica no `audit_log`. Não é burocracia: é o que
 * transforma "o atendente pode ver" em "o atendente respondeu por ter visto".
 */
export const revelarDocumento = z.object({
  justificativa: z.string().trim().min(10, 'Diga por que precisa ver o documento inteiro.'),
});
export type RevelarDocumento = z.infer<typeof revelarDocumento>;

export const documentoRevelado = z.object({
  documento: z.string(),
  reveladoEm: z.string().datetime(),
});
export type DocumentoRevelado = z.infer<typeof documentoRevelado>;

/** Um elo da linha do tempo de auditoria, como o console mostra. */
export const eventoDeAuditoria = z.object({
  id: z.string(),
  ocorridoEm: z.string().datetime(),
  autor: z.string(),
  autorTipo: z.enum(['customer', 'staff', 'partner', 'ai', 'system']),
  acao: z.string(),
  entidade: z.string(),
  entidadeId: z.string().nullable(),
  resumo: z.string(),
  ip: z.string().nullable(),
  requestId: z.string(),
  hash: z.string(),
  hashAnterior: z.string(),
});
export type EventoDeAuditoria = z.infer<typeof eventoDeAuditoria>;

export const linhaDoTempoDeAuditoria = z.object({
  eventos: z.array(eventoDeAuditoria),
  /** `false` se algum elo não reproduz — a tela tem que gritar quando isso acontecer. */
  cadeiaIntegra: z.boolean(),
  elosConferidos: z.number().int().nonnegative(),
  quebras: z.array(z.object({ id: z.string(), motivo: z.string() })),
});
export type LinhaDoTempoDeAuditoria = z.infer<typeof linhaDoTempoDeAuditoria>;
