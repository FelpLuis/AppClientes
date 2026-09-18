import { Controller, Get, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Publico } from '../comum/jwt.guard';
import { SaudeService } from './saude.service';

// Sonda de infraestrutura: o orquestrador nao tem token. O corpo nao traz dado de
// assinante — so nome de dependencia e latencia.
@Publico()
@ApiTags('operacao')
@Controller()
export class SaudeController {
  constructor(private readonly saude: SaudeService) {}

  @Get('health')
  @ApiOperation({
    summary: 'Estado da API e das dependencias',
    description:
      'Confere Postgres, Redis e MinIO com uma operacao real em cada. Devolve 503 se alguma falhar.',
  })
  @ApiResponse({ status: 200, description: 'Tudo respondendo' })
  @ApiResponse({ status: 503, description: 'Alguma dependencia fora do ar' })
  async health(@Res({ passthrough: true }) res: Response) {
    const { corpo, tudoOk } = await this.saude.verificar();
    res.status(tudoOk ? 200 : 503);
    return corpo;
  }

  /** Sonda de liveness: so diz que o processo esta vivo, sem tocar em dependencia. */
  @Get('health/live')
  @ApiOperation({ summary: 'Processo vivo (liveness)' })
  live() {
    return { status: 'ok' };
  }
}
