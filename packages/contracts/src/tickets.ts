import { z } from 'zod';
import { canalAtendimento, statusTicket, subtipoSac } from './enums';

export const PROTOCOLO = /^\d{8}-\d{6}$/;

export const abrirChamado = z
  .object({
    canal: canalAtendimento,
    assunto: z.string().trim().min(3).max(120).optional(),
    subtipo: subtipoSac.optional(),
    /** Obrigatorio em `cancelamento`: o fluxo de retencao registra o motivo ANTES de abrir. */
    motivoCancelamento: z.string().trim().min(10).max(500).optional(),
    contratoId: z.string().uuid().optional(),
    primeiraMensagem: z.string().trim().min(1).max(4000).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.canal === 'cancelamento' && !v.motivoCancelamento) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['motivoCancelamento'],
        message: 'Conte o que motivou o pedido antes de seguir.',
      });
    }
    if (v.canal === 'sac' && !v.subtipo) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['subtipo'],
        message: 'Escolha entre elogio, sugestao ou insatisfacao.',
      });
    }
  });
export type AbrirChamado = z.infer<typeof abrirChamado>;

export const chamado = z.object({
  id: z.string().uuid(),
  protocolo: z.string().regex(PROTOCOLO),
  canal: canalAtendimento,
  subtipo: z.string().nullable(),
  assunto: z.string().nullable(),
  status: statusTicket,
  prioridade: z.number().int().min(1).max(5),
  abertoEm: z.string().datetime(),
  fechadoEm: z.string().datetime().nullable(),
  slaVenceEm: z.string().datetime().nullable(),
  naoLidas: z.number().int().nonnegative(),
  ultimaMensagem: z.string().nullable(),
});
export type Chamado = z.infer<typeof chamado>;

/** Item da fila do atendente. Traz o cliente; o documento vai SEMPRE mascarado. */
export const itemDaFila = chamado.extend({
  cliente: z.object({
    id: z.string().uuid(),
    nome: z.string(),
    documentoMascarado: z.string(),
    ehEmpresa: z.boolean(),
    inadimplente: z.boolean(),
  }),
  esperandoHaSegundos: z.number().int().nonnegative(),
  slaEstourado: z.boolean(),
});
export type ItemDaFila = z.infer<typeof itemDaFila>;

export const fecharChamado = z.object({
  /** §13.4: ao fechar, o app oferece "receber esta conversa por e-mail". */
  enviarConversaPorEmail: z.boolean().default(false),
  notaDeEncerramento: z.string().trim().max(500).optional(),
});
export type FecharChamado = z.infer<typeof fecharChamado>;

export const consultaChamados = z.object({
  status: statusTicket.optional(),
  canal: canalAtendimento.optional(),
  limite: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().uuid().optional(),
});
export type ConsultaChamados = z.infer<typeof consultaChamados>;

export const consultaFila = z.object({
  canal: canalAtendimento.optional(),
  apenasMeus: z.coerce.boolean().default(false),
  limite: z.coerce.number().int().min(1).max(100).default(50),
});
export type ConsultaFila = z.infer<typeof consultaFila>;
