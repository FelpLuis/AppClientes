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
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  creditarIndicacao,
  criarOferta,
  criarParceiro,
  criarSorteio,
  criarUsuarioDoParceiro,
  criarPlano,
  criarVideo,
  editarOferta,
  editarParceiro,
  editarPlano,
  editarSorteio,
  editarVideo,
  pedirEnvioDeArquivo,
  recusarIndicacao,
} from '@updown/contracts';
import type {
  CreditarIndicacao,
  CriarOferta,
  CriarParceiro,
  CriarSorteio,
  CriarUsuarioDoParceiro,
  CriarPlano,
  CriarVideo,
  EditarOferta,
  EditarParceiro,
  EditarPlano,
  EditarSorteio,
  EditarVideo,
  PedirEnvioDeArquivo,
  RecusarIndicacao,
} from '@updown/contracts';
import { z } from 'zod';
import type { Ator } from '../comum/contexto';
import { AtorAtual } from '../comum/jwt.guard';
import { ExigePermissao } from '../comum/papel.guard';
import { PipeZod } from '../comum/pipe-zod';
import { ClubeDoPainelService } from './clube.service';
import { EngajamentoDoPainelService } from './engajamento.service';
import { PlanosDoPainelService } from './planos.service';
import { VideosDoPainelService } from './videos.service';

const alternarUsuario = z.object({ ativo: z.boolean() });

/**
 * Painel de administrador do app. Cada área com a sua permissão — o administrador
 * tem todas (`*`); dá para entregar só o clube a quem cuida de parceiros, sem abrir
 * sorteio nem recompensa.
 *
 * Todo `DELETE` daqui é exclusão lógica: some do painel e do app, fica no banco e
 * no `audit_log`.
 */
@ApiTags('painel')
@Controller('staff/admin')
export class AdministracaoController {
  constructor(
    private readonly videos: VideosDoPainelService,
    private readonly clube: ClubeDoPainelService,
    private readonly engajamento: EngajamentoDoPainelService,
    private readonly planos: PlanosDoPainelService,
  ) {}

  // ------------------------------------------------------------------ planos

  @Get('plans')
  @ExigePermissao('plan.write')
  @ApiOperation({ summary: 'Planos da vitrine do app, ativos ou não' })
  listarPlanos(@AtorAtual() ator: Ator) {
    return this.planos.listar(ator);
  }

  @Post('plans')
  @ExigePermissao('plan.write')
  criarPlano(@AtorAtual() ator: Ator, @Body(new PipeZod(criarPlano)) corpo: CriarPlano) {
    return this.planos.criar(ator, corpo);
  }

  @Patch('plans/:id')
  @ExigePermissao('plan.write')
  @ApiOperation({ summary: 'Muda nome, velocidade, preço, destaques ou tira da vitrine' })
  editarPlano(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(editarPlano)) corpo: EditarPlano,
  ) {
    return this.planos.editar(ator, id, corpo);
  }

  @Delete('plans/:id')
  @HttpCode(204)
  @ExigePermissao('plan.write')
  @ApiOperation({ summary: 'Exclui da vitrine. Contratos com o plano continuam como estão.' })
  excluirPlano(@AtorAtual() ator: Ator, @Param('id', ParseUUIDPipe) id: string) {
    return this.planos.excluir(ator, id);
  }

  // ------------------------------------------------------------------ vídeos

  @Get('videos')
  @ExigePermissao('content.write')
  @ApiOperation({ summary: 'Vídeos do app, publicados ou não' })
  listarVideos(@AtorAtual() ator: Ator) {
    return this.videos.listar(ator);
  }

  @Post('videos')
  @ExigePermissao('content.write')
  criarVideo(@AtorAtual() ator: Ator, @Body(new PipeZod(criarVideo)) corpo: CriarVideo) {
    return this.videos.criar(ator, corpo);
  }

  @Patch('videos/:id')
  @ExigePermissao('content.write')
  editarVideo(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(editarVideo)) corpo: EditarVideo,
  ) {
    return this.videos.editar(ator, id, corpo);
  }

  @Delete('videos/:id')
  @HttpCode(204)
  @ExigePermissao('content.write')
  excluirVideo(@AtorAtual() ator: Ator, @Param('id', ParseUUIDPipe) id: string) {
    return this.videos.excluir(ator, id);
  }

  @Post('videos/:id/upload')
  @ExigePermissao('content.write')
  @ApiOperation({
    summary: 'URL assinada para o navegador subir o MP4 ou a capa direto no armazenamento',
  })
  pedirEnvio(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(pedirEnvioDeArquivo)) corpo: PedirEnvioDeArquivo,
  ) {
    return this.videos.pedirEnvio(ator, id, corpo);
  }

  // ------------------------------------------------------------------- clube

  @Get('partners')
  @ExigePermissao('club.write')
  parceiros(@AtorAtual() ator: Ator) {
    return this.clube.parceiros(ator);
  }

  @Post('partners')
  @ExigePermissao('club.write')
  criarParceiro(@AtorAtual() ator: Ator, @Body(new PipeZod(criarParceiro)) corpo: CriarParceiro) {
    return this.clube.criarParceiro(ator, corpo);
  }

  @Patch('partners/:id')
  @ExigePermissao('club.write')
  editarParceiro(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(editarParceiro)) corpo: EditarParceiro,
  ) {
    return this.clube.editarParceiro(ator, id, corpo);
  }

  @Delete('partners/:id')
  @HttpCode(204)
  @ExigePermissao('club.write')
  @ApiOperation({ summary: 'Exclui o parceiro, as ofertas e os acessos ao painel dele' })
  excluirParceiro(@AtorAtual() ator: Ator, @Param('id', ParseUUIDPipe) id: string) {
    return this.clube.excluirParceiro(ator, id);
  }

  @Post('partners/:id/users')
  @ExigePermissao('club.write')
  @ApiOperation({ summary: 'Acesso ao painel do parceiro (dar baixa em cupom)' })
  criarUsuario(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(criarUsuarioDoParceiro)) corpo: CriarUsuarioDoParceiro,
  ) {
    return this.clube.criarUsuario(ator, id, corpo);
  }

  @Patch('partner-users/:id')
  @HttpCode(204)
  @ExigePermissao('club.write')
  alternarUsuario(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(alternarUsuario)) corpo: { ativo: boolean },
  ) {
    return this.clube.alternarUsuario(ator, id, corpo.ativo);
  }

  @Delete('partner-users/:id')
  @HttpCode(204)
  @ExigePermissao('club.write')
  excluirUsuario(@AtorAtual() ator: Ator, @Param('id', ParseUUIDPipe) id: string) {
    return this.clube.excluirUsuario(ator, id);
  }

  @Get('offers')
  @ExigePermissao('club.write')
  ofertas(@AtorAtual() ator: Ator) {
    return this.clube.ofertas(ator);
  }

  @Post('offers')
  @ExigePermissao('club.write')
  criarOferta(@AtorAtual() ator: Ator, @Body(new PipeZod(criarOferta)) corpo: CriarOferta) {
    return this.clube.criarOferta(ator, corpo);
  }

  @Patch('offers/:id')
  @ExigePermissao('club.write')
  editarOferta(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(editarOferta)) corpo: EditarOferta,
  ) {
    return this.clube.editarOferta(ator, id, corpo);
  }

  @Delete('offers/:id')
  @HttpCode(204)
  @ExigePermissao('club.write')
  @ApiOperation({ summary: 'Exclui a oferta. Cupom já emitido continua valendo.' })
  excluirOferta(@AtorAtual() ator: Ator, @Param('id', ParseUUIDPipe) id: string) {
    return this.clube.excluirOferta(ator, id);
  }

  // --------------------------------------------------------------- indicações

  @Get('referrals')
  @ExigePermissao('referral.write')
  indicacoes(@AtorAtual() ator: Ator, @Query('status') status?: string) {
    return this.engajamento.indicacoes(ator, status || undefined);
  }

  @Post('referrals/:id/reject')
  @HttpCode(204)
  @ExigePermissao('referral.write')
  recusar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(recusarIndicacao)) corpo: RecusarIndicacao,
  ) {
    return this.engajamento.recusarIndicacao(ator, id, corpo);
  }

  @Post('referrals/:id/credit')
  @HttpCode(204)
  @ExigePermissao('referral.write')
  @ApiOperation({ summary: 'Marca o crédito da recompensa como lançado no IXC' })
  creditar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(creditarIndicacao)) corpo: CreditarIndicacao,
  ) {
    return this.engajamento.creditarIndicacao(ator, id, corpo);
  }

  @Delete('referrals/:id')
  @HttpCode(204)
  @ExigePermissao('referral.write')
  excluirIndicacao(@AtorAtual() ator: Ator, @Param('id', ParseUUIDPipe) id: string) {
    return this.engajamento.excluirIndicacao(ator, id);
  }

  // ----------------------------------------------------------------- sorteios

  @Post('raffles')
  @ExigePermissao('raffle.write')
  criarSorteio(@AtorAtual() ator: Ator, @Body(new PipeZod(criarSorteio)) corpo: CriarSorteio) {
    return this.engajamento.criarSorteio(ator, corpo);
  }

  @Patch('raffles/:id')
  @ExigePermissao('raffle.write')
  @ApiOperation({ summary: 'Edita sorteio em rascunho (antes do commit)' })
  editarSorteio(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(editarSorteio)) corpo: EditarSorteio,
  ) {
    return this.engajamento.editarSorteio(ator, id, corpo);
  }

  @Delete('raffles/:id')
  @HttpCode(204)
  @ExigePermissao('raffle.write')
  @ApiOperation({
    summary: 'Exclui o sorteio do app e do console',
    description: 'A página pública de verificação continua respondendo.',
  })
  excluirSorteio(@AtorAtual() ator: Ator, @Param('id', ParseUUIDPipe) id: string) {
    return this.engajamento.excluirSorteio(ator, id);
  }
}
