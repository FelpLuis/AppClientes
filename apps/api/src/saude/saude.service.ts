import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { EstadoDependencia, RespostaSaude } from '@updown/contracts';
import { Redis } from 'ioredis';
import { Client as Minio } from 'minio';
import { Client as Postgres } from 'pg';
import { config } from '../config/config';

const TEMPO_LIMITE_MS = 3000;

/**
 * Cada dependencia e conferida com uma operacao de verdade, nao com "a conexao
 * existe": consulta no Postgres, PING no Redis e listagem do bucket no MinIO.
 * Conferir so o socket daria verde com o banco em recovery.
 */
@Injectable()
export class SaudeService implements OnModuleDestroy {
  private readonly logger = new Logger('saude');
  private readonly inicio = Date.now();
  private redis?: Redis;
  private minio?: Minio;

  private async medir(
    nome: string,
    tarefa: () => Promise<string | undefined>,
  ): Promise<EstadoDependencia> {
    const t0 = Date.now();
    try {
      const detalhe = await Promise.race([
        tarefa(),
        new Promise<never>((_, rejeitar) =>
          setTimeout(() => rejeitar(new Error(`sem resposta em ${TEMPO_LIMITE_MS} ms`)), TEMPO_LIMITE_MS),
        ),
      ]);
      const estado: EstadoDependencia = { ok: true, latenciaMs: Date.now() - t0 };
      return detalhe ? { ...estado, detalhe } : estado;
    } catch (erro) {
      const motivo = erro instanceof Error ? erro.message : String(erro);
      this.logger.warn({ dependencia: nome, motivo }, 'dependencia fora do ar');
      return { ok: false, latenciaMs: Date.now() - t0, detalhe: motivo };
    }
  }

  private conectarRedis(): Redis {
    this.redis ??= new Redis(config().REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      enableOfflineQueue: false,
    });
    return this.redis;
  }

  private conectarMinio(): Minio {
    if (!this.minio) {
      const url = new URL(config().S3_ENDPOINT);
      this.minio = new Minio({
        endPoint: url.hostname,
        port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
        useSSL: url.protocol === 'https:',
        accessKey: config().MINIO_ROOT_USER,
        secretKey: config().MINIO_ROOT_PASSWORD,
      });
    }
    return this.minio;
  }

  async verificar(): Promise<{ corpo: RespostaSaude; tudoOk: boolean }> {
    const [postgres, redis, minio] = await Promise.all([
      this.medir('postgres', async () => {
        // Conexao propria e curta: o health check nao pode competir com o
        // pool da aplicacao justamente quando o banco esta sob pressao.
        const c = new Postgres({ connectionString: config().DATABASE_URL_APP, connectionTimeoutMillis: TEMPO_LIMITE_MS });
        await c.connect();
        try {
          const r = await c.query<{ versao: string }>('SELECT version() AS versao');
          return r.rows[0]?.versao.split(',')[0];
        } finally {
          await c.end();
        }
      }),
      this.medir('redis', async () => {
        const r = this.conectarRedis();
        if (r.status !== 'ready') await r.connect().catch(() => undefined);
        const pong = await r.ping();
        return pong === 'PONG' ? undefined : `resposta inesperada: ${pong}`;
      }),
      this.medir('minio', async () => {
        const bucket = config().S3_BUCKET_MEDIA;
        const existe = await this.conectarMinio().bucketExists(bucket);
        if (!existe) throw new Error(`bucket "${bucket}" nao existe`);
        return `bucket ${bucket}`;
      }),
    ]);

    const tudoOk = postgres.ok && redis.ok && minio.ok;
    return {
      tudoOk,
      corpo: {
        status: tudoOk ? 'ok' : 'degradado',
        versao: process.env.npm_package_version ?? '0.1.0',
        ambiente: config().NODE_ENV,
        emSegundos: Math.round((Date.now() - this.inicio) / 1000),
        dependencias: { postgres, redis, minio },
      },
    };
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis?.quit().catch(() => undefined);
  }
}
