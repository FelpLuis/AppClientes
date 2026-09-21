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
import { consultaDoManual, pedirContatoDeVendas, votarNoArtigo } from '@updown/contracts';
import type { ConsultaDoManual, PedirContatoDeVendas, VotarNoArtigo } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { AtorAtual, Publico } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { SoCliente } from '../comum/papel.guard';
import { PipeZod } from '../comum/pipe-zod';
import { ConteudoService } from './conteudo.service';

@ApiTags('conteudo')
@Controller('content')
export class ConteudoController {
  constructor(private readonly conteudo: ConteudoService) {}

  @Get('plans')
  @SoCliente()
  @ApiOperation({ summary: 'Vitrine de planos, com o plano atual marcado' })
  planos(@AtorAtual() ator: Ator) {
    return this.conteudo.planos(ator);
  }

  @Post('plans/interest')
  @SoCliente()
  @LimiteDeTaxa({ limite: 5, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Abre chamado em vendas para o plano escolhido',
    description: 'Vira protocolo e fila, não e-mail: o cliente acompanha e o vendedor pega.',
  })
  interesse(
    @AtorAtual() ator: Ator,
    @Body(new PipeZod(pedirContatoDeVendas)) corpo: PedirContatoDeVendas,
  ) {
    return this.conteudo.pedirVenda(ator, corpo);
  }

  @Get('videos')
  @SoCliente()
  @ApiOperation({ summary: 'Vídeos publicados, com o motivo do bloqueio quando houver' })
  videos(@AtorAtual() ator: Ator) {
    return this.conteudo.videos(ator);
  }

  @Post('videos/:videoId/access')
  @SoCliente()
  @LimiteDeTaxa({ limite: 60, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Emite o token de curta duração do vídeo',
    description:
      'Só para contrato ativo (§11). O token carrega cliente e instalação, e é a ' +
      'instalação que a marca d\'água mostra por cima do vídeo.',
  })
  acesso(@AtorAtual() ator: Ator, @Param('videoId', ParseUUIDPipe) videoId: string) {
    return this.conteudo.acessoAoVideo(ator, videoId);
  }

  /**
   * Playlist HLS.
   *
   * `@Publico()` porque player de HLS não manda header de autorização nos segmentos.
   * Quem autentica é o token assinado na query — o único lugar do sistema em que
   * credencial viaja assim, e ela vale minutos e não abre mais nada.
   */
  @Get('videos/:videoId/master.m3u8')
  @Publico()
  @Header('content-type', 'application/vnd.apple.mpegurl')
  @ApiOperation({ summary: 'Playlist HLS, liberada pelo token assinado' })
  playlist(@Param('videoId', ParseUUIDPipe) videoId: string, @Query('t') token: string) {
    return this.conteudo.playlist(videoId, token ?? '');
  }

  @Get('manual')
  @SoCliente()
  @ApiOperation({ summary: 'Manual do assinante, com busca em português' })
  manual(
    @AtorAtual() ator: Ator,
    @Query(new PipeZod(consultaDoManual)) consulta: ConsultaDoManual,
  ) {
    return this.conteudo.manual(ator, consulta);
  }

  @Get('manual/:slug')
  @SoCliente()
  @ApiOperation({ summary: 'Um artigo do manual, em Markdown' })
  artigo(@AtorAtual() ator: Ator, @Param('slug') slug: string) {
    return this.conteudo.artigo(ator, slug);
  }

  @Post('manual/:slug/feedback')
  @SoCliente()
  @LimiteDeTaxa({ limite: 60, janelaSegundos: 3600 })
  @ApiOperation({
    summary: '"Isto resolveu seu problema?"',
    description: 'Um voto por cliente por artigo; o segundo toque troca, não soma.',
  })
  votar(
    @AtorAtual() ator: Ator,
    @Param('slug') slug: string,
    @Body(new PipeZod(votarNoArtigo)) corpo: VotarNoArtigo,
  ) {
    return this.conteudo.votar(ator, slug, corpo);
  }

  @Get('links')
  @SoCliente()
  @ApiOperation({
    summary: 'Links que saem do app',
    description:
      'Todos abrem no navegador do sistema. A avaliação no Google só aparece ' +
      'depois de atendimento resolvido (§11).',
  })
  links(@AtorAtual() ator: Ator) {
    return this.conteudo.links(ator);
  }
}
