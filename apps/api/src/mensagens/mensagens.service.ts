import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ConsultaMensagens, EnviarMensagem, Mensagem, MidiaDaMensagem } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { EventosService } from '../eventos/eventos.service';
import { MidiaService } from '../midia/midia.service';

@Injectable()
export class MensagensService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly eventos: EventosService,
    private readonly midia: MidiaService,
  ) {}

  async enviar(ator: Ator, chamadoId: string, dados: EnviarMensagem): Promise<Mensagem> {
    let donoDoChamado: string | null = null;

    const mensagem = await this.uow.executar(ator, async (tx, auditar) => {
      // Sem contexto de RLS correto, este findFirst ja devolve vazio — a barreira do
      // banco vem antes da checagem da aplicacao, nao depois.
      const chamado = await tx.ticket.findFirst({
        where: { id: chamadoId },
        select: { id: true, status: true, customerId: true, firstResponseAt: true },
      });
      if (!chamado) throw new NotFoundException({ mensagem: 'Chamado nao encontrado.' });
      donoDoChamado = chamado.customerId;
      if (chamado.status === 'fechado') {
        throw new BadRequestException({
          mensagem: 'Este chamado ja foi encerrado. Abra um novo para continuar.',
        });
      }

      // Idempotencia do envio otimista: se o app reenviou porque perdeu a resposta,
      // devolvemos a mensagem que ja existe em vez de duplicar na conversa.
      if (dados.idNoApp) {
        const jaExiste = await tx.message.findFirst({
          where: { ticketId: chamadoId, clientMsgId: dados.idNoApp },
        });
        if (jaExiste) return this.paraMensagem(jaExiste, []);
      }

      const midias = await this.midia.reservarParaMensagem(tx, ator, dados.midiaIds);

      const criada = await tx.message.create({
        data: {
          ticketId: chamadoId,
          senderKind: ator.kind === 'staff' ? 'staff' : 'customer',
          senderId: ator.id,
          kind: midias.length > 0 ? 'midia' : 'texto',
          body: dados.texto ?? null,
          clientMsgId: dados.idNoApp ?? null,
        },
      });

      await tx.mediaObject.updateMany({
        where: { id: { in: midias.map((m) => m.id) } },
        data: { messageId: criada.id },
      });

      // Primeira resposta do atendente carimba o SLA. So a primeira: depois disso a
      // metrica ja foi decidida e reescrever mascararia atraso.
      if (ator.kind === 'staff' && !chamado.firstResponseAt) {
        await tx.ticket.update({
          where: { id: chamadoId },
          data: { firstResponseAt: new Date(), status: 'em_atendimento' },
        });
      }

      await auditar({
        action: 'message.send',
        entity: 'ticket',
        entityId: chamadoId,
        after: {
          mensagem: criada.id,
          // Nao gravamos o texto: a auditoria prova que houve mensagem, nao repete
          // o conteudo da conversa em outra tabela.
          tem_texto: Boolean(dados.texto),
          midias: midias.length,
        },
      });

      return this.paraMensagem(criada, await this.midia.paraResposta(midias));
    });

    // Publicacao FORA da transacao: se publicasse dentro e a transacao desse rollback,
    // o app teria recebido uma mensagem que nao existe no banco.
    await this.eventos.mensagemNova(donoDoChamado, chamadoId, mensagem);
    return mensagem;
  }

  /**
   * Historico da conversa.
   *
   * `desde` e o caminho da reconexao: o app guarda o instante da ultima mensagem que
   * recebeu e pede tudo o que veio depois. Sem esse cursor, quem perde a rede no metro
   * volta com buraco na conversa e nao tem como saber.
   */
  async listar(ator: Ator, chamadoId: string, consulta: ConsultaMensagens): Promise<Mensagem[]> {
    return this.uow.executar(ator, async (tx) => {
      const chamado = await tx.ticket.findFirst({ where: { id: chamadoId }, select: { id: true } });
      if (!chamado) throw new NotFoundException({ mensagem: 'Chamado nao encontrado.' });

      const mensagens = await tx.message.findMany({
        where: {
          ticketId: chamadoId,
          ...(consulta.antesDe ? { createdAt: { lt: new Date(consulta.antesDe) } } : {}),
          ...(consulta.desde ? { createdAt: { gt: new Date(consulta.desde) } } : {}),
        },
        orderBy: { createdAt: consulta.desde ? 'asc' : 'desc' },
        take: consulta.limite,
      });

      const ordenadas = consulta.desde ? mensagens : mensagens.reverse();
      const midias = await this.midia.porMensagem(
        tx,
        ordenadas.map((m) => m.id),
      );

      return ordenadas.map((m) => this.paraMensagem(m, midias.get(m.id) ?? []));
    });
  }

  /** Marca como lidas e avisa o outro lado. So mensagens do interlocutor. */
  async marcarLidas(ator: Ator, chamadoId: string, mensagemIds: string[]): Promise<number> {
    const lidaEm = new Date();
    let dono: string | null = null;

    const quantidade = await this.uow.executar(ator, async (tx) => {
      const chamado = await tx.ticket.findFirst({
        where: { id: chamadoId },
        select: { id: true, customerId: true },
      });
      if (!chamado) throw new NotFoundException({ mensagem: 'Chamado nao encontrado.' });
      dono = chamado.customerId;

      const r = await tx.message.updateMany({
        where: {
          ticketId: chamadoId,
          id: { in: mensagemIds },
          readAt: null,
          // Ninguem "le" a propria mensagem: isso faria a confirmacao de leitura mentir.
          senderKind: ator.kind === 'staff' ? { not: 'staff' } : { not: 'customer' },
        },
        data: { readAt: lidaEm },
      });
      return r.count;
    });

    if (quantidade > 0) {
      await this.eventos.mensagensLidas(dono, chamadoId, mensagemIds, lidaEm);
    }
    return quantidade;
  }

  private paraMensagem(
    m: {
      id: string;
      ticketId: string;
      kind: string;
      senderKind: string;
      body: string | null;
      clientMsgId: string | null;
      createdAt: Date;
      readAt: Date | null;
    },
    midias: MidiaDaMensagem[],
  ): Mensagem {
    return {
      id: m.id,
      chamadoId: m.ticketId,
      tipo: m.kind as Mensagem['tipo'],
      remetente: m.senderKind as Mensagem['remetente'],
      remetenteNome: null,
      texto: m.body,
      midias,
      idNoApp: m.clientMsgId,
      criadaEm: m.createdAt.toISOString(),
      lidaEm: m.readAt?.toISOString() ?? null,
    };
  }
}
