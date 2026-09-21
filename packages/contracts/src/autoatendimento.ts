import { z } from 'zod';
import { acaoAparelho, statusAcaoAparelho, statusContrato } from './enums';

/**
 * Reiniciar o aparelho (§7).
 *
 * Ação destrutiva: derruba a conexão do cliente por uns dois minutos. A confirmação
 * em duas etapas fica na UI, e o `confirmado` aqui é o registro de que ela aconteceu —
 * a API recusa sem ele, porque "a IA sugere, o cliente confirma" (invariante 8) vale
 * também para o botão que o próprio cliente aperta sem pensar.
 */
export const pedirReboot = z.object({
  confirmado: z.literal(true, {
    errorMap: () => ({ message: 'Confirme que entende que a internet vai cair.' }),
  }),
  /** Amarra a ação ao chamado, para o resultado virar mensagem na conversa. */
  chamadoId: z.string().uuid().optional(),
});
export type PedirReboot = z.infer<typeof pedirReboot>;

/**
 * Trocar a senha do Wi-Fi.
 *
 * A senha vai até o adaptador e **nunca** é persistida nem logada (invariante 2):
 * o que fica no banco é o hash do payload, que prova "houve troca", não "qual foi".
 */
export const trocarSenhaDoWifi = z
  .object({
    novaSenha: z
      .string()
      .min(8, 'A senha do Wi-Fi precisa de pelo menos 8 caracteres.')
      .max(63, 'A senha do Wi-Fi tem no máximo 63 caracteres.'),
    confirmado: z.literal(true, {
      errorMap: () => ({ message: 'Confirme que os aparelhos conectados vão cair.' }),
    }),
    chamadoId: z.string().uuid().optional(),
  })
  .superRefine((v, ctx) => {
    // Força mínima conferida aqui e de novo no serviço: validação de cliente é
    // conveniência, nunca garantia.
    const fraca =
      /^(.)\1+$/.test(v.novaSenha) ||
      /^(12345678|123456789|senha|password|qwertyui)/i.test(v.novaSenha);
    if (fraca) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['novaSenha'],
        message: 'Escolha uma senha menos óbvia — esta é fácil de adivinhar.',
      });
    }
  });
export type TrocarSenhaDoWifi = z.infer<typeof trocarSenhaDoWifi>;

export const acaoNoAparelho = z.object({
  id: z.string().uuid(),
  acao: acaoAparelho,
  status: statusAcaoAparelho,
  /** Texto pronto para a tela, em português e sem jargão. */
  descricao: z.string(),
  pedidoEm: z.string().datetime(),
  concluidoEm: z.string().datetime().nullable(),
  erro: z.string().nullable(),
});
export type AcaoNoAparelho = z.infer<typeof acaoNoAparelho>;

/**
 * Saldo de liberações de 48 h, mostrado ANTES de o cliente pedir (§4.3).
 *
 * Mostrar o contador antes evita a frustração de pedir e ouvir não — que vira chamado
 * no SAC, não economia.
 */
export const saldoDeLiberacao = z.object({
  podePedir: z.boolean(),
  restantesNoAno: z.number().int().nonnegative(),
  limiteAnual: z.number().int().positive(),
  /** Quando não pode: o motivo em português, para a tela mostrar direto. */
  motivo: z.string().nullable(),
  proximaLiberacaoEm: z.string().datetime().nullable(),
  ativaAte: z.string().datetime().nullable(),
});
export type SaldoDeLiberacao = z.infer<typeof saldoDeLiberacao>;

export const pedirLiberacao = z.object({
  confirmado: z.literal(true, {
    errorMap: () => ({ message: 'Confirme o pedido de liberação.' }),
  }),
  chamadoId: z.string().uuid().optional(),
});
export type PedirLiberacao = z.infer<typeof pedirLiberacao>;

export const liberacaoConcedida = z.object({
  id: z.string().uuid(),
  concedidaEm: z.string().datetime(),
  expiraEm: z.string().datetime(),
  restantesNoAno: z.number().int().nonnegative(),
});
export type LiberacaoConcedida = z.infer<typeof liberacaoConcedida>;

/**
 * Estado do aparelho do cliente, como a tela mostra.
 *
 * `simulado` não é detalhe de implementação: é o que decide o selo DEMO na tela. Um
 * diretor não pode confundir um roteador de mentira com o roteador da casa dele.
 */
export const statusDoAparelho = z.object({
  online: z.boolean(),
  modelo: z.string(),
  ssid: z.string().nullable(),
  sinalDbm: z.number().int().nullable(),
  ultimaVezVistoEm: z.string().datetime(),
  simulado: z.boolean(),
});
export type StatusDoAparelho = z.infer<typeof statusDoAparelho>;

/**
 * O contrato do assinante, do ponto de vista do app.
 *
 * Existe porque toda ação de autoatendimento é endereçada ao contrato
 * (`/devices/:contratoId/...`), e até aqui o app não tinha como descobrir esse id: a
 * sessão só carrega o cliente. Sem esta rota, os botões não teriam para onde apontar.
 *
 * O endereço vem cifrado no banco (`address_enc`) e é decifrado só na resposta, para
 * o cliente conferir de qual ponto estamos falando quando ele tem mais de um.
 */
export const contratoDoCliente = z.object({
  id: z.string().uuid(),
  plano: z.string(),
  velocidadeDownMbps: z.number().int().nonnegative(),
  velocidadeUpMbps: z.number().int().nonnegative(),
  status: statusContrato,
  enderecoResumido: z.string().nullable(),
  /** Situação financeira. Move a tela: é ela que oferece a liberação de 48 h. */
  inadimplente: z.boolean(),
  diasEmAtraso: z.number().int().nonnegative(),
  /** Veio de adaptador falso: a tela marca com o selo DEMO. */
  simulado: z.boolean(),
});
export type ContratoDoCliente = z.infer<typeof contratoDoCliente>;
