import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { carregarConfig } from './config/config';
import { completarOpenApi } from './openapi';

async function iniciar(): Promise<void> {
  // Antes de tudo: se falta env, a API nao sobe. Falhar na partida e melhor do
  // que subir pela metade e quebrar no primeiro cliente.
  const cfg = carregarConfig();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));
  app.enableShutdownHooks();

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
        'API do app do assinante. Esta e a versao de demonstracao: IxcAdapter e ' +
          'GenieAcsAdapter sao falsos, e todo dado simulado aparece na UI com o selo DEMO.',
      )
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const documento = completarOpenApi(SwaggerModule.createDocument(app, doc));
    SwaggerModule.setup('docs', app, documento, {
      customSiteTitle: 'API do App do Assinante',
    });
  }

  await app.listen(cfg.PORT, '0.0.0.0');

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
