import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { FiltroDeExcecao } from './comum/filtro-excecao';
import { CABECALHO_REQUEST_ID, RequestIdMiddleware } from './comum/request-id.middleware';
import { redigir } from './comum/redacao';
import { config } from './config/config';
import { SaudeController } from './saude/saude.controller';
import { SaudeService } from './saude/saude.service';

@Module({
  imports: [
    // forRootAsync e nao forRoot: o forRoot avalia o objeto no momento do import,
    // que acontece ANTES de carregarConfig() rodar no main.ts. A fabrica so e
    // chamada dentro de NestFactory.create(), quando a config ja existe.
    LoggerModule.forRootAsync({
      useFactory: () => ({
        pinoHttp: {
          level: config().NODE_ENV === 'production' ? 'info' : 'debug',
          // JSON estruturado em producao (o agregador le), legivel em dev (a pessoa le).
          transport:
            config().NODE_ENV === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'HH:MM:ss' } }
              : undefined,
          // O request_id entra em TODA linha: e a chave que liga log, fila e audit_log.
          genReqId: (req) => (req as { requestId?: string }).requestId ?? 'sem-id',
          customProps: (req) => ({ requestId: (req as { requestId?: string }).requestId }),
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.body.doc',
              'req.body.documento',
              'req.body.senha',
              'req.body.wifiPassword',
              'res.headers["set-cookie"]',
            ],
            censor: '[redigido]',
          },
          serializers: {
            req: (req: { method: string; url: string; headers: Record<string, unknown> }) => ({
              metodo: req.method,
              url: req.url,
              requestId: req.headers[CABECALHO_REQUEST_ID],
            }),
            err: (e: Error) => redigir({ tipo: e.name, mensagem: e.message, pilha: e.stack }),
          },
          // Health check a cada 5 s inundaria o log e escondeu o que importa.
          autoLogging: { ignore: (req) => req.url?.startsWith('/health') === true },
        },
      }),
    }),
  ],
  controllers: [SaudeController],
  providers: [SaudeService, { provide: APP_FILTER, useClass: FiltroDeExcecao }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
