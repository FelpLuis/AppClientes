import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { criarCampanha, editarCampanha, pedirEnvioDeImagem } from '@updown/contracts';
import type { CriarCampanha, EditarCampanha, PedirEnvioDeImagem } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { AtorAtual } from '../comum/jwt.guard';
import { ExigePermissao, SoCliente } from '../comum/papel.guard';
import { PipeZod } from '../comum/pipe-zod';
import { CampanhasService } from './campanhas.service';

/**
 * Campanhas da home do app.
 *
 * Duas pontas no mesmo controller porque são a mesma coisa vista de dois lados: o
 * painel escreve em `staff/admin/campaigns`, o app lê em `content/campaigns`.
 */
@ApiTags('campanhas')
@Controller()
export class CampanhasController {
  constructor(private readonly campanhas: CampanhasService) {}

  // ------------------------------------------------------------------- app

  @Get('content/campaigns')
  @SoCliente()
  @ApiOperation({
    summary: 'Campanhas ativas da home: sorteio, marketing e manutenção',
    description: 'Só publicadas e dentro do período, com URL de imagem assinada.',
  })
  doApp(@AtorAtual() ator: Ator) {
    return this.campanhas.doApp(ator);
  }

  // ---------------------------------------------------------------- painel

  @Get('staff/admin/campaigns')
  @ExigePermissao('campaign.write')
  @ApiOperation({ summary: 'Campanhas da home, publicadas ou não' })
  listar(@AtorAtual() ator: Ator) {
    return this.campanhas.listar(ator);
  }

  @Post('staff/admin/campaigns')
  @ExigePermissao('campaign.write')
  criar(@AtorAtual() ator: Ator, @Body(new PipeZod(criarCampanha)) corpo: CriarCampanha) {
    return this.campanhas.criar(ator, corpo);
  }

  @Patch('staff/admin/campaigns/:id')
  @ExigePermissao('campaign.write')
  @ApiOperation({ summary: 'Edita, publica ou tira do ar. Publicar exige a imagem enviada.' })
  editar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(editarCampanha)) corpo: EditarCampanha,
  ) {
    return this.campanhas.editar(ator, id, corpo);
  }

  @Delete('staff/admin/campaigns/:id')
  @HttpCode(204)
  @ExigePermissao('campaign.write')
  excluir(@AtorAtual() ator: Ator, @Param('id', ParseUUIDPipe) id: string) {
    return this.campanhas.excluir(ator, id);
  }

  @Post('staff/admin/campaigns/:id/image')
  @ExigePermissao('campaign.write')
  @ApiOperation({ summary: 'URL assinada para o navegador subir a imagem direto no armazenamento' })
  pedirEnvio(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(pedirEnvioDeImagem)) corpo: PedirEnvioDeImagem,
  ) {
    return this.campanhas.pedirEnvio(ator, id, corpo);
  }
}
