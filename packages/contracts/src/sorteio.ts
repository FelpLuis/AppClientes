import { z } from 'zod';

/**
 * Sorteio verificável (§9).
 *
 * O mecanismo inteiro existe por um motivo: **o cliente não precisa confiar na
 * empresa**. Ele confere. Por isso todo número que entra na conta é publicado, e a
 * ordem em que são publicados importa:
 *
 *   1. antes do período — `sha256(seed)`, e só ele. O seed fica cifrado no banco;
 *   2. no fechamento — a lista de bilhetes em CSV e o `sha256` dela;
 *   3. no sorteio — a entropia pública (Loteria Federal da data);
 *   4. na revelação — o seed. Quem tiver os quatro refaz a conta e chega no mesmo
 *      bilhete, ou a empresa mentiu em algum passo e isso fica provado.
 *
 * Inverter a ordem quebra tudo: seed revelado antes do fechamento deixa a empresa
 * escolher quem entra na lista.
 */

export const statusSorteio = z.enum([
  'rascunho',
  'comprometido',
  'aberto',
  'sorteado',
  'cancelado',
]);
export type StatusSorteio = z.infer<typeof statusSorteio>;

export const origemDoBilhete = z.enum(['contrato', 'indicacao']);
export type OrigemDoBilhete = z.infer<typeof origemDoBilhete>;

/** Por que este bilhete existe (§9.4) — a tela tem que responder isso. */
export const bilhete = z.object({
  numero: z.number().int().positive(),
  origem: origemDoBilhete,
  porQue: z.string(),
});
export type Bilhete = z.infer<typeof bilhete>;

/**
 * O cartão do sorteio na home (§13.2). Mantido enxuto de propósito: a home mostra o
 * essencial e a tela do sorteio mostra o resto.
 */
export const sorteioNaHome = z.object({
  id: z.string().uuid(),
  titulo: z.string(),
  premio: z.string(),
  sorteioEm: z.string().datetime(),
  /** Bilhetes deste cliente. É contado por CONTRATO, não por instalação do app. */
  bilhetes: z.number().int().nonnegative(),
  /**
   * `false` enquanto a autorização legal não sair (§9.3). A UI mostra o selo DEMO e
   * o cliente não é levado a acreditar que já está concorrendo de verdade.
   */
  valendo: z.boolean(),
  /** Por que o cliente não tem bilhete, quando for o caso. */
  motivoSemBilhete: z.string().nullable(),
});
export type SorteioNaHome = z.infer<typeof sorteioNaHome>;

export const ganhadorAnterior = z.object({
  sorteioId: z.string().uuid(),
  titulo: z.string(),
  premio: z.string(),
  sorteadoEm: z.string().datetime(),
  bilheteVencedor: z.number().int().positive(),
  /** Nome parcial. O ganhador não vira alvo por causa do prêmio. */
  ganhador: z.string(),
  urlDeVerificacao: z.string(),
});
export type GanhadorAnterior = z.infer<typeof ganhadorAnterior>;

/** A tela do sorteio no app, com tudo que o §9.4 manda ficar sempre visível. */
export const sorteioDetalhado = z.object({
  id: z.string().uuid(),
  titulo: z.string(),
  premio: z.string(),
  premioImagemUrl: z.string().nullable(),
  regrasMd: z.string(),
  status: statusSorteio,
  abreEm: z.string().datetime().nullable(),
  sorteioEm: z.string().datetime(),
  /** Segundos até o sorteio. A tela desenha a contagem regressiva a partir daqui. */
  faltamSegundos: z.number().int(),
  participantes: z.number().int().nonnegative(),
  meusBilhetes: z.array(bilhete),
  /** O que fazer para continuar participando (§9.4). */
  comoContinuar: z.string(),
  motivoSemBilhete: z.string().nullable(),
  /** `false` = demonstração. Vem do RAFFLE_LIVE e da autorização cadastrada. */
  valendo: z.boolean(),
  /** Publicado ANTES do período. `null` = ainda não comprometido. */
  commitHash: z.string().nullable(),
  commitPublicadoEm: z.string().datetime().nullable(),
  urlDeVerificacao: z.string().nullable(),
  anteriores: z.array(ganhadorAnterior),
});
export type SorteioDetalhado = z.infer<typeof sorteioDetalhado>;

// ------------------------------------------------- verificação pública (§9.2)

/**
 * A prova, inteira, num objeto.
 *
 * Cada campo aqui é um passo da conta que a página pública refaz na frente de quem
 * está olhando. Nada de "confie no resultado": a fórmula, as entradas e o resultado
 * intermediário aparecem na tela.
 */
export const provaDoSorteio = z.object({
  algoritmo: z.literal('HMAC-SHA256(seed, entropia|snapshot) mod N'),
  /** Publicado antes do período: `sha256(seed)`. */
  commitHash: z.string(),
  commitPublicadoEm: z.string().datetime(),
  /** Revelado depois do sorteio. Quem tem os dois confere que o commit bate. */
  seed: z.string(),
  seedReveladoEm: z.string().datetime(),
  /** `sha256` do CSV de elegíveis, publicado no fechamento. */
  snapshotSha256: z.string(),
  snapshotTiradoEm: z.string().datetime(),
  /** Resultado da Loteria Federal da data. Na demonstração, um valor fixo. */
  entropia: z.string(),
  entropiaFonte: z.string(),
  entropiaPublicadaEm: z.string().datetime(),
  /** Exatamente a string que entra no HMAC. Sem ela, "recalcule" é adivinhação. */
  mensagem: z.string(),
  hmacHex: z.string(),
  /** Quantos bilhetes o snapshot tinha. É o N do `mod N`. */
  n: z.number().int().positive(),
  /** `hmac mod n`, em decimal, como string — o valor não cabe em `number`. */
  restoDecimal: z.string(),
  bilheteVencedor: z.number().int().positive(),
});
export type ProvaDoSorteio = z.infer<typeof provaDoSorteio>;

/**
 * O que a página `/sorteio/:id/verificar` mostra. Rota **pública**: conferir um
 * sorteio não pode exigir ser cliente — quem desconfia da campanha costuma ser
 * justamente quem ainda não é.
 */
export const verificacaoDeSorteio = z.object({
  sorteioId: z.string().uuid(),
  titulo: z.string(),
  premio: z.string(),
  regrasMd: z.string(),
  status: statusSorteio,
  sorteadoEm: z.string().datetime().nullable(),
  /** `true` = demonstração, e a página diz isso em letra grande. */
  simulado: z.boolean(),
  numeroDaAutorizacao: z.string().nullable(),
  participantes: z.number().int().nonnegative(),
  prova: provaDoSorteio.nullable(),
  ganhador: z
    .object({
      bilhete: z.number().int().positive(),
      nome: z.string(),
      cidade: z.string().nullable(),
    })
    .nullable(),
  /** Caminho do CSV de elegíveis, para conferir o SHA-256 por fora. */
  urlDoSnapshot: z.string().nullable(),
  /** As primeiras linhas do CSV, para a página mostrar sem baixar 200 KB. */
  amostraDoSnapshot: z.array(z.string()),
});
export type VerificacaoDeSorteio = z.infer<typeof verificacaoDeSorteio>;

// ------------------------------------------------------- operação (atendente)

export const comprometerSorteio = z.object({
  /** Confirmação de que o seed vai ser gerado e não pode mais mudar. */
  confirmado: z.literal(true, {
    errorMap: () => ({ message: 'Confirme: depois do commit o seed não muda mais.' }),
  }),
});
export type ComprometerSorteio = z.infer<typeof comprometerSorteio>;

export const apurarSorteio = z.object({
  /**
   * Entropia pública. Em produção é o resultado da Loteria Federal da data; na
   * demonstração, um valor fixo digitado na tela — e a página de verificação diz
   * qual dos dois foi.
   */
  entropia: z.string().trim().min(4, 'A entropia pública tem pelo menos 4 caracteres.').max(64),
  confirmado: z.literal(true, {
    errorMap: () => ({ message: 'Confirme a apuração: ela não pode ser refeita.' }),
  }),
});
export type ApurarSorteio = z.infer<typeof apurarSorteio>;

/** O estado do sorteio no console, com o que falta para o próximo passo. */
export const sorteioNoConsole = z.object({
  id: z.string().uuid(),
  titulo: z.string(),
  premio: z.string(),
  status: statusSorteio,
  simulado: z.boolean(),
  valendo: z.boolean(),
  numeroDaAutorizacao: z.string().nullable(),
  sorteioEm: z.string().datetime(),
  commitHash: z.string().nullable(),
  commitPublicadoEm: z.string().datetime().nullable(),
  snapshotSha256: z.string().nullable(),
  snapshotTiradoEm: z.string().datetime().nullable(),
  participantes: z.number().int().nonnegative(),
  bilheteVencedor: z.number().int().positive().nullable(),
  seedRevelado: z.string().nullable(),
  /** O que o operador pode fazer agora, e por quê quando não pode. */
  proximoPasso: z.enum(['comprometer', 'fechar', 'apurar', 'revelar', 'concluido']),
  impedimento: z.string().nullable(),
});
export type SorteioNoConsole = z.infer<typeof sorteioNoConsole>;
