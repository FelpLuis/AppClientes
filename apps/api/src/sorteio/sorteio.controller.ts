import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { apurarSorteio, comprometerSorteio } from '@updown/contracts';
import type { ApurarSorteio, ComprometerSorteio } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { AtorAtual, Publico } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { ExigePermissao, SoCliente } from '../comum/papel.guard';
import { PipeZod } from '../comum/pipe-zod';
import { SorteioService } from './sorteio.service';

@ApiTags('engajamento')
@Controller('raffles')
export class SorteioController {
  constructor(private readonly sorteio: SorteioService) {}

  @Get('current')
  @SoCliente()
  @ApiOperation({
    summary: 'Sorteio aberto e os bilhetes do cliente',
    description:
      'Devolve null quando nao ha sorteio aberto — a home mostra isso em vez de ' +
      'inventar um. `valendo` fica false ate a autorizacao legal sair (§9.3).',
  })
  atual(@AtorAtual() ator: Ator) {
    return this.sorteio.atual(ator);
  }

  @Get('current/details')
  @SoCliente()
  @ApiOperation({
    summary: 'A tela do sorteio: prêmio, bilhetes, contagem regressiva e anteriores',
    description: 'Tudo que o §9.4 manda ficar sempre visível, inclusive POR QUE o bilhete existe.',
  })
  detalhes(@AtorAtual() ator: Ator, @Query('id') id?: string) {
    return this.sorteio.detalhado(ator, id);
  }

  /**
   * Verificação pública (§9.2). **Sem autenticação, de propósito.**
   *
   * Quem mais desconfia de uma campanha é quem ainda não é cliente. Exigir login para
   * conferir um sorteio seria pedir para confiar na empresa antes de verificá-la.
   */
  @Get(':sorteioId/verify')
  @Publico()
  @LimiteDeTaxa({ limite: 60, janelaSegundos: 300 })
  @ApiOperation({
    summary: 'Prova completa do sorteio, para qualquer pessoa recalcular',
    description:
      'Devolve commit, snapshot, entropia, HMAC e o resto da divisão. A página ' +
      '`/sorteio/:id/verificar` mostra a conta inteira na tela.',
  })
  verificar(@Param('sorteioId', ParseUUIDPipe) sorteioId: string) {
    return this.sorteio.verificar(sorteioId);
  }

  @Get(':sorteioId/snapshot.csv')
  @Publico()
  @LimiteDeTaxa({ limite: 20, janelaSegundos: 300 })
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('content-disposition', 'attachment; filename="elegiveis.csv"')
  @ApiOperation({
    summary: 'CSV dos elegíveis, para conferir o SHA-256 por fora',
    description: 'Mesmo conteúdo que gerou o hash publicado. `sha256sum elegiveis.csv` fecha.',
  })
  snapshot(@Param('sorteioId', ParseUUIDPipe) sorteioId: string) {
    return this.sorteio.snapshotCsv(sorteioId);
  }
}

/**
 * Operação do sorteio, no console.
 *
 * Os quatro passos são rotas separadas porque são decisões separadas, cada uma
 * irreversível: comprometer, fechar, apurar, revelar. Um único endpoint "rodar
 * sorteio" esconderia justamente a ordem que dá valor ao mecanismo.
 */
@ApiTags('engajamento')
@Controller('staff/raffles')
export class SorteioDoConsoleController {
  constructor(private readonly sorteio: SorteioService) {}

  @Get()
  @ExigePermissao('raffle.read')
  @ApiOperation({ summary: 'Sorteios e o próximo passo de cada um' })
  listar(@AtorAtual() ator: Ator) {
    return this.sorteio.paraOConsole(ator);
  }

  @Post(':sorteioId/commit')
  @ExigePermissao('raffle.operate')
  @ApiOperation({
    summary: 'Passo 1 — gera o seed e publica o sha256 dele',
    description: 'Irreversível: depois do commit o seed não muda mais. É esse o ponto.',
  })
  comprometer(
    @AtorAtual() ator: Ator,
    @Param('sorteioId', ParseUUIDPipe) sorteioId: string,
    @Body(new PipeZod(comprometerSorteio)) _corpo: ComprometerSorteio,
  ) {
    return this.sorteio.comprometer(ator, sorteioId);
  }

  @Post(':sorteioId/close')
  @ExigePermissao('raffle.operate')
  @ApiOperation({
    summary: 'Passo 2 — congela os elegíveis, numera os bilhetes e publica o CSV',
  })
  fechar(@AtorAtual() ator: Ator, @Param('sorteioId', ParseUUIDPipe) sorteioId: string) {
    return this.sorteio.fechar(ator, sorteioId);
  }

  @Post(':sorteioId/draw')
  @ExigePermissao('raffle.operate')
  @ApiOperation({
    summary: 'Passo 3 — apura com a entropia pública',
    description:
      'Sorteio valendo exige o número da autorização legal cadastrado (§9.3). ' +
      'A trava está aqui, no caminho da escrita — botão escondido volta com um curl.',
  })
  apurar(
    @AtorAtual() ator: Ator,
    @Param('sorteioId', ParseUUIDPipe) sorteioId: string,
    @Body(new PipeZod(apurarSorteio)) corpo: ApurarSorteio,
  ) {
    return this.sorteio.apurar(ator, sorteioId, corpo.entropia);
  }

  @Post(':sorteioId/reveal')
  @ExigePermissao('raffle.operate')
  @ApiOperation({
    summary: 'Passo 4 — revela o seed e fecha a prova',
    description: 'A API confere a prova antes de publicar; se não fechar, não revela.',
  })
  revelar(@AtorAtual() ator: Ator, @Param('sorteioId', ParseUUIDPipe) sorteioId: string) {
    return this.sorteio.revelar(ator, sorteioId);
  }
}
