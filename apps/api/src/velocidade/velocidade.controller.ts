import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { OrigemDaConexao, PingDeVelocidade, UploadDeVelocidade } from '@updown/contracts';
import type { Request, Response } from 'express';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { config } from '../config/config';
import { RedeDaUpdown } from './rede-da-updown';

/**
 * Teste de velocidade contra o próprio servidor da UpDown.
 *
 * O servidor fica dentro da rede do provedor, então o que se mede é o trecho que é
 * nosso: da casa do cliente até nós. Um teste contra um servidor em São Paulo mediria
 * também o trânsito até lá — útil, mas não é o que o cliente contratou.
 *
 * Autenticado de propósito: uma rota pública que devolve 25 MB por chamada é um
 * amplificador de banda de graça para quem quiser derrubar o link do servidor.
 */
const MAXIMO_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const MAXIMO_UPLOAD_BYTES = 25 * 1024 * 1024;
// Aleatório para nenhum proxy no caminho comprimir e inflar o resultado. Um bloco só,
// gerado na partida e repetido: gerar 25 MB aleatórios por pedido gastaria CPU à toa.
const BLOCO = randomBytes(256 * 1024);

@ApiTags('velocidade')
@Controller('velocidade')
export class VelocidadeController {
  // Preguiçoso: config() não pode ser chamada no import (veja config.ts).
  private rede?: RedeDaUpdown;

  /**
   * Cartão "Meu Wi-Fi": o app sabe que está no Wi-Fi, mas não de quem é o Wi-Fi.
   * Quem responde é o endereço de onde o pedido saiu — `req.ip`, já resolvido pelo
   * `trust proxy` do main.ts, então é o do cliente e não o do Caddy.
   */
  @Get('origem')
  @Header('Cache-Control', 'no-store')
  @LimiteDeTaxa({ limite: 120, janelaSegundos: 3600 })
  @ApiOperation({ summary: 'Diz se o pedido saiu da rede da UpDown (sem devolver o IP)' })
  origem(@Req() req: Request): OrigemDaConexao {
    this.rede ??= new RedeDaUpdown(config().REDE_UPDOWN_CIDRS);
    return { naRedeDaUpdown: this.rede.contem(req.ip) };
  }

  @Get('ping')
  @Header('Cache-Control', 'no-store')
  @LimiteDeTaxa({ limite: 300, janelaSegundos: 3600 })
  @ApiOperation({ summary: 'Latência do teste de velocidade' })
  ping(): PingDeVelocidade {
    return {
      servidor: new URL(config().APP_URL).hostname,
      maximoDownloadBytes: MAXIMO_DOWNLOAD_BYTES,
      maximoUploadBytes: MAXIMO_UPLOAD_BYTES,
    };
  }

  @Get('download')
  @LimiteDeTaxa({ limite: 600, janelaSegundos: 3600 })
  @ApiOperation({ summary: 'Bytes para medir o download (até 25 MB por pedido)' })
  async download(@Query('bytes') bytes: string | undefined, @Res() res: Response): Promise<void> {
    const pedido = Number.parseInt(bytes ?? '', 10);
    const total = Number.isFinite(pedido)
      ? Math.min(Math.max(pedido, 1), MAXIMO_DOWNLOAD_BYTES)
      : 1024 * 1024;

    res.status(200);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(total));
    res.setHeader('Cache-Control', 'no-store, no-transform');

    let restante = total;
    while (restante > 0 && !res.destroyed) {
      const pedaco = restante >= BLOCO.length ? BLOCO : BLOCO.subarray(0, restante);
      restante -= pedaco.length;
      // Respeita o ritmo do cliente: sem esperar o `drain`, um celular lento faria a
      // API guardar os 25 MB inteiros na memória.
      if (!res.write(pedaco)) await Promise.race([once(res, 'drain'), once(res, 'close')]);
    }
    res.end();
  }

  @Post('upload')
  @HttpCode(200)
  @LimiteDeTaxa({ limite: 600, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Recebe e descarta bytes para medir o upload (até 25 MB por pedido)',
    description: 'Corpo `application/octet-stream`. Nada é guardado.',
  })
  async upload(@Req() req: Request): Promise<UploadDeVelocidade> {
    const declarado = Number(req.header('content-length') ?? 0);
    if (declarado > MAXIMO_UPLOAD_BYTES) {
      // Recusa antes de ler: o cliente ainda recebe o 413. Cortar a conexão no meio
      // da leitura (abaixo) fica só para quem mente o tamanho.
      throw new HttpException(
        { mensagem: 'O teste enviou mais do que o servidor aceita.' },
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    let bytes = 0;
    for await (const pedaco of req as AsyncIterable<Buffer>) {
      bytes += pedaco.length;
      if (bytes > MAXIMO_UPLOAD_BYTES) {
        req.destroy();
        throw new HttpException(
          { mensagem: 'O teste enviou mais do que o servidor aceita.' },
          HttpStatus.PAYLOAD_TOO_LARGE,
        );
      }
    }
    return { bytes };
  }
}
