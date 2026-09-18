import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { confirmarUpload, pedirUpload } from '@updown/contracts';
import type { ConfirmarUpload, PedirUpload } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { AtorAtual } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { PipeZod } from '../comum/pipe-zod';
import { MidiaService } from './midia.service';

@ApiTags('midia')
@Controller('media')
export class MidiaController {
  constructor(private readonly midia: MidiaService) {}

  @Post('presign')
  @HttpCode(HttpStatus.OK)
  @LimiteDeTaxa({ limite: 60, janelaSegundos: 600 })
  @ApiOperation({
    summary: 'Autoriza o envio direto para o MinIO',
    description: 'URL valida por 5 minutos. O arquivo nao passa pela API.',
  })
  presign(@AtorAtual() ator: Ator, @Body(new PipeZod(pedirUpload)) corpo: PedirUpload) {
    return this.midia.autorizar(ator, corpo);
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirma o envio',
    description:
      'Valida o tipo pelos magic bytes (nao pela extensao), confere o tamanho real, ' +
      'calcula o sha256, deduplica e enfileira o pos-processamento.',
  })
  confirm(@AtorAtual() ator: Ator, @Body(new PipeZod(confirmarUpload)) corpo: ConfirmarUpload) {
    return this.midia.confirmar(ator, corpo);
  }
}
