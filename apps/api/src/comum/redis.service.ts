import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { config } from '../config/config';

/**
 * Redis compartilhado: OTP, limite de taxa, idempotencia e publicacao de eventos
 * para o ws-gw.
 *
 * O publicador e separado porque uma conexao em modo `subscribe` recusa qualquer
 * outro comando — quem assina nao publica pela mesma conexao.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger('redis');
  readonly cliente: Redis;
  readonly publicador: Redis;

  constructor() {
    this.cliente = new Redis(config().REDIS_URL, { maxRetriesPerRequest: 2 });
    this.publicador = new Redis(config().REDIS_URL, { maxRetriesPerRequest: 2 });
    this.cliente.on('error', (e) => this.logger.warn({ erro: e.message }, 'redis fora do ar'));
  }

  /**
   * Contador com janela fixa. Devolve quantas chamadas ja houve na janela.
   * Janela fixa e nao deslizante de proposito: e uma operacao so no Redis, e a
   * diferenca nao importa para "5 OTP por hora".
   */
  async contar(chave: string, janelaSegundos: number): Promise<number> {
    const n = await this.cliente.incr(chave);
    if (n === 1) await this.cliente.expire(chave, janelaSegundos);
    return n;
  }

  async publicar(canal: string, payload: unknown): Promise<void> {
    await this.publicador.publish(canal, JSON.stringify(payload));
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([
      this.cliente.quit().catch(() => undefined),
      this.publicador.quit().catch(() => undefined),
    ]);
  }
}
