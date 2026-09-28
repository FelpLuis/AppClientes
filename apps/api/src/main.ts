import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { carregarConfig } from './config/config';
import { completarOpenApi } from './openapi';

async function iniciar(): Promise<void> {
  // Antes de tudo: se falta env, a API nao sobe. Falhar na partida e melhor do
  // que subir pela metade e quebrar no primeiro cliente.
  const cfg = carregarConfig();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));
  app.enableShutdownHooks();

  // No servidor a API fica atrás do Caddy, e sem isto todo pedido chegava como
  // 127.0.0.1: o limite por IP virava um balde só para todos os clientes (6 trocas
  // de Wi-Fi por hora na cidade inteira) e a auditoria gravava o IP do proxy.
  // `loopback`: o X-Forwarded-For só vale quando quem fala é a própria máquina —
  // de fora, ninguém forja o IP mandando o cabeçalho.
  app.set('trust proxy', 'loopback');

  // O app Flutter e o console rodam em outra origem, entao o navegador exige CORS.
  // A lista vem da config; sem ela, o app web recebe falha de rede e mostra
  // "voce esta sem conexao" mesmo com a API no ar do lado.
  app.enableCors({
    origin: cfg.CORS_ORIGENS,
    credentials: true,
    allowedHeaders: ['content-type', 'authorization', 'idempotency-key', 'x-request-id'],
    // O request_id volta para o app poder mostrar ao cliente o codigo do atendimento.
    exposedHeaders: ['x-request-id'],
  });

  if (cfg.NODE_ENV !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('App do Assinante — UpDown Internet')
      .setDescription(
        'API do app do assinante. Contrato, financeiro e login vem do IXC; o aparelho, ' +
          'do GenieACS por TR-069.',
      )
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const documento = completarOpenApi(SwaggerModule.createDocument(app, doc));
    SwaggerModule.setup('docs', app, documento, {
      customSiteTitle: 'API do App do Assinante',
    });
  }

  await app.listen(cfg.PORT, cfg.HOST);

  const log = new Logger('partida');
  log.log(`API no ar em http://localhost:${cfg.PORT} (${cfg.NODE_ENV})`);
  log.log(`Saude:   http://localhost:${cfg.PORT}/health`);
  if (cfg.NODE_ENV !== 'production') {
    log.log(`Swagger: http://localhost:${cfg.PORT}/docs`);
  }
}

iniciar().catch((erro: unknown) => {
  console.error('');
  console.error(erro instanceof Error ? erro.message : erro);
  console.error('');
  process.exit(1);
});
