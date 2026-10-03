import { Injectable, Logger } from '@nestjs/common';
import { ATOR_SISTEMA, comContexto } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { opaLigado, type TarefaDoOpa } from './espelho';
import { nomeNoOpa, textoParaOpa } from './texto';
import { SessaoDoWebchat, type DadosLogin } from './webchat';

/** Mensagens já entregues ao Opa, por chamado: a repetição da fila não manda de novo. */
const chaveEnviadas = (ticketId: string) => `opa:enviadas:${ticketId}`;
const VALIDADE_ENVIADAS_S = 90 * 24 * 3600;

/**
 * Leva as mensagens do cliente ao Webchat do Opa, entrando como o visitante daquele
 * chamado. Um chamado = um visitante (`idWebPage`), para dois chamados do mesmo
 * cliente não caírem no mesmo atendimento lá.
 *
 * Abre o socket, manda, confirma e fecha. A resposta do atendente não depende deste
 * socket: ela volta pela rota `integracoes/opa/mensagens` (OpaService).
 *
 * Falha lança: a fila tenta de novo com recuo (ver `OPCOES_OPA` no relay).
 */
@Injectable()
export class OpaWorker {
  private readonly logger = new Logger('opa');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly redis: RedisService,
  ) {}

  async enviar(tarefa: TarefaDoOpa, requestId: string): Promise<void> {
    // A fila é de todas as instâncias: sem o Opa aqui, falhar faz outra tentar.
    if (!opaLigado()) throw new Error('Opa desligado nesta instância (OPA_* vazios)');
    await comContexto({ requestId, ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null }, () =>
      this.executar(tarefa),
    );
  }

  private async executar(tarefa: TarefaDoOpa): Promise<void> {
    const dados = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const chamado = await tx.ticket.findUnique({
        where: { id: tarefa.ticketId },
        select: {
          id: true,
          protocol: true,
          opaUser: true,
          customer: { select: { name: true } },
        },
      });
      if (!chamado) return null;
      const mensagens = tarefa.mensagemIds.length
        ? await tx.message.findMany({
            where: { ticketId: chamado.id, id: { in: tarefa.mensagemIds }, senderKind: 'customer' },
            select: { id: true, body: true },
            orderBy: { createdAt: 'asc' },
          })
        : [];
      const anexos = mensagens.length
        ? await tx.mediaObject.findMany({
            where: { messageId: { in: mensagens.map((m) => m.id) } },
            select: { messageId: true },
          })
        : [];
      return {
        chamado,
        mensagens: mensagens.map((m) => ({
          ...m,
          anexos: anexos.filter((a) => a.messageId === m.id).length,
        })),
      };
    });
    if (!dados) {
      this.logger.warn({ chamado: tarefa.ticketId }, 'chamado sumiu antes do envio ao Opa');
      return;
    }
    const { chamado } = dados;

    const jaEnviadas = new Set(await this.redis.cliente.smembers(chaveEnviadas(chamado.id)));
    const pendentes = dados.mensagens
      .map((m) => ({ id: m.id, texto: textoParaOpa(m.body, m.anexos) }))
      .filter((m) => m.texto && !jaEnviadas.has(m.id));
    // Encerrar um chamado que nunca chegou ao Opa: não há o que encerrar lá.
    if (pendentes.length === 0 && !(tarefa.encerrar && chamado.opaUser)) return;

    const { OPA_URL, OPA_WEBCHAT_CANAL, OPA_TIMEOUT_MS } = config();
    const login: DadosLogin = {
      idWebPage: `updown-app-${chamado.id}`,
      nomeUsuario: nomeNoOpa(chamado.customer.name, chamado.protocol),
    };
    const sessao = await SessaoDoWebchat.abrir(OPA_URL, OPA_WEBCHAT_CANAL, chamado.opaUser, OPA_TIMEOUT_MS);
    try {
      const opaUser = await sessao.identidade();
      if (opaUser && opaUser !== chamado.opaUser) {
        await this.gravar(chamado.id, { opaUser });
      }
      sessao.entrar(login);

      for (const m of pendentes) {
        const ok = await sessao.enviarTexto(m.texto, login, OPA_TIMEOUT_MS);
        // Grava a cada uma: se a terceira falhar, a nova tentativa não repete as duas.
        await this.redis.cliente
          .multi()
          .sadd(chaveEnviadas(chamado.id), m.id)
          .expire(chaveEnviadas(chamado.id), VALIDADE_ENVIADAS_S)
          .exec();
        await this.gravar(chamado.id, {
          opaAtendimentoId: ok.atendimentoId,
          ...(ok.contatoId ? { opaContatoId: ok.contatoId } : {}),
        });
      }

      if (tarefa.encerrar) {
        const encerrou = await sessao.encerrar(5000);
        this.logger.log({ chamado: chamado.id, encerrou }, 'encerramento enviado ao Opa');
      }
    } finally {
      sessao.fechar();
    }
    if (pendentes.length) {
      this.logger.log({ chamado: chamado.id, mensagens: pendentes.length }, 'mensagens entregues ao Opa');
    }
  }

  private async gravar(
    ticketId: string,
    dados: { opaUser?: string; opaContatoId?: string; opaAtendimentoId?: string },
  ): Promise<void> {
    await this.uow.executar(ATOR_SISTEMA, (tx) => tx.ticket.update({ where: { id: ticketId }, data: dados }));
  }
}
