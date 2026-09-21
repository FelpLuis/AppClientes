import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Queue, Worker, type Job } from 'bullmq';
import { config } from '../config/config';
import { PrismaService } from '../comum/prisma.service';
import { AparelhoWorker, type TarefaDeAparelho } from './aparelho.worker';
import { ConversaWorker } from './conversa.worker';
import { MidiaWorker, type TarefaDeMidia } from './midia.worker';

// BullMQ recusa ':' no nome da fila (ele ja usa ':' para montar as chaves do Redis).
const FILA = 'updown-trabalhos';
const INTERVALO_MS = 500;
const LOTE = 20;
const MAX_TENTATIVAS = 5;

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
  private timer?: NodeJS.Timeout;
  private rodando = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly midia: MidiaWorker,
    private readonly conversa: ConversaWorker,
    private readonly aparelho: AparelhoWorker,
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
            await this.fila!.add(
              linha.topic,
              { ...(linha.payload as object), requestId: randomUUID() },
              { jobId: linha.id, removeOnComplete: 100, removeOnFail: 500 },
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
      const contagem = await this.fila?.getJobCounts('active', 'waiting', 'delayed');
      const pendentes =
        (contagem?.active ?? 0) + (contagem?.waiting ?? 0) + (contagem?.delayed ?? 0);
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
    await this.fila?.close().catch(() => undefined);
  }
}
