import { z } from 'zod';

/**
 * "Caiu para todo mundo?" — o status dos apps que o cliente mais confunde com queda
 * de internet (WhatsApp, Instagram, YouTube...).
 *
 * O dado é REAL e vem de duas fontes, nunca do Downdetector (que não tem API
 * gratuita e bloqueia leitura automática — ver PROGRESSO, 24/09 e 30/09):
 *
 *  - `checagem`: o servidor da UpDown chama o serviço a cada minuto, de dentro da
 *    nossa rede. Responde à pergunta do cliente: "daqui, o WhatsApp está no ar?".
 *  - `oficial`: a página de status que o próprio serviço publica (Discord, Epic).
 *
 * As reclamações continuam no Downdetector, aberto no navegador pelo app.
 */
/**
 * `sem_dados` primeiro de propósito: o app gerado cai no primeiro valor quando recebe
 * um que não conhece, e um valor novo nunca pode virar "online" num app antigo.
 */
export const situacaoDoServico = z.enum(['sem_dados', 'online', 'instavel', 'fora']);
export type SituacaoDoServico = z.infer<typeof situacaoDoServico>;

export const fonteDoStatus = z.enum(['checagem', 'oficial']);
export type FonteDoStatus = z.infer<typeof fonteDoStatus>;

export const statusDeServico = z.object({
  /** Chave estável (`whatsapp`, `instagram`...). O app casa por ela o logo e o link. */
  id: z.string(),
  nome: z.string(),
  situacao: situacaoDoServico,
  fonte: fonteDoStatus,
  /** O porquê da situação, em português, para a folha de detalhes do app. */
  detalhe: z.string().nullable(),
  /** Tempo da última resposta à checagem. `null` na fonte oficial ou sem resposta. */
  latenciaMs: z.number().int().nonnegative().nullable(),
  verificadoEm: z.string().datetime().nullable(),
});
export type StatusDeServico = z.infer<typeof statusDeServico>;

export const painelDeServicos = z.object({
  servicos: z.array(statusDeServico),
  /** Quando a última rodada de verificação terminou. `null`: nenhuma rodada ainda. */
  atualizadoEm: z.string().datetime().nullable(),
  /**
   * A última rodada falhou em quase todos os serviços ao mesmo tempo. Aí o problema é
   * a saída do nosso servidor, não o WhatsApp e o YouTube juntos — e a tela diz isso
   * em vez de pintar tudo de vermelho.
   */
  checagemComProblema: z.boolean(),
});
export type PainelDeServicos = z.infer<typeof painelDeServicos>;
