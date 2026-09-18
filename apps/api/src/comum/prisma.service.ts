import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import { config } from '../config/config';

/**
 * Client do Prisma da aplicacao.
 *
 * Importado de @updown/db, e nao de @prisma/client direto: o pacote db e o dono do
 * banco e o unico lugar onde o client e gerado. Depender do @prisma/client aqui faria
 * o pnpm resolver uma SEGUNDA copia, sem client gerado, e a API nao subiria.
 *
 * Conecta por `DATABASE_URL_APP`, o papel `updown_app`, que e SUJEITO a RLS. Se a API
 * conectasse pela URL do dono, as politicas nao filtrariam nada — o dono de uma tabela
 * nao e alcancado por policy. Ver packages/db/README.md.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('prisma');

  constructor() {
    super({ datasourceUrl: config().DATABASE_URL_APP, log: ['warn', 'error'] });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('conectado como updown_app (sujeito a RLS)');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
