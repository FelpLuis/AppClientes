import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { carregarConfig } from './config/config';

async function iniciar(): Promise<void> {
  // Antes de tudo: se falta env, a API nao sobe. Falhar na partida e melhor do
  // que subir pela metade e quebrar no primeiro cliente.
  const cfg = carregarConfig();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));
  app.enableShutdownHooks();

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
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, doc), {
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
