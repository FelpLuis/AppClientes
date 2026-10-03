import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { AtendenteModule } from './atendente/atendente.module';
import { AuthModule } from './auth/auth.module';
import { AutoatendimentoModule } from './autoatendimento/autoatendimento.module';
import { ClubeModule } from './clube/clube.module';
import { ConteudoModule } from './conteudo/conteudo.module';
import { IndicacaoModule } from './indicacao/indicacao.module';
import { ComumModule } from './comum/comum.module';
import { EventosModule } from './eventos/eventos.module';
import { IntegracoesModule } from './integracoes/integracoes.module';
import { MidiaModule } from './midia/midia.module';
import { VelocidadeModule } from './velocidade/velocidade.module';
import { ServicosModule } from './servicos/servicos.module';
import { SorteioModule } from './sorteio/sorteio.module';
import { AdministracaoModule } from './administracao/administracao.module';
import { NocModule } from './noc/noc.module';
import { OpaModule } from './opa/opa.module';
import { TicketsModule } from './tickets/tickets.module';
import { WorkersModule } from './workers/workers.module';
import { ContextoMiddleware } from './comum/contexto.middleware';
import { FiltroDeExcecao } from './comum/filtro-excecao';
import { IdempotenciaInterceptor } from './comum/idempotencia.interceptor';
import { JwtAuthGuard } from './comum/jwt.guard';
import { CABECALHO_REQUEST_ID, RequestIdMiddleware } from './comum/request-id.middleware';
import { redigir, redigirUrl } from './comum/redacao';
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
              url: redigirUrl(req.url),
              requestId: req.headers[CABECALHO_REQUEST_ID],
            }),
            err: (e: Error) => redigir({ tipo: e.name, mensagem: e.message, pilha: e.stack }),
          },
          // Health check a cada 5 s inundaria o log e escondeu o que importa.
          autoLogging: { ignore: (req) => req.url?.startsWith('/health') === true },
        },
      }),
    }),
    ComumModule,
    EventosModule,
    IntegracoesModule,
    AuthModule,
    AtendenteModule,
    TicketsModule,
    AutoatendimentoModule,
    MidiaModule,
    SorteioModule,
    AdministracaoModule,
    ClubeModule,
    IndicacaoModule,
    ConteudoModule,
    VelocidadeModule,
    ServicosModule,
    NocModule,
    OpaModule,
    WorkersModule,
  ],
  controllers: [SaudeController],
  providers: [
    SaudeService,
    { provide: APP_FILTER, useClass: FiltroDeExcecao },
    // Autenticado por padrao: rota publica precisa dizer @Publico() explicitamente.
    // O contrario — publico por padrao — deixa a proxima rota vazar por esquecimento.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotenciaInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware, ContextoMiddleware).forRoutes('*');
  }
}
