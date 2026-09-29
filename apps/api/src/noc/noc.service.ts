import { Injectable } from '@nestjs/common';
import type { EventoDoNoc, Mensagem } from '@updown/contracts';
import { ATOR_SISTEMA } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { EventosService } from '../eventos/eventos.service';

export type ResultadoDoNoc = 'aplicado' | 'repetido' | 'chamado_desconhecido' | 'chamado_fechado';

interface Aviso {
  customerId: string;
  canal: string;
  mensagem: Mensagem | null;
  status: string | null;
}

/**
 * O que o atendente fez no chat do NOC, aplicado ao chamado do app.
 *
 * Nada daqui volta para o NOC (`espelharNoNoc` fica de fora de propósito): a
 * mensagem já está lá, foi lá que ela nasceu.
 */
@Injectable()
export class NocService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly eventos: EventosService,
  ) {}

  async aplicar(evento: EventoDoNoc): Promise<ResultadoDoNoc> {
    let aviso: Aviso | null = null;

    const resultado = await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const chamado = await tx.ticket.findUnique({
        where: { id: evento.chamadoId },
        select: { id: true, status: true, customerId: true, channel: true, firstResponseAt: true },
      });
      if (!chamado) return 'chamado_desconhecido' as const;
      const nome = evento.atendente || 'Atendente';

      switch (evento.evento) {
        case 'mensagem.nova': {
          // O id do NOC vira o `client_msg_id`: o NOC repete o envio quando perde a
          // resposta, e a segunda vez precisa achar a primeira.
          const idNoApp = `noc:${evento.mensagemId}`;
          const jaExiste = await tx.message.findFirst({
            where: { ticketId: chamado.id, clientMsgId: idNoApp },
            select: { id: true },
          });
          if (jaExiste) return 'repetido' as const;
          if (chamado.status === 'fechado') return 'chamado_fechado' as const;

          const criada = await tx.message.create({
            data: {
              ticketId: chamado.id,
              senderKind: 'staff',
              kind: 'texto',
              body: evento.texto,
              clientMsgId: idNoApp,
              metadata: { origem: 'noc', atendente: nome },
            },
          });
          const status = await this.marcarEmAtendimento(tx, chamado);
          await auditar({
            action: 'message.send',
            entity: 'ticket',
            entityId: chamado.id,
            after: { mensagem: criada.id, origem: 'noc', atendente: nome, tem_texto: true, midias: 0 },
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
              texto: criada.body,
              midias: [],
              idNoApp,
              criadaEm: criada.createdAt.toISOString(),
              lidaEm: null,
            },
          };
          return 'aplicado' as const;
        }

        case 'conversa.assumida': {
          if (chamado.status === 'fechado') return 'chamado_fechado' as const;
          const criada = await this.escreverSistema(tx, chamado.id, `${nome} está cuidando do seu atendimento.`);
          const status = await this.marcarEmAtendimento(tx, chamado);
          await auditar({
            action: 'ticket.assign',
            entity: 'ticket',
            entityId: chamado.id,
            before: { status: chamado.status },
            after: { status: status ?? chamado.status, origem: 'noc', atendente: nome },
          });
          aviso = { customerId: chamado.customerId, canal: chamado.channel, status, mensagem: criada };
          return 'aplicado' as const;
        }

        case 'conversa.encerrada': {
          // Encerrar duas vezes não é erro: o NOC repete quando perde a resposta.
          if (chamado.status === 'fechado') return 'repetido' as const;
          const criada = await this.escreverSistema(tx, chamado.id, `Atendimento encerrado por ${nome}.`);
          await tx.ticket.update({
            where: { id: chamado.id },
            data: { status: 'fechado', closedAt: new Date() },
          });
          await auditar({
            action: 'ticket.close',
            entity: 'ticket',
            entityId: chamado.id,
            before: { status: chamado.status },
            after: { status: 'fechado', origem: 'noc', atendente: nome, conversa_por_email: false },
          });
          aviso = { customerId: chamado.customerId, canal: chamado.channel, status: 'fechado', mensagem: criada };
          return 'aplicado' as const;
        }
      }
    });

    // Depois do commit, como no resto do atendimento (ver EventosService).
    const a = aviso as Aviso | null;
    if (a) {
      if (a.mensagem) await this.eventos.mensagemNova(a.customerId, evento.chamadoId, a.mensagem, a.canal);
      if (a.status) await this.eventos.chamadoAtualizado(a.customerId, evento.chamadoId, a.status, a.canal);
    }
    return resultado;
  }

  /** Primeira resposta carimba o SLA, como a do console (MensagensService.enviar). */
  private async marcarEmAtendimento(
    tx: Tx,
    chamado: { id: string; status: string; firstResponseAt: Date | null },
  ): Promise<string | null> {
    if (chamado.status === 'em_atendimento' && chamado.firstResponseAt) return null;
    await tx.ticket.update({
      where: { id: chamado.id },
      data: {
        status: 'em_atendimento',
        ...(chamado.firstResponseAt ? {} : { firstResponseAt: new Date() }),
      },
    });
    return chamado.status === 'em_atendimento' ? null : 'em_atendimento';
  }

  private async escreverSistema(tx: Tx, chamadoId: string, texto: string): Promise<Mensagem> {
    const m = await tx.message.create({
      data: {
        ticketId: chamadoId,
        senderKind: 'system',
        kind: 'sistema',
        body: texto,
        metadata: { origem: 'noc' },
      },
    });
    return {
      id: m.id,
      chamadoId,
      tipo: 'sistema',
      remetente: 'system',
      remetenteNome: null,
      texto,
      midias: [],
      idNoApp: null,
      criadaEm: m.createdAt.toISOString(),
      lidaEm: null,
    };
  }
}
