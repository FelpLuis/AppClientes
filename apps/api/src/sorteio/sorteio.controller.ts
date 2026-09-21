import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Ator } from '../comum/contexto';
import { AtorAtual } from '../comum/jwt.guard';
import { SorteioService } from './sorteio.service';

@ApiTags('engajamento')
@Controller('raffles')
export class SorteioController {
  constructor(private readonly sorteio: SorteioService) {}

  @Get('current')
  @ApiOperation({
    summary: 'Sorteio aberto e os bilhetes do cliente',
    description:
      'Devolve null quando nao ha sorteio aberto — a home mostra isso em vez de ' +
      'inventar um. `valendo` fica false ate a autorizacao legal sair (§9.3).',
  })
  atual(@AtorAtual() ator: Ator) {
    return this.sorteio.atual(ator);
  }
}
