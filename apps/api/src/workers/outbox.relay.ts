import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Queue, Worker, type Job } from 'bullmq';
import { config } from '../config/config';
import { PrismaService } from '../comum/prisma.service';
import { nocLigado, TOPICO_ESPELHO_NOC, type TarefaDeEspelho } from '../noc/espelho';
import { NocWorker } from '../noc/noc.worker';
import { opaLigado, TOPICO_ENVIO_OPA, type TarefaDoOpa } from '../opa/espelho';
import { OpaWorker } from '../opa/opa.worker';
import {
  TOPICO_PUSH_CAMPANHA,
  TOPICO_PUSH_MENSAGEM,
  type TarefaDeAvisoDeCampanha,
  type TarefaDeAvisoDeMensagem,
} from '../notificacoes/avisos';
import { NotificacoesWorker } from '../notificacoes/notificacoes.worker';
import { AparelhoWorker, type TarefaDeAparelho } from './aparelho.worker';
import { ConversaWorker } from './conversa.worker';
import { MidiaWorker, type TarefaDeMidia } from './midia.worker';

// BullMQ recusa ':' no nome da fila (ele ja usa ':' para montar as chaves do Redis).
const FILA = 'updown-trabalhos';
const INTERVALO_MS = 500;
const LOTE = 20;
const MAX_TENTATIVAS = 5;

/**
 * O espelho no chat do NOC tem fila própria, consumida só pela instância que tem o NOC
 * configurado. Na fila comum, uma instância sem NOC_URL (a de desenvolvimento de outra
 * pessoa, por exemplo) pegava o trabalho, falhava e gastava as tentativas.
 *
 * Com nova tentativa, porque repetir é inofensivo (o NOC descarta mensagem que já tem) e
 * o NOC pode estar reiniciando. Os trabalhos da fila comum NÃO repetem: reiniciar o
 * roteador duas vezes sozinho derrubaria a conexão do cliente duas vezes.
 */
const FILA_NOC = 'updown-noc';
const OPCOES_NOC = { attempts: 8, backoff: { type: 'exponential' as const, delay: 2000 } };

/**
 * Webchat do Opa: fila própria pelo mesmo motivo da do NOC, e com um trabalho por vez —
 * duas mensagens do mesmo chamado em paralelo podiam chegar lá fora de ordem. Repetir
 * é inofensivo: o worker anota no Redis o que o Opa já confirmou.
 */
const FILA_OPA = 'updown-opa';
const OPCOES_OPA = { attempts: 8, backoff: { type: 'exponential' as const, delay: 3000 } };

/**
 * O aviso no celular também repete: o Google responde 503 de vez em quando, e o worker
 * só lança quando nenhum aparelho recebeu (ver `NotificacoesWorker`).
 */
const OPCOES_PUSH = { attempts: 5, backoff: { type: 'exponential' as const, delay: 5000 } };
const TOPICOS_PUSH = new Set([TOPICO_PUSH_MENSAGEM, TOPICO_PUSH_CAMPANHA]);

interface LinhaDoOutbox {
  id: string;
  topic: string;
  payload: unknown;
  attempts: number;
}

/**
 * Relay do outbox transacional (invariante 4).
 *
 * O caso de uso grava em `outbox` na mesma transacao do negocio; este relay le e
 * publica na fila. E o que garante "ou aconteceu e foi enfileirado, ou nao aconteceu":
 * publicar direto na fila dentro do request permitiria a transacao dar rollback com o
 * trabalho ja na fila — o cliente veria erro e o robo mexeria no roteador mesmo assim.
 *
 * `FOR UPDATE SKIP LOCKED` deixa varias instancias da API rodarem o relay ao mesmo
 * tempo sem processar a mesma linha duas vezes.
 *
 * Em producao o Worker roda em processo separado; aqui, no mesmo, para a demo subir
 * com um comando so.
 */
@Injectable()
export class OutboxRelay implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('outbox');
  private fila?: Queue;
  private trabalhador?: Worker;
  private filaNoc?: Queue;
  private trabalhadorNoc?: Worker;
  private filaOpa?: Queue;
  private trabalhadorOpa?: Worker;
  private timer?: NodeJS.Timeout;
  private rodando = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly midia: MidiaWorker,
    private readonly conversa: ConversaWorker,
    private readonly aparelho: AparelhoWorker,
    private readonly noc: NocWorker,
    private readonly opa: OpaWorker,
    private readonly push: NotificacoesWorker,
  ) {}

  onModuleInit(): void {
    const conexao = { url: config().REDIS_URL };
    this.fila = new Queue(FILA, { connection: conexao });
    this.trabalhador = new Worker(FILA, (job) => this.executar(job), {
      connection: conexao,
      concurrency: 4,
    });
    this.trabalhador.on('failed', (job, erro) =>
      this.logger.error({ job: job?.name, erro: erro.message }, 'trabalho falhou'),
    );
    // A fila existe em toda instância (qualquer relay publica nela); o consumidor, só
    // onde o NOC está configurado.
    this.filaNoc = new Queue(FILA_NOC, { connection: conexao });
    if (nocLigado()) {
      this.trabalhadorNoc = new Worker(
        FILA_NOC,
        (job) => {
          const requestId = (job.data as { requestId?: string }).requestId ?? randomUUID();
          return this.noc.espelhar(job.data as TarefaDeEspelho, requestId);
        },
        { connection: conexao, concurrency: 2 },
      );
      this.trabalhadorNoc.on('failed', (job, erro) =>
        this.logger.warn(
          { chamado: (job?.data as TarefaDeEspelho | undefined)?.ticketId, tentativa: job?.attemptsMade, erro: erro.message },
          'espelho no NOC falhou',
        ),
      );
    }
    this.filaOpa = new Queue(FILA_OPA, { connection: conexao });
    if (opaLigado()) {
      this.trabalhadorOpa = new Worker(
        FILA_OPA,
        (job) => {
          const requestId = (job.data as { requestId?: string }).requestId ?? randomUUID();
          return this.opa.enviar(job.data as TarefaDoOpa, requestId);
        },
        { connection: conexao, concurrency: 1 },
      );
      this.trabalhadorOpa.on('failed', (job, erro) =>
        this.logger.warn(
          { chamado: (job?.data as TarefaDoOpa | undefined)?.ticketId, tentativa: job?.attemptsMade, erro: erro.message },
          'envio ao Opa falhou',
        ),
      );
    }
    this.timer = setInterval(() => void this.bombear(), INTERVALO_MS);
    this.logger.log('relay do outbox no ar');
  }

  private async executar(job: Job): Promise<void> {
    const requestId = (job.data as { requestId?: string }).requestId ?? randomUUID();
    switch (job.name) {
      case 'midia.processar':
        await this.midia.processar(job.data as TarefaDeMidia, requestId);
        return;
      case 'aparelho.executar':
        await this.aparelho.executar(job.data as TarefaDeAparelho, requestId);
        return;
      case 'conversa.enviar_por_email':
        await this.conversa.enviar(job.data as { ticketId: string }, requestId);
        return;
      case TOPICO_PUSH_MENSAGEM:
        await this.push.mensagem(job.data as TarefaDeAvisoDeMensagem, requestId);
        return;
      case TOPICO_PUSH_CAMPANHA:
        await this.push.campanha(job.data as TarefaDeAvisoDeCampanha, requestId);
        return;
      default:
        this.logger.warn({ topico: job.name }, 'topico sem tratador; descartado');
    }
  }

  /** Um ciclo do relay. Exposto para o teste nao precisar esperar o intervalo. */
  async bombear(): Promise<number> {
    if (this.rodando || !this.fila) return 0;
    this.rodando = true;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const linhas = await tx.$queryRawUnsafe<LinhaDoOutbox[]>(
          `SELECT id, topic, payload, attempts FROM outbox
            WHERE processed_at IS NULL AND available_at <= now() AND attempts < $1
            ORDER BY available_at
            LIMIT $2
            FOR UPDATE SKIP LOCKED`,
          MAX_TENTATIVAS,
          LOTE,
        );

        for (const linha of linhas) {
          try {
            const doNoc = linha.topic === TOPICO_ESPELHO_NOC;
            const doOpa = linha.topic === TOPICO_ENVIO_OPA;
            const repete = doNoc
              ? OPCOES_NOC
              : doOpa
                ? OPCOES_OPA
                : TOPICOS_PUSH.has(linha.topic)
                  ? OPCOES_PUSH
                  : {};
            await (doNoc ? this.filaNoc! : doOpa ? this.filaOpa! : this.fila!).add(
              linha.topic,
              { ...(linha.payload as object), requestId: randomUUID() },
              { jobId: linha.id, removeOnComplete: 100, removeOnFail: 500, ...repete },
            );
            await tx.outbox.update({
              where: { id: linha.id },
              data: { processedAt: new Date(), attempts: { increment: 1 } },
            });
          } catch (erro) {
            // Falhou ao enfileirar: adia com recuo, nao perde. A linha continua
            // pendente e volta no proximo ciclo.
            await tx.outbox.update({
              where: { id: linha.id },
              data: {
                attempts: { increment: 1 },
                availableAt: new Date(Date.now() + 2 ** linha.attempts * 1000),
                lastError: erro instanceof Error ? erro.message : String(erro),
              },
            });
          }
        }
        return linhas.length;
      });
    } catch (erro) {
      this.logger.warn(
        { erro: erro instanceof Error ? erro.message : String(erro) },
        'ciclo do relay falhou',
      );
      return 0;
    } finally {
      this.rodando = false;
    }
  }

  /** Espera a fila esvaziar. Usado pelo e2e — em producao ninguem espera fila. */
  async aguardarVazia(limiteMs = 15000): Promise<void> {
    const fim = Date.now() + limiteMs;
    while (Date.now() < fim) {
      await this.bombear();
      let pendentes = 0;
      // Sem consumidor aqui, a fila do NOC nunca esvazia por esta instância: não espera por ela.
      for (const fila of [
        this.fila,
        this.trabalhadorNoc ? this.filaNoc : undefined,
        this.trabalhadorOpa ? this.filaOpa : undefined,
      ]) {
        const contagem = await fila?.getJobCounts('active', 'waiting', 'delayed');
        pendentes += (contagem?.active ?? 0) + (contagem?.waiting ?? 0) + (contagem?.delayed ?? 0);
      }
      if (pendentes === 0) {
        const naoProcessados = await this.prisma.outbox.count({ where: { processedAt: null } });
        if (naoProcessados === 0) return;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.trabalhador?.close().catch(() => undefined);
    await this.trabalhadorNoc?.close().catch(() => undefined);
    await this.trabalhadorOpa?.close().catch(() => undefined);
    await this.fila?.close().catch(() => undefined);
    await this.filaNoc?.close().catch(() => undefined);
    await this.filaOpa?.close().catch(() => undefined);
  }
}
