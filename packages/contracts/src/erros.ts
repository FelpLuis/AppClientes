import { z } from 'zod';

/**
 * Envelope unico de erro. O cliente ve `mensagem` (portugues, sem jargao) e
 * `requestId` — e so isso que ele precisa repetir ao atendente. `codigo` serve
 * ao app para decidir o que fazer; `detalhes` so aparece em erro de validacao,
 * e nunca carrega valor de campo sensivel.
 */
export const erroApi = z.object({
  codigo: z.string(),
  mensagem: z.string(),
  requestId: z.string().uuid(),
  detalhes: z.array(z.object({ campo: z.string(), problema: z.string() })).optional(),
});
export type ErroApi = z.infer<typeof erroApi>;

export const CODIGOS_ERRO = {
  VALIDACAO: 'validacao',
  NAO_AUTENTICADO: 'nao_autenticado',
  SEM_PERMISSAO: 'sem_permissao',
  NAO_ENCONTRADO: 'nao_encontrado',
  CONFLITO: 'conflito',
  LIMITE_EXCEDIDO: 'limite_excedido',
  INDISPONIVEL: 'indisponivel',
  INTERNO: 'interno',
} as const;

export type CodigoErro = (typeof CODIGOS_ERRO)[keyof typeof CODIGOS_ERRO];

/** Mensagem padrao por codigo. Em portugues, sem jargao, sem culpar o cliente. */
export const MENSAGEM_PADRAO: Record<CodigoErro, string> = {
  validacao: 'Confira os dados informados e tente de novo.',
  nao_autenticado: 'Sua sessao expirou. Entre novamente para continuar.',
  sem_permissao: 'Esta conta nao tem acesso a esta operacao.',
  nao_encontrado: 'Nao encontramos o que voce procura.',
  conflito: 'Esta operacao ja foi feita. Confira antes de repetir.',
  limite_excedido: 'Voce fez muitas tentativas. Aguarde alguns minutos.',
  indisponivel: 'Estamos com instabilidade no momento. Tente de novo em instantes.',
  interno: 'Tivemos um problema aqui do nosso lado. Ja fomos avisados.',
};
