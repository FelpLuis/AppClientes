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

/**
 * Entrada pela Central do Assinante (§4.5).
 *
 * O assinante usa o MESMO login e a MESMA senha da Central do IXC — no IXC o login
 * e o documento so com digitos, entao e o documento que chega aqui. A senha nao vai
 * para log nem para auditoria em hipotese nenhuma: so o resultado da conferencia.
 */
export const entrarComSenha = z.object({
  documento,
  senha: z.string().min(1, 'Informe a senha da Central do Assinante.').max(200),
  aparelho: impressaoDoAparelho,
  plataforma,
  versaoApp: z.string().min(1).max(20),
  tokenPush: z.string().max(500).optional(),
});
export type EntrarComSenha = z.infer<typeof entrarComSenha>;

/**
 * Token do Firebase Cloud Messaging deste aparelho, para a notificação chegar com o app
 * fechado. O app manda depois de entrar e sempre que o Firebase trocar o token; `null`
 * desliga (o cliente negou a permissão de notificação).
 */
export const registrarPush = z.object({
  token: z.string().min(20).max(500).nullable(),
});
export type RegistrarPush = z.infer<typeof registrarPush>;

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

/**
 * Senhas óbvias que a troca recusa. Não é lista exaustiva — é o que aparece primeiro
 * em qualquer vazamento, e o que o assinante digita quando a tela só pede "8 caracteres".
 */
const SENHAS_OBVIAS = /^(12345678|123456789|1234567890|87654321|senha|password|qwerty|abcd1234|updown)/i;

/**
 * Troca da senha de acesso ao app — que é a senha da Central do Assinante no IXC
 * (uma senha só para os dois). A senha atual é exigida mesmo com sessão aberta:
 * aparelho desbloqueado na mão de outra pessoa não pode trocar a senha do dono.
 *
 * TODO(negócio): política de senha. Sugestão aplicada: 8 a 32 caracteres, sem
 * espaço, com letra e número, fora da lista de óbvias.
 */
export const trocarSenhaDoApp = z
  .object({
    senhaAtual: z.string().min(1, 'Informe a senha atual.').max(200),
    senhaNova: z
      .string()
      .min(8, 'A senha nova precisa de pelo menos 8 caracteres.')
      .max(32, 'A senha nova tem no máximo 32 caracteres.')
      .refine((v) => !/\s/.test(v), 'A senha nova não pode ter espaços.')
      .refine((v) => /\p{L}/u.test(v) && /\d/.test(v), 'Use letras e números na senha nova.')
      .refine(
        (v) => !SENHAS_OBVIAS.test(v) && !/^(.)\1+$/.test(v),
        'Escolha uma senha menos óbvia — esta é fácil de adivinhar.',
      ),
  })
  .refine((d) => d.senhaNova !== d.senhaAtual, {
    message: 'A senha nova precisa ser diferente da atual.',
    path: ['senhaNova'],
  });
export type TrocarSenhaDoApp = z.infer<typeof trocarSenhaDoApp>;

export const senhaDoAppTrocada = z.object({
  trocadaEm: z.string().datetime(),
  /** Sessões de outros aparelhos encerradas junto com a troca. A deste continua. */
  outrasSessoesEncerradas: z.number().int().nonnegative(),
});
export type SenhaDoAppTrocada = z.infer<typeof senhaDoAppTrocada>;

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
