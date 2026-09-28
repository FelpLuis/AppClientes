import { z } from 'zod';
import { canalAtendimento } from './enums';
import { TODOS_OS_CANAIS, permissaoConhecida } from './permissoes';

/**
 * Identidade do atendente (§6.1).
 *
 * Senha Argon2id e, **quando `STAFF_MFA` estiver ligado**, TOTP. O segundo fator
 * deixou de ser obrigatório no código a pedido do negócio, para a demonstração ter
 * uma conta curta (`admin`/`admin`) que se digita no telão. Continua sendo o que
 * protege o console em ambiente compartilhado: quem entra aqui lê a conversa dos
 * assinantes do departamento do papel dele — e o administrador, a de todos.
 * TODO(segurança): `STAFF_MFA=true` antes de qualquer ambiente real.
 *
 * O campo se chama `email` porque é a coluna, mas aceita identificador sem arroba.
 */
export const loginAtendente = z.object({
  email: z
    .string()
    .trim()
    .min(3, 'Informe o usuário ou o e-mail corporativo.')
    .max(200)
    .transform((v) => v.toLowerCase()),
  senha: z.string().min(4, 'A senha tem pelo menos 4 caracteres.').max(200),
  /** Código do aplicativo autenticador. Ausente na primeira etapa e quando o MFA está desligado. */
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
    /**
     * Departamentos que a conta atende (`['*']` = todos). O console usa para não
     * oferecer filtro de fila que a API vai recusar — a recusa em si mora na API.
     */
    canais: z.array(z.string()),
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

// ---------------------------------------------------------------------------
// Administração de contas do console (§6.1, §6.2)
//
// Quem entra no console lê a conversa dos assinantes do departamento do papel dele
// (`roles.channels`, migration 016) e, com a permissão certa, revela documento e
// libera sinal. Criar, rebaixar e suspender essas contas é **ação sensível** pela
// invariante 1 do CLAUDE.md, que cita "alteração de permissão" por nome — por isso
// toda rota daqui passa pela unidade de trabalho e deixa elo no `audit_log`.
//
// Trocar o papel é, junto, mudar de departamento: é o papel que diz de quem a pessoa
// vê a conversa. Por isso o elo de `staff.role_changed` grava os dois lados.
//
// Papéis são criados, editados e excluídos pelo administrador (24/09/2026), mas as
// permissões saem do `CATALOGO_DE_PERMISSOES`: a lista é acoplada ao código
// (`@ExigePermissao('doc.reveal')`), e string inventada cria papel que não autoriza
// nada — ou autoriza tudo.
// ---------------------------------------------------------------------------

/** Papel disponível para atribuir, com as permissões que ele carrega. */
export const papelDoConsole = z.object({
  chave: z.string(),
  nome: z.string(),
  permissoes: z.array(z.string()),
  /**
   * Departamentos que o papel atende — os canais de `tickets.channel`. `['*']` é
   * supervisão (todos); `[]` é nenhum, e a tela precisa dizer isso com todas as
   * letras, porque a conta entra no console e encontra a fila vazia.
   */
  canais: z.array(z.string()),
  /** Quantas contas ativas usam este papel. A tela mostra antes de deixar rebaixar. */
  atendentes: z.number().int().nonnegative(),
});
export type PapelDoConsole = z.infer<typeof papelDoConsole>;

const permissoesDoPapel = z
  .array(z.string().trim())
  .min(1, 'Escolha pelo menos uma permissão.')
  .max(40)
  .refine((ps) => ps.every(permissaoConhecida), 'Há permissão fora do catálogo.')
  .transform((ps) => [...new Set(ps)]);

/** `['*']` é todos; `[]` é nenhum — permitido, e a tela avisa em vermelho. */
const canaisDoPapelNoPainel = z
  .array(z.union([z.literal(TODOS_OS_CANAIS), canalAtendimento]))
  .max(10)
  .transform((cs) => (cs.includes(TODOS_OS_CANAIS) ? [TODOS_OS_CANAIS] : [...new Set(cs)]));

/**
 * Papel novo. A chave é o nome técnico e não muda depois: é por ela que o token, o
 * `audit_log` e a conta se referem ao papel.
 */
export const criarPapel = z.object({
  chave: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_-]{1,39}$/, 'Use só letras minúsculas, números, hífen e sublinhado.'),
  nome: z.string().trim().min(3, 'Dê um nome ao papel.').max(80),
  permissoes: permissoesDoPapel,
  canais: canaisDoPapelNoPainel,
});
export type CriarPapel = z.infer<typeof criarPapel>;

export const editarPapel = z
  .object({
    nome: z.string().trim().min(3).max(80).optional(),
    permissoes: permissoesDoPapel.optional(),
    canais: canaisDoPapelNoPainel.optional(),
  })
  .refine((v) => v.nome !== undefined || v.permissoes !== undefined || v.canais !== undefined, {
    message: 'Nada para alterar.',
  });
export type EditarPapel = z.infer<typeof editarPapel>;

export const STATUS_DE_ATENDENTE = ['ativo', 'suspenso'] as const;
export const statusDeAtendente = z.enum(STATUS_DE_ATENDENTE);
export type StatusDeAtendente = z.infer<typeof statusDeAtendente>;

/**
 * Uma conta do console, como a lista mostra.
 *
 * Não existe campo de senha nem de segredo do TOTP — nem para leitura, nem
 * mascarado. `mfaCadastrado` é booleano porque a pergunta que a operação faz é
 * "esta pessoa já tem segundo fator?", e não "qual é o segredo dela".
 */
export const atendenteDoConsole = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string(),
  papel: z.string(),
  papelNome: z.string(),
  permissoes: z.array(z.string()),
  /** Departamentos herdados do papel. Mover de departamento é trocar o papel. */
  canais: z.array(z.string()),
  status: statusDeAtendente,
  mfaCadastrado: z.boolean(),
  ultimoAcesso: z.string().datetime().nullable(),
  criadoEm: z.string().datetime(),
  /** `true` na linha de quem está olhando. A tela esconde os botões de tiro no pé. */
  souEu: z.boolean(),
});
export type AtendenteDoConsole = z.infer<typeof atendenteDoConsole>;

/**
 * Senha inicial e redefinição.
 *
 * Mínimo de 8 caracteres — acima do mínimo do login (4), que existe só porque a
 * conta curta da demonstração é `admin`/`admin`. Conta criada pela tela nasce com
 * a régua de verdade; a exceção da demonstração não se propaga.
 */
const senhaDoConsole = z
  .string()
  .min(8, 'A senha do console tem pelo menos 8 caracteres.')
  .max(200);

export const criarAtendente = z.object({
  nome: z.string().trim().min(3, 'Informe o nome de quem vai usar a conta.').max(120),
  email: z
    .string()
    .trim()
    .min(3, 'Informe o usuário ou o e-mail corporativo.')
    .max(200)
    .transform((v) => v.toLowerCase()),
  papel: z.string().trim().min(2, 'Escolha o papel.'),
  senha: senhaDoConsole,
});
export type CriarAtendente = z.infer<typeof criarAtendente>;

/**
 * Alteração de conta existente. Todo campo é opcional, mas pelo menos um é exigido:
 * um PATCH vazio que responde 200 faz a tela dizer "salvo" sem nada ter mudado.
 */
export const atualizarAtendente = z
  .object({
    nome: z.string().trim().min(3).max(120).optional(),
    papel: z.string().trim().min(2).optional(),
    status: statusDeAtendente.optional(),
  })
  .refine((v) => v.nome !== undefined || v.papel !== undefined || v.status !== undefined, {
    message: 'Nada para alterar.',
  });
export type AtualizarAtendente = z.infer<typeof atualizarAtendente>;

/**
 * Redefinição de senha pelo administrador.
 *
 * O motivo é obrigatório e vai para o `audit_log`, pela mesma razão da
 * justificativa em `revelarDocumento`: trocar a senha de outra pessoa é assumir a
 * conta dela, e o registro é o que transforma "podia" em "respondeu por ter feito".
 */
export const redefinirSenhaDeAtendente = z.object({
  senha: senhaDoConsole,
  motivo: z.string().trim().min(10, 'Diga por que está trocando a senha desta conta.').max(500),
});
export type RedefinirSenhaDeAtendente = z.infer<typeof redefinirSenhaDeAtendente>;
