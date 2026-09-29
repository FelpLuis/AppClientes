import { z } from 'zod';

/**
 * Ponte com o chat do NOC (`whatsapp.html` do sistema do NOC).
 *
 * O NOC já tem uma caixa única de atendimento (WhatsApp, Opa!Suite, app antigo). Os
 * chamados deste app entram lá como mais um canal, `updown_app`: o atendente pega da
 * fila do setor, responde e encerra na mesma tela onde já atende o WhatsApp.
 *
 * Os dois lados assinam o corpo com HMAC-SHA256 do segredo compartilhado:
 *   X-UpDown-Timestamp: <segundos desde 1970>
 *   X-UpDown-Assinatura: sha256=<hex de HMAC(segredo, "<timestamp>.<corpo cru>")>
 */

/** App → NOC. Um evento só: "este é o chamado agora, e estas as mensagens novas". */
export interface SincronizacaoParaNoc {
  evento: 'chamado.sincronizar';
  chamado: {
    id: string;
    protocolo: string;
    canal: string;
    /** Código do setor no NOC. Desconhecido lá, a conversa cai na fila de roteamento. */
    setor: string | null;
    assunto: string | null;
    status: string;
    abertoEm: string;
  };
  cliente: {
    nome: string;
    /** Só dígitos. Nunca o documento: o NOC acha o cadastro pelo `ixcId`. */
    telefone: string | null;
    ixcId: string | null;
  };
  mensagens: Array<{
    id: string;
    remetente: 'customer' | 'staff' | 'ai' | 'system';
    texto: string | null;
    anexos: number;
    criadaEm: string;
  }>;
}

/** NOC → app. O que o atendente fez na tela do NOC. */
export const eventoDoNoc = z.discriminatedUnion('evento', [
  z.object({
    evento: z.literal('mensagem.nova'),
    chamadoId: z.string().uuid(),
    mensagemId: z.string().min(1).max(100),
    texto: z.string().trim().min(1).max(4096),
    atendente: z.string().trim().max(200).default(''),
  }),
  z.object({
    evento: z.literal('conversa.assumida'),
    chamadoId: z.string().uuid(),
    atendente: z.string().trim().max(200).default(''),
  }),
  z.object({
    evento: z.literal('conversa.encerrada'),
    chamadoId: z.string().uuid(),
    atendente: z.string().trim().max(200).default(''),
  }),
]);
export type EventoDoNoc = z.infer<typeof eventoDoNoc>;
