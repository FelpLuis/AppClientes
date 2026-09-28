import { Controller, Get, Header, Param, ParseUUIDPipe, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Ator } from '../comum/contexto';
import { AtorAtual, Publico } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { FaturasService } from './faturas.service';

@ApiTags('faturas')
@Controller('contracts')
export class FaturasController {
  constructor(private readonly faturas: FaturasService) {}

  @Get(':contratoId/invoices')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Faturas do contrato: em aberto e as pagas mais recentes' })
  listar(@AtorAtual() ator: Ator, @Param('contratoId', ParseUUIDPipe) contratoId: string) {
    return this.faturas.listar(ator, contratoId);
  }

  @Get(':contratoId/invoices/:faturaId/boleto-link')
  @Header('Cache-Control', 'no-store')
  @LimiteDeTaxa({ limite: 30, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Link curto (5 min) para abrir o PDF da 2ª via no navegador',
  })
  linkDoBoleto(
    @AtorAtual() ator: Ator,
    @Param('contratoId', ParseUUIDPipe) contratoId: string,
    @Param('faturaId') faturaId: string,
  ) {
    return this.faturas.linkDoBoleto(ator, contratoId, faturaId);
  }

  @Get(':contratoId/invoices/:faturaId/pix')
  @Header('Cache-Control', 'no-store')
  @LimiteDeTaxa({ limite: 30, janelaSegundos: 3600 })
  @ApiOperation({ summary: 'PIX copia e cola da fatura' })
  pix(
    @AtorAtual() ator: Ator,
    @Param('contratoId', ParseUUIDPipe) contratoId: string,
    @Param('faturaId') faturaId: string,
  ) {
    return this.faturas.pix(ator, contratoId, faturaId);
  }
}

/**
 * O PDF por trás do link curto. Pública porque abre no navegador do celular, que
 * não tem a sessão do app — quem autentica é o código aleatório, válido por 5 min.
 */
@ApiTags('faturas')
@Controller('boletos')
export class BoletoController {
  constructor(private readonly faturas: FaturasService) {}

  @Get(':codigo')
  @Publico()
  @Header('Content-Type', 'application/pdf')
  @Header('Content-Disposition', 'inline; filename="boleto.pdf"')
  @Header('Cache-Control', 'no-store')
  @LimiteDeTaxa({ limite: 60, janelaSegundos: 3600 })
  @ApiOperation({ summary: 'PDF da 2ª via (link curto gerado pelo app)' })
  async baixar(@Param('codigo') codigo: string): Promise<StreamableFile> {
    return new StreamableFile(await this.faturas.pdfDoLink(codigo));
  }
}
