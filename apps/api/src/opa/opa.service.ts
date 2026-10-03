import { Injectable } from '@nestjs/common';
import type { Mensagem } from '@updown/contracts';
import { z } from 'zod';
import { ATOR_SISTEMA } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { EventosService } from '../eventos/eventos.service';
import { espelharNoNoc } from '../noc/espelho';
import { avisarNoCelular } from '../notificacoes/avisos';
import { textoDoOpa } from './texto';

/**
 * O que o Opa manda à "API de envio de mensagens" (Webchat → Integrar aplicativo
 * próprio). Formato conferido em 03/10/2026 com as chamadas reais; o Opa manda bem
 * mais campos (o contato inteiro), e só estes interessam. `passthrough` para um campo
 * novo do lado de lá não virar 400.
 */
const id = z.string().min(1).max(64);
export const chamadaDoOpa = z
  .object({
    customerService: z
      .object({
        _id: id,
        protocolo: z.string().max(64).nullish(),
        id_user: z.object({ _id: id }).passthrough().nullish(),
      })
      .passthrough(),
    message: z
      .object({
        _id: id,
        mensagem: z.string().max(20_000).nullish(),
        tipo: z.string().max(40).nullish(),
        id_atend: z.object({ nome: z.string().max(200).nullish() }).passthrough().nullish(),
        visivelParaContato: z.boolean().nullish(),
      })
      .passthrough(),
  })
  .passthrough();
export type ChamadaDoOpa = z.infer<typeof chamadaDoOpa>;

export type ResultadoDoOpa = 'aplicado' | 'repetido' | 'ignorado' | 'chamado_fechado';

interface Aviso {
  customerId: string;
  canal: string;
  mensagem: Mensagem;
  status: string | null;
}

/**
 * Resposta do atendente do Opa, aplicada ao chamado do app.
 *
 * O canal do Webchat é o mesmo do site: chega aqui também o que os atendentes mandam
 * para quem não é do app. Isso é `ignorado` — não guardamos nada, nem em log.
 *
 * Vai também ao chat do NOC (decisão de 03/10: "Opa e NOC juntos"), para quem atende
 * por lá ver a conversa inteira. Não volta ao Opa: foi lá que nasceu.
 */
@Injectable()
export class OpaService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly eventos: EventosService,
  ) {}

  async aplicar(chamada: ChamadaDoOpa): Promise<ResultadoDoOpa> {
    const { customerService: atendimento, message: msg } = chamada;
    // Só mensagem de atendente ou robô e visível ao cliente. Nota interna fica lá.
    if (!msg.id_atend || msg.visivelParaContato === false) return 'ignorado';
    const contatoId = atendimento.id_user?._id ?? null;

    let aviso: Aviso | null = null;
    const resultado = await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const chamado = await tx.ticket.findFirst({
        where: {
          OR: [
            ...(contatoId ? [{ opaContatoId: contatoId }] : []),
            { opaAtendimentoId: atendimento._id },
          ],
        },
        orderBy: { openedAt: 'desc' },
        select: {
          id: true,
          status: true,
          customerId: true,
          channel: true,
          firstResponseAt: true,
          opaAtendimentoId: true,
        },
      });
      if (!chamado) return 'ignorado' as const;

      const idNoApp = `opa:${msg._id}`;
      const jaExiste = await tx.message.findFirst({
        where: { ticketId: chamado.id, clientMsgId: idNoApp },
        select: { id: true },
      });
      if (jaExiste) return 'repetido' as const;
      if (chamado.status === 'fechado') return 'chamado_fechado' as const;

      const nome = msg.id_atend?.nome?.trim() || 'Atendente';
      const texto =
        textoDoOpa(msg.mensagem) ||
        (msg.tipo && msg.tipo !== 'texto'
          ? 'O atendente enviou um conteúdo que o app ainda não mostra. Peça para ele escrever aqui.'
          : '');
      if (!texto) return 'ignorado' as const;

      const criada = await tx.message.create({
        data: {
          ticketId: chamado.id,
          senderKind: 'staff',
          kind: 'texto',
          body: texto,
          clientMsgId: idNoApp,
          metadata: { origem: 'opa', atendente: nome, protocolo_opa: atendimento.protocolo ?? null },
        },
      });
      await avisarNoCelular(tx, { ticketId: chamado.id, mensagemId: criada.id });
      await espelharNoNoc(tx, { ticketId: chamado.id, mensagemIds: [criada.id] });

      let status: string | null = null;
      if (chamado.status !== 'em_atendimento' || !chamado.firstResponseAt) {
        await tx.ticket.update({
          where: { id: chamado.id },
          data: {
            status: 'em_atendimento',
            ...(chamado.firstResponseAt ? {} : { firstResponseAt: new Date() }),
          },
        });
        status = chamado.status === 'em_atendimento' ? null : 'em_atendimento';
      }
      // O Opa abre atendimento novo quando o anterior foi encerrado lá.
      if (chamado.opaAtendimentoId !== atendimento._id) {
        await tx.ticket.update({ where: { id: chamado.id }, data: { opaAtendimentoId: atendimento._id } });
      }

      await auditar({
        action: 'message.send',
        entity: 'ticket',
        entityId: chamado.id,
        after: { mensagem: criada.id, origem: 'opa', atendente: nome, tem_texto: true, midias: 0 },
      });

      aviso = {
        customerId: chamado.customerId,
        canal: chamado.channel,
        status,
        mensagem: {
          id: criada.id,
          chamadoId: chamado.id,
          tipo: 'texto',
          remetente: 'staff',
          remetenteNome: nome,
          texto,
          midias: [],
          idNoApp,
          criadaEm: criada.createdAt.toISOString(),
          lidaEm: null,
        },
      };
      return 'aplicado' as const;
    });

    // Depois do commit, como no resto do atendimento (ver EventosService).
    const a = aviso as Aviso | null;
    if (a) {
      await this.eventos.mensagemNova(a.customerId, a.mensagem.chamadoId, a.mensagem, a.canal);
      if (a.status) await this.eventos.chamadoAtualizado(a.customerId, a.mensagem.chamadoId, a.status, a.canal);
    }
    return resultado;
  }
}
