import { z } from 'zod';
import { MIMES_ACEITOS } from './midia';
import type { ConexaoAtualDoAparelho, DiagnosticoDoAparelho } from './velocidade';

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
    /** Total de anexos da mensagem, liberados ou não. */
    anexos: number;
    /**
     * Só os anexos já liberados pelo worker de mídia (varridos, sem EXIF). O NOC baixa
     * cada um em `GET /integracoes/noc/midia/:id`, assinando o id. Anexo liberado
     * depois reenvia a mensagem, agora com ele aqui.
     */
    midias?: Array<{ id: string; mime: string; tamanhoBytes: number }>;
    criadaEm: string;
  }>;
  /**
   * O que o app mediu do celular ao abrir o chamado (velocidade, Wi-Fi ou operadora,
   * localização). `null` até chegar — o teste leva uns 15 s depois da abertura — e
   * em chamado que não é de suporte. O NOC guarda o último que vier.
   */
  diagnostico?: DiagnosticoDoAparelho | null;
  /**
   * A leitura mais recente do celular (o app repete a cada 20 s com a conversa
   * aberta): conexão, local e, no Wi-Fi, velocidade. Vai ao NOC a cada leitura.
   */
  conexaoAtual?: ConexaoAtualDoAparelho | null;
}

/**
 * Arquivo que o atendente anexou no NOC (foto, áudio gravado, PDF...). Os bytes não
 * vêm no evento: o app baixa de `GET {NOC_URL}/api/updown-app/midia?chave=<chave>`,
 * assinando a `chave` no lugar do corpo (mesmo esquema de sempre), e passa o arquivo
 * pela mesma conferência de tipo de um upload do console antes de ele virar mídia.
 */
export const anexoDoNoc = z.object({
  chave: z
    .string()
    .max(200)
    .regex(/^staff\/\d+\/[0-9a-f-]{36}\.[a-z0-9]+$/),
  mime: z.enum(MIMES_ACEITOS as unknown as [string, ...string[]]),
  nome: z.string().trim().max(200).default(''),
});
export type AnexoDoNoc = z.infer<typeof anexoDoNoc>;

/** NOC → app. O que o atendente fez na tela do NOC. */
export const eventoDoNoc = z.discriminatedUnion('evento', [
  z.object({
    evento: z.literal('mensagem.nova'),
    chamadoId: z.string().uuid(),
    mensagemId: z.string().min(1).max(100),
    /** Vazio só quando a mensagem é só anexo (um áudio, por exemplo). */
    texto: z.string().trim().max(4096).default(''),
    anexos: z.array(anexoDoNoc).max(5).default([]),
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
]).superRefine((e, ctx) => {
  // Fora do z.object porque discriminatedUnion não aceita membro com refine.
  if (e.evento === 'mensagem.nova' && !e.texto && e.anexos.length === 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['texto'], message: 'Mensagem sem texto e sem anexo.' });
  }
});
export type EventoDoNoc = z.infer<typeof eventoDoNoc>;
