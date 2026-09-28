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
 * Nome de rede (SSID): 1 a 32 caracteres, sem espaço nas pontas — o aparelho aceita,
 * mas o celular do cliente mostra a rede com o espaço e ninguém acha o erro.
 */
const ssid = z
  .string()
  .min(1, 'Informe o nome da rede.')
  .max(32, 'O nome da rede tem no máximo 32 caracteres.')
  .refine((v) => v === v.trim(), 'O nome da rede não pode começar nem terminar com espaço.')
  // eslint-disable-next-line no-control-regex
  .refine((v) => !/[\u0000-\u001f\u007f]/.test(v), 'O nome da rede tem um caractere inválido.');

/**
 * Trocar o Wi-Fi: senha, nome das redes, ou os dois.
 *
 * Tudo vai numa tarefa só no aparelho — trocar o nome num passo e a senha no outro
 * poderia deixar o cliente com rede nova e senha velha, ou o contrário.
 *
 * A senha vai até o adaptador e **nunca** é persistida nem logada (invariante 2):
 * o que fica no banco é o hash do payload, que prova "houve troca", não "qual foi".
 * O nome da rede não é segredo: ele aparece para qualquer vizinho.
 *
 * `novaSenha` sozinha continua valendo: é o que o APK anterior manda.
 */
export const trocarSenhaDoWifi = z
  .object({
    novaSenha: z
      .string()
      .min(8, 'A senha do Wi-Fi precisa de pelo menos 8 caracteres.')
      .max(63, 'A senha do Wi-Fi tem no máximo 63 caracteres.')
      .optional(),
    /** Nome da rede de 2,4 GHz. */
    novoSsid24: ssid.optional(),
    /** Nome da rede de 5 GHz. */
    novoSsid5: ssid.optional(),
    confirmado: z.literal(true, {
      errorMap: () => ({ message: 'Confirme que os aparelhos conectados vão cair.' }),
    }),
    chamadoId: z.string().uuid().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.novaSenha === undefined && v.novoSsid24 === undefined && v.novoSsid5 === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['novaSenha'],
        message: 'Informe a senha nova ou o nome novo da rede.',
      });
      return;
    }
    if (v.novaSenha === undefined) return;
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
  /**
   * O contrato está bloqueado agora? Com o IXC ligado, vem dele na hora — é o que
   * decide se o botão de desbloqueio aparece.
   */
  bloqueado: z.boolean(),
  /** Veio de adaptador falso: a tela marca com o selo DEMO. */
  simulado: z.boolean(),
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
/**
 * Por que o aparelho está (ou não) no ar, na linguagem do cliente.
 *
 * - `online`: falou com o ACS dentro da janela configurada.
 * - `sem_sinal`: a OLT vê a fibra sem luz (LOS) — rompimento ou conector solto.
 * - `sem_energia`: a ONU avisou a OLT que perdeu energia (dying gasp).
 * - `offline`: fora do ar, sem motivo conhecido. É o que sobra quando o IXC não diz
 *   nada; chutar LOS ou energia mandaria o cliente procurar o defeito errado.
 */
export const situacaoDaConexao = z.enum(['online', 'sem_sinal', 'sem_energia', 'offline']);
export type SituacaoDaConexao = z.infer<typeof situacaoDaConexao>;

export const statusDoAparelho = z.object({
  online: z.boolean(),
  /** Opcional: APK novo falando com API antiga precisa continuar lendo `online`. */
  situacao: situacaoDaConexao.optional(),
  modelo: z.string(),
  ssid: z.string().nullable(),
  sinalDbm: z.number().int().nullable(),
  ultimaVezVistoEm: z.string().datetime(),
  simulado: z.boolean(),
});
export type StatusDoAparelho = z.infer<typeof statusDoAparelho>;

/**
 * Uma rede Wi-Fi do aparelho, como ela está agora.
 *
 * A senha vem do aparelho na hora e **não é guardada** em lugar nenhum do nosso lado
 * (invariante 2): passa pela API e chega ao app. Quem leu fica na auditoria.
 */
export const redeWifi = z.object({
  /** "2,4 GHz" ou "5 GHz", pronto para a tela. */
  faixa: z.string(),
  ssid: z.string().nullable(),
  /** `null` quando o aparelho não devolve a senha na leitura. */
  senha: z.string().nullable(),
});
export type RedeWifi = z.infer<typeof redeWifi>;

export const wifiAtual = z.object({
  redes: z.array(redeWifi),
  simulado: z.boolean(),
});
export type WifiAtual = z.infer<typeof wifiAtual>;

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
