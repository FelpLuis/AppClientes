import { z } from 'zod';

/**
 * O cartão do sorteio na home (§13.2).
 *
 * Só a leitura: participar, apurar e conferir o resultado são da sessão 5. O que
 * existe aqui é o suficiente para a home mostrar dado de verdade — quantos bilhetes o
 * cliente tem e quando é o sorteio — em vez de número inventado na tela.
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
