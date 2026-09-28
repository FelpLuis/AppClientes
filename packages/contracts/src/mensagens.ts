import { z } from 'zod';
import { tipoMensagem, tipoRemetente } from './enums';

export const enviarMensagem = z
  .object({
    texto: z.string().trim().min(1).max(4000).optional(),
    midiaIds: z.array(z.string().uuid()).max(10).default([]),
    /**
     * Id gerado pelo app. Permite o envio otimista: a mensagem aparece na tela antes
     * da resposta do servidor e e reconciliada quando ela chega, sem duplicar.
     */
    idNoApp: z.string().min(8).max(64).optional(),
  })
  .refine((v) => Boolean(v.texto) || v.midiaIds.length > 0, {
    message: 'Escreva algo ou anexe um arquivo.',
  });
export type EnviarMensagem = z.infer<typeof enviarMensagem>;

export const midiaDaMensagem = z.object({
  id: z.string().uuid(),
  mime: z.string(),
  tamanhoBytes: z.number().int().positive(),
  /** URL assinada de 60 s. Nenhum bucket e publico (§6.4). */
  url: z.string().url().nullable(),
  urlMiniatura: z.string().url().nullable(),
  liberada: z.boolean(),
});
export type MidiaDaMensagem = z.infer<typeof midiaDaMensagem>;

export const mensagem = z.object({
  id: z.string().uuid(),
  chamadoId: z.string().uuid(),
  tipo: tipoMensagem,
  remetente: tipoRemetente,
  remetenteNome: z.string().nullable(),
  texto: z.string().nullable(),
  midias: z.array(midiaDaMensagem).default([]),
  idNoApp: z.string().nullable(),
  criadaEm: z.string().datetime(),
  lidaEm: z.string().datetime().nullable(),
});
export type Mensagem = z.infer<typeof mensagem>;

export const consultaMensagens = z.object({
  limite: z.coerce.number().int().min(1).max(100).default(50),
  /** Cursor = `criadaEm` da mais antiga ja recebida. Pagina para tras no tempo. */
  antesDe: z.string().datetime().optional(),
  /** Usado na reconexao: traz tudo o que chegou depois deste instante. */
  desde: z.string().datetime().optional(),
});
export type ConsultaMensagens = z.infer<typeof consultaMensagens>;

/** Eventos que trafegam no WebSocket. Mesmo vocabulario no servidor e no app. */
export const eventoWs = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('mensagem.nova'), chamadoId: z.string().uuid(), mensagem }),
  z.object({
    tipo: z.literal('mensagem.lida'),
    chamadoId: z.string().uuid(),
    mensagemIds: z.array(z.string().uuid()),
    lidaEm: z.string().datetime(),
  }),
  z.object({
    tipo: z.literal('digitando'),
    chamadoId: z.string().uuid(),
    quem: tipoRemetente,
    ativo: z.boolean(),
  }),
  z.object({
    tipo: z.literal('presenca'),
    chamadoId: z.string().uuid(),
    quem: tipoRemetente,
    online: z.boolean(),
  }),
  z.object({
    tipo: z.literal('chamado.atualizado'),
    chamadoId: z.string().uuid(),
    status: z.string(),
  }),
]);
export type EventoWs = z.infer<typeof eventoWs>;

/** Comandos que o app envia pelo socket. */
export const comandoWs = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('assinar'), chamadoId: z.string().uuid() }),
  z.object({ tipo: z.literal('desassinar'), chamadoId: z.string().uuid() }),
  z.object({ tipo: z.literal('digitando'), chamadoId: z.string().uuid(), ativo: z.boolean() }),
  z.object({
    tipo: z.literal('ler'),
    chamadoId: z.string().uuid(),
    mensagemIds: z.array(z.string().uuid()).min(1).max(200),
  }),
  z.object({ tipo: z.literal('ping') }),
]);
export type ComandoWs = z.infer<typeof comandoWs>;

/**
 * Envelope publicado no Redis pela API e consumido pelo ws-gw.
 *
 * O destinatario viaja JUNTO com o evento para que o gateway decida a entrega sem
 * consultar o banco: a autorizacao acompanha a mensagem. Sem isso o ws-gw precisaria
 * de acesso ao Postgres so para responder "de quem e este chamado?", e um bug de
 * roteamento entregaria conversa de um cliente para outro.
 */
export const envelopeDeEvento = z.object({
  para: z.object({
    customerId: z.string().uuid().nullable(),
    atendentes: z.boolean(),
    /**
     * Departamento do chamado (`tickets.channel`). E por ele que o ws-gw decide qual
     * atendente recebe: o de suporte nao recebe a conversa do financeiro pelo socket,
     * pelo mesmo motivo que nao a recebe pela fila (§6.2). Ausente em evento que nasce
     * no proprio socket (digitando, presenca) — esses so vao a quem abriu a conversa.
     */
    canal: z.string().nullable().optional(),
  }),
  evento: eventoWs,
});
export type EnvelopeDeEvento = z.infer<typeof envelopeDeEvento>;

export const CANAL_EVENTOS = 'updown:eventos';

export const marcarComoLidas = z.object({
  mensagemIds: z.array(z.string().uuid()).min(1).max(200),
});
export type MarcarComoLidas = z.infer<typeof marcarComoLidas>;
