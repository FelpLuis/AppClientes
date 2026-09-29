import { Injectable, Logger } from '@nestjs/common';
import type { SincronizacaoParaNoc } from '@updown/contracts';
import { decryptOptional } from '@updown/db';
import { ATOR_SISTEMA, comContexto } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { assinar, CABECALHO_ASSINATURA, CABECALHO_TIMESTAMP } from './assinatura';
import { nocLigado, setorNoNoc, type TarefaDeEspelho } from './espelho';

/**
 * Leva o chamado e as mensagens novas para o chat do NOC.
 *
 * Cada envio carrega o chamado inteiro, não só a mensagem: a fila roda 4 trabalhos
 * em paralelo e "mensagem nova" pode chegar ao NOC antes de "chamado aberto". Com o
 * chamado junto, o NOC cria a conversa em qualquer um dos dois. As mensagens têm id,
 * e o NOC descarta a que já tem — repetir o envio não duplica a conversa.
 *
 * Falha lança: o BullMQ tenta de novo com recuo (ver `OPCOES_POR_TOPICO` no relay).
 */
@Injectable()
export class NocWorker {
  private readonly logger = new Logger('noc');

  constructor(private readonly uow: UnidadeDeTrabalho) {}

  async espelhar(tarefa: TarefaDeEspelho, requestId: string): Promise<void> {
    const corpo = await comContexto(
      { requestId, ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null },
      () => this.montar(tarefa),
    );
    if (!corpo) {
      this.logger.warn({ chamado: tarefa.ticketId }, 'chamado sumiu antes do espelho no NOC');
      return;
    }
    await this.enviar(corpo);
  }

  private async montar(tarefa: TarefaDeEspelho): Promise<SincronizacaoParaNoc | null> {
    return this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const chamado = await tx.ticket.findUnique({
        where: { id: tarefa.ticketId },
        include: { customer: { select: { name: true, phoneEnc: true, ixcId: true } } },
      });
      if (!chamado) return null;

      const mensagens = tarefa.mensagemIds.length
        ? await tx.message.findMany({
            where: { ticketId: chamado.id, id: { in: tarefa.mensagemIds } },
            orderBy: { createdAt: 'asc' },
          })
        : [];
      const anexos = mensagens.length
        ? await tx.mediaObject.groupBy({
            by: ['messageId'],
            where: { messageId: { in: mensagens.map((m) => m.id) } },
            _count: { _all: true },
          })
        : [];
      const anexosPorMensagem = new Map(anexos.map((a) => [a.messageId, a._count._all]));

      const telefone = decryptOptional(chamado.customer.phoneEnc as Buffer | null);

      return {
        evento: 'chamado.sincronizar',
        chamado: {
          id: chamado.id,
          protocolo: chamado.protocol,
          canal: chamado.channel,
          setor: setorNoNoc(chamado.channel),
          assunto: chamado.subject,
          status: chamado.status,
          abertoEm: chamado.openedAt.toISOString(),
        },
        cliente: {
          nome: chamado.customer.name,
          telefone: telefone ? telefone.replace(/\D/g, '') || null : null,
          ixcId: chamado.customer.ixcId?.toString() ?? null,
        },
        mensagens: mensagens.map((m) => ({
          id: m.id,
          remetente: m.senderKind as SincronizacaoParaNoc['mensagens'][number]['remetente'],
          texto: m.body,
          anexos: anexosPorMensagem.get(m.id) ?? 0,
          criadaEm: m.createdAt.toISOString(),
        })),
      } satisfies SincronizacaoParaNoc;
    });
  }

  private async enviar(corpo: SincronizacaoParaNoc): Promise<void> {
    // A fila é de todas as instâncias. Se esta não tem o NOC configurado, falhar faz a
    // tentativa seguinte cair em outra; "concluir sem enviar" perderia a mensagem.
    if (!nocLigado()) throw new Error('NOC desligado nesta instância (NOC_URL/NOC_SEGREDO vazios)');
    const { NOC_URL, NOC_SEGREDO, NOC_TIMEOUT_MS } = config();
    const texto = JSON.stringify(corpo);
    const timestamp = Math.floor(Date.now() / 1000);

    const resposta = await fetch(`${NOC_URL}/api/updown-app/eventos`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [CABECALHO_TIMESTAMP]: String(timestamp),
        [CABECALHO_ASSINATURA]: assinar(NOC_SEGREDO, timestamp, texto),
      },
      body: texto,
      signal: AbortSignal.timeout(NOC_TIMEOUT_MS),
    });

    if (!resposta.ok) {
      // O corpo da resposta vai para o log, o nosso não: ele tem o texto da conversa.
      const detalhe = (await resposta.text().catch(() => '')).slice(0, 300);
      throw new Error(`NOC respondeu ${resposta.status}: ${detalhe}`);
    }
    this.logger.log(
      { chamado: corpo.chamado.id, mensagens: corpo.mensagens.length, status: corpo.chamado.status },
      'chamado espelhado no NOC',
    );
  }
}
