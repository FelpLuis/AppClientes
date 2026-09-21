import { z } from 'zod';

/**
 * Clube de Cupons (§10).
 *
 * O que cruza a fronteira aqui é catálogo e cupom. Duas coisas que NÃO cruzam:
 *  - o código do cupom em claro fora do momento do resgate — o banco só guarda o
 *    HMAC, e quem perder o código pede de novo pela tela, não pela API;
 *  - qualquer dado do cliente na direção do parceiro além do primeiro nome.
 */

export const categoriaParceiro = z.enum([
  'alimentacao',
  'saude',
  'pet',
  'academia',
  'otica',
  'beleza',
  'construcao',
  'hortifruti',
]);
export type CategoriaParceiro = z.infer<typeof categoriaParceiro>;

export const ROTULO_CATEGORIA: Record<CategoriaParceiro, string> = {
  alimentacao: 'Alimentação',
  saude: 'Saúde',
  pet: 'Pet',
  academia: 'Academia',
  otica: 'Ótica',
  beleza: 'Beleza',
  construcao: 'Construção',
  hortifruti: 'Hortifrúti',
};

/**
 * `reais`, e não `valor`.
 *
 * Dois motivos. Ao lado de `valorDesconto` (a quantia), um *tipo* chamado `valor` não
 * diz nada — "valor do tipo valor". E o identificador `valor` colide com o campo que
 * o gerador de modelos Dart cria em todo enum, o que produzia um arquivo `.g.dart`
 * que não compila. O gerador hoje recusa esse caso com uma mensagem clara, em vez de
 * emitir Dart quebrado.
 */
export const tipoDesconto = z.enum(['percentual', 'reais', 'brinde']);
export type TipoDesconto = z.infer<typeof tipoDesconto>;

/** Por que o cliente não pode resgatar. Serve à tela, que mostra o motivo no cartão. */
export const impedimentoDeResgate = z.enum([
  'cota_esgotada',
  'ja_resgatou',
  'oferta_encerrada',
  'contrato_inativo',
]);
export type ImpedimentoDeResgate = z.infer<typeof impedimentoDeResgate>;

export const ofertaDoClube = z.object({
  id: z.string().uuid(),
  parceiroId: z.string().uuid(),
  parceiro: z.string(),
  categoria: categoriaParceiro,
  logoUrl: z.string().nullable(),
  siteUrl: z.string().nullable(),
  titulo: z.string(),
  regrasMd: z.string(),
  tipoDesconto,
  /** Percentual em pontos (20 = 20%) ou centavos, conforme `tipoDesconto`. */
  valorDesconto: z.number().int().nonnegative(),
  /** Texto pronto para o selo do cartão: "20% OFF", "R$ 30 OFF", "Brinde". */
  selo: z.string(),
  terminaEm: z.string().datetime(),
  /** Quantos ainda restam da cota total. `null` = oferta sem cota total. */
  restantes: z.number().int().nonnegative().nullable(),
  podeResgatar: z.boolean(),
  impedimento: impedimentoDeResgate.nullable(),
  /** O cupom que este cliente já tem para esta oferta, quando houver. */
  cupomId: z.string().uuid().nullable(),
});
export type OfertaDoClube = z.infer<typeof ofertaDoClube>;

/**
 * O cupom do cliente.
 *
 * `codigo` só vem preenchido na resposta do resgate e na consulta do próprio dono —
 * é o único lugar em que ele existe em claro. O banco guarda `code_hmac`.
 */
export const cupom = z.object({
  id: z.string().uuid(),
  ofertaId: z.string().uuid(),
  oferta: z.string(),
  parceiro: z.string(),
  categoria: categoriaParceiro,
  codigo: z.string(),
  /** Conteúdo do QR. Mesmo código — o parceiro lê pela câmera ou digita. */
  qr: z.string(),
  selo: z.string(),
  regrasMd: z.string(),
  emitidoEm: z.string().datetime(),
  expiraEm: z.string().datetime(),
  resgatadoEm: z.string().datetime().nullable(),
  resgatadoPor: z.string().nullable(),
});
export type Cupom = z.infer<typeof cupom>;

export const consultaDoClube = z.object({
  categoria: categoriaParceiro.optional(),
  /** Busca por parceiro ou título da oferta. */
  busca: z.string().trim().min(2).max(60).optional(),
});
export type ConsultaDoClube = z.infer<typeof consultaDoClube>;

export const resgatarCupom = z.object({
  /** Aceite explícito das regras da oferta — elas variam por parceiro. */
  aceitoRegras: z.literal(true, {
    errorMap: () => ({ message: 'Leia e aceite as regras da oferta para resgatar.' }),
  }),
});
export type ResgatarCupom = z.infer<typeof resgatarCupom>;

// ------------------------------------------------------------------ parceiro

export const loginParceiro = z.object({
  email: z.string().email('Informe um e-mail válido.'),
  senha: z.string().min(8, 'A senha tem pelo menos 8 caracteres.'),
});
export type LoginParceiro = z.infer<typeof loginParceiro>;

export const sessaoDeParceiro = z.object({
  accessToken: z.string(),
  expiraEm: z.number().int().positive(),
  usuario: z.object({
    id: z.string().uuid(),
    nome: z.string(),
    email: z.string(),
    parceiroId: z.string().uuid(),
    parceiro: z.string(),
  }),
});
export type SessaoDeParceiro = z.infer<typeof sessaoDeParceiro>;

/**
 * O que o parceiro vê de um cupom.
 *
 * **Primeiro nome e código. Nada além disso** (§10). Não existe campo de documento,
 * telefone, endereço ou contrato aqui — e a RLS impede o parceiro de ler `customers`
 * mesmo que alguém acrescente um `include` distraído no serviço.
 */
export const cupomNoParceiro = z.object({
  id: z.string().uuid(),
  codigo: z.string(),
  oferta: z.string(),
  primeiroNome: z.string(),
  emitidoEm: z.string().datetime(),
  expiraEm: z.string().datetime(),
  resgatadoEm: z.string().datetime().nullable(),
});
export type CupomNoParceiro = z.infer<typeof cupomNoParceiro>;

export const ofertaDoParceiro = z.object({
  id: z.string().uuid(),
  titulo: z.string(),
  selo: z.string(),
  status: z.enum(['rascunho', 'publicada', 'pausada', 'encerrada']),
  comecaEm: z.string().datetime(),
  terminaEm: z.string().datetime(),
  cotaTotal: z.number().int().positive().nullable(),
  emitidos: z.number().int().nonnegative(),
  resgatados: z.number().int().nonnegative(),
  /** Resgatados sobre emitidos, em pontos percentuais. */
  conversao: z.number().int().min(0).max(100),
});
export type OfertaDoParceiro = z.infer<typeof ofertaDoParceiro>;

export const painelDoParceiro = z.object({
  parceiro: z.string(),
  categoria: categoriaParceiro,
  ofertas: z.array(ofertaDoParceiro),
  emitidos: z.number().int().nonnegative(),
  resgatados: z.number().int().nonnegative(),
  conversao: z.number().int().min(0).max(100),
});
export type PainelDoParceiro = z.infer<typeof painelDoParceiro>;

export const darBaixaNoCupom = z.object({
  /** Vem da câmera (QR) ou digitado pelo balconista. */
  codigo: z.string().trim().min(6, 'O código do cupom tem pelo menos 6 caracteres.').max(64),
});
export type DarBaixaNoCupom = z.infer<typeof darBaixaNoCupom>;
