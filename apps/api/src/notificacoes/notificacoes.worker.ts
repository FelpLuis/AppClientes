import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ATOR_SISTEMA, comContexto } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import {
  avisoDeCampanha,
  avisoDeMensagem,
  pushLigado,
  type TarefaDeAvisoDeCampanha,
  type TarefaDeAvisoDeMensagem,
} from './avisos';
import { ClienteFcm, lerCredencial } from './fcm';

/** A imagem do aviso é baixada pelo celular quando ele recebe — pode ser dias depois. */
const SEGUNDOS_DA_IMAGEM = 3 * 86400;

/**
 * Leva ao celular o aviso que o outbox enfileirou (ver `avisos.ts`).
 *
 * Falha lança e o BullMQ tenta de novo (ver `OPCOES_PUSH` no relay).
 */
@Injectable()
export class NotificacoesWorker implements OnModuleInit {
  private readonly logger = new Logger('push');
  private fcm?: ClienteFcm;

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  onModuleInit(): void {
    if (!pushLigado()) {
      this.logger.warn('FCM_CREDENCIAL vazio: sem aviso no celular com o app fechado');
      return;
    }
    this.fcm = new ClienteFcm(lerCredencial(config().FCM_CREDENCIAL), config().FCM_TIMEOUT_MS);
    this.logger.log('aviso no celular (FCM) ligado');
  }

  /** Para o teste trocar o cliente do FCM por um de mentira. */
  usarCliente(cliente: ClienteFcm): void {
    this.fcm = cliente;
  }

  private cliente(): ClienteFcm {
    // A fila é de todas as instâncias. Falhar deixa a tentativa seguinte cair numa que
    // tem a credencial; "concluir sem enviar" perderia o aviso.
    if (!this.fcm) throw new Error('FCM desligado nesta instância (FCM_CREDENCIAL vazio)');
    return this.fcm;
  }

  async mensagem(tarefa: TarefaDeAvisoDeMensagem, requestId: string): Promise<void> {
    await comContexto({ requestId, ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null }, async () => {
      const fcm = this.cliente();
      const dados = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
        const m = await tx.message.findFirst({
          where: { id: tarefa.mensagemId, ticketId: tarefa.ticketId },
          select: { id: true, body: true, metadata: true, readAt: true },
        });
        // Já lida: o cliente estava com a conversa aberta e viu a resposta chegar.
        if (!m || m.readAt) return null;
        const chamado = await tx.ticket.findUnique({
          where: { id: tarefa.ticketId },
          select: { customerId: true, protocol: true },
        });
        if (!chamado) return null;
        const anexos = await tx.mediaObject.count({ where: { messageId: m.id } });
        // Só aparelho com sessão viva: quem saiu do app, trocou a senha em outro celular
        // ou teve a sessão derrubada não recebe a conversa na tela de bloqueio.
        const aparelhos = await tx.appInstall.findMany({
          where: {
            customerId: chamado.customerId,
            revokedAt: null,
            pushToken: { not: null },
            authSessions: { some: { revokedAt: null, expiresAt: { gt: new Date() } } },
          },
          select: { id: true, pushToken: true },
        });
        return { m, chamado, anexos, aparelhos };
      });
      if (!dados || dados.aparelhos.length === 0) return;

      let enviados = 0;
      let ultimaFalha: unknown = null;
      const invalidos: string[] = [];
      for (const aparelho of dados.aparelhos) {
        try {
          const r = await fcm.enviar(
            avisoDeMensagem({
              token: aparelho.pushToken!,
              chamadoId: tarefa.ticketId,
              protocolo: dados.chamado.protocol,
              remetenteNome: nomeDoAtendente(dados.m.metadata),
              texto: dados.m.body,
              anexos: dados.anexos,
            }),
          );
          if (r === 'enviado') enviados += 1;
          else invalidos.push(aparelho.id);
        } catch (erro) {
          ultimaFalha = erro;
        }
      }

      if (invalidos.length > 0) {
        await this.uow.executar(ATOR_SISTEMA, (tx) =>
          tx.appInstall.updateMany({ where: { id: { in: invalidos } }, data: { pushToken: null } }),
        );
      }
      this.logger.log(
        { chamado: tarefa.ticketId, enviados, invalidos: invalidos.length, falhas: ultimaFalha ? 1 : 0 },
        'aviso de mensagem',
      );
      // Tenta de novo só se nenhum celular recebeu: repetir quando um já recebeu faria
      // esse tocar duas vezes pela mesma mensagem.
      if (enviados === 0 && ultimaFalha) throw ultimaFalha;
    });
  }

  async campanha(tarefa: TarefaDeAvisoDeCampanha, requestId: string): Promise<void> {
    await comContexto({ requestId, ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null }, async () => {
      const fcm = this.cliente();
      const agora = new Date();

      // Reserva ANTES de enviar: dois trabalhos da mesma campanha (horário mudado,
      // publicada de novo) disputam esta linha, e só um passa.
      const c = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
        const r = await tx.campaign.updateMany({
          where: {
            id: tarefa.campanhaId,
            notifiedAt: null,
            deletedAt: null,
            publishedAt: { not: null },
            startsAt: { lte: agora },
            OR: [{ endsAt: null }, { endsAt: { gt: agora } }],
          },
          data: { notifiedAt: agora },
        });
        if (r.count === 0) return null;
        return tx.campaign.findUniqueOrThrow({ where: { id: tarefa.campanhaId } });
      });
      if (!c) {
        this.logger.log({ campanha: tarefa.campanhaId }, 'campanha fora do ar ou já avisada; aviso descartado');
        return;
      }

      const imagemUrl = c.imageKey
        ? await this.armazenamento.urlParaLerPor(c.imageKey, SEGUNDOS_DA_IMAGEM).catch(() => null)
        : null;
      try {
        await fcm.enviar(
          avisoDeCampanha(
            { id: c.id, tipo: c.kind, titulo: c.title, subtitulo: c.subtitle, imagemUrl, endsAt: c.endsAt },
            agora,
          ),
        );
      } catch (erro) {
        // Devolve a reserva para a próxima tentativa poder enviar.
        await this.uow.executar(ATOR_SISTEMA, (tx) =>
          tx.campaign.updateMany({ where: { id: c.id, notifiedAt: agora }, data: { notifiedAt: null } }),
        );
        throw erro;
      }

      await this.uow.executar(ATOR_SISTEMA, async (_tx, auditar) => {
        await auditar({
          action: 'campaign.notify',
          entity: 'campaign',
          entityId: c.id,
          after: { titulo: c.title, topico: 'campanhas' },
        });
      });
      this.logger.log({ campanha: c.id }, 'aviso de campanha enviado');
    });
  }
}

/** Resposta que veio do chat do NOC traz o nome de quem respondeu (NocService). */
function nomeDoAtendente(metadata: unknown): string | null {
  if (typeof metadata !== 'object' || metadata === null) return null;
  const { atendente } = metadata as { atendente?: unknown };
  return typeof atendente === 'string' && atendente ? atendente : null;
}
