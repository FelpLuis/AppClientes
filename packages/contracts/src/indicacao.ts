import { z } from 'zod';

/**
 * Indique e Ganhe (§12).
 *
 * Duas regras moldam tudo aqui:
 *
 *  - **do indicado guardamos só o hash do documento.** Ele ainda não é cliente e não
 *    consentiu com nada; guardar o CPF de quem só recebeu um link por WhatsApp seria
 *    tratar dado pessoal sem base legal;
 *  - **a recompensa só existe depois de contrato ativo E primeira fatura paga.** Sem
 *    a segunda condição, indicação circular vira dinheiro.
 */

export const statusIndicacao = z.enum([
  'enviado',
  'cadastrado',
  'convertido',
  'expirado',
  'recusado',
]);
export type StatusIndicacao = z.infer<typeof statusIndicacao>;

export const statusRecompensa = z.enum(['pendente', 'aprovado', 'creditado', 'negado']);
export type StatusRecompensa = z.infer<typeof statusRecompensa>;

/** Por que uma indicação foi barrada. Vai para a tela em português. */
export const motivoAntifraude = z.enum([
  'autoindicacao_documento',
  'autoindicacao_endereco',
  'autoindicacao_aparelho',
  'ja_indicado',
  'ja_e_cliente',
  'limite_no_periodo',
]);
export type MotivoAntifraude = z.infer<typeof motivoAntifraude>;

export const MENSAGEM_ANTIFRAUDE: Record<MotivoAntifraude, string> = {
  autoindicacao_documento: 'Este documento é o seu. A indicação vale para outra pessoa.',
  autoindicacao_endereco: 'Já existe contrato neste endereço. A indicação vale para outra casa.',
  autoindicacao_aparelho: 'Esta indicação partiu do mesmo aparelho da conta indicada.',
  ja_indicado: 'Esta pessoa já foi indicada — por você ou por outro assinante.',
  ja_e_cliente: 'Esta pessoa já é cliente da UpDown.',
  limite_no_periodo: 'Você atingiu o limite de indicações deste mês. Tente no próximo.',
};

export const indicacao = z.object({
  id: z.string().uuid(),
  /**
   * O que a tela mostra no lugar de quem foi indicado.
   *
   * Não é o documento mascarado, e a diferença importa: mascarar exigiria ter o
   * documento guardado, e não temos — só o hash. Quem indicou lembra quem indicou;
   * o app não precisa lembrar por ele.
   */
  indicado: z.string(),
  status: statusIndicacao,
  statusRecompensa: statusRecompensa,
  /** Texto pronto para a tela: "aguardando a primeira fatura", "R$ 50 creditados". */
  situacao: z.string(),
  criadaEm: z.string().datetime(),
  convertidaEm: z.string().datetime().nullable(),
  recompensaCentavos: z.number().int().nonnegative(),
});
export type Indicacao = z.infer<typeof indicacao>;

/**
 * A tela de acompanhamento do §12: "3 indicações · 1 virou cliente · R$ 50 de
 * crédito". Visibilidade é o que sustenta o programa — sem ela o cliente indica uma
 * vez, não vê nada acontecer e nunca mais indica.
 */
export const painelDeIndicacao = z.object({
  /** Código curto e legível: `UPD-J4K9`. */
  codigo: z.string(),
  /** Link pronto para compartilhar. */
  link: z.string(),
  /** Texto pronto para o compartilhamento nativo. */
  mensagemParaCompartilhar: z.string(),
  recompensaPorIndicacaoCentavos: z.number().int().positive(),
  enviadas: z.number().int().nonnegative(),
  convertidas: z.number().int().nonnegative(),
  creditoTotalCentavos: z.number().int().nonnegative(),
  creditoPendenteCentavos: z.number().int().nonnegative(),
  /** Quantas ainda cabem no período. */
  restantesNoPeriodo: z.number().int().nonnegative(),
  limiteNoPeriodo: z.number().int().positive(),
  indicacoes: z.array(indicacao),
  /** Regras em português, mostradas antes de o cliente indicar. */
  regrasMd: z.string(),
});
export type PainelDeIndicacao = z.infer<typeof painelDeIndicacao>;

export const registrarIndicacao = z.object({
  /**
   * Documento de quem está sendo indicado. Ele é convertido em hash na borda e o
   * valor em claro **não sai do request** — não vai para o banco nem para o log.
   */
  documento: z.string().trim().min(11).max(18),
  /** Endereço do indicado, também só para virar hash no antifraude. */
  endereco: z.string().trim().min(5).max(200).optional(),
  nome: z.string().trim().min(2).max(80).optional(),
});
export type RegistrarIndicacao = z.infer<typeof registrarIndicacao>;

/**
 * Conversão da indicação. Em produção vem do webhook do IXC ("contrato ativado",
 * "fatura paga"); na demonstração, do console. Os dois caem no mesmo caso de uso —
 * é o adaptador que muda, não a regra.
 */
export const converterIndicacao = z.object({
  documento: z.string().trim().min(11).max(18),
  contratoId: z.string().uuid(),
  primeiraFaturaPaga: z.boolean(),
});
export type ConverterIndicacao = z.infer<typeof converterIndicacao>;
