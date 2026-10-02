import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  abrirChamado,
  conexaoDoAparelho,
  consultaChamados,
  consultaFila,
  consultaMensagens,
  diagnosticoDoAparelho,
  enviarMensagem,
  fecharChamado,
  marcarComoLidas,
} from '@updown/contracts';
import type {
  AbrirChamado,
  ConexaoDoAparelho,
  ConsultaChamados,
  ConsultaFila,
  ConsultaMensagens,
  DiagnosticoDoAparelho,
  EnviarMensagem,
  FecharChamado,
  MarcarComoLidas,
} from '@updown/contracts';
import type { Request } from 'express';
import type { Ator } from '../comum/contexto';
import { AtorAtual } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { SoAtendente } from '../comum/papel.guard';
import { PipeZod } from '../comum/pipe-zod';
import { config } from '../config/config';
import { MensagensService } from '../mensagens/mensagens.service';
import { RedeDaUpdown } from '../velocidade/rede-da-updown';
import { TicketsService } from './tickets.service';

@ApiTags('atendimento')
@Controller('tickets')
export class TicketsController {
  // Preguiçoso: config() não pode ser chamada no import (veja config.ts).
  private rede?: RedeDaUpdown;

  constructor(
    private readonly tickets: TicketsService,
    private readonly mensagens: MensagensService,
  ) {}

  @Post()
  @LimiteDeTaxa({ limite: 20, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Abre um chamado',
    description:
      'Devolve o protocolo AAAAMMDD-NNNNNN. CNPJ em vendas ou suporte entra com ' +
      'prioridade 1. Em cancelamento, o motivo e obrigatorio e fica registrado antes.',
  })
  abrir(@AtorAtual() ator: Ator, @Body(new PipeZod(abrirChamado)) corpo: AbrirChamado) {
    return this.tickets.abrir(ator, corpo);
  }

  @Get()
  @ApiOperation({
    summary: 'Chamados do cliente',
    description: 'Limitado aos ultimos 90 dias (§13.4 do plano de acao).',
  })
  listar(@AtorAtual() ator: Ator, @Query() consulta: unknown) {
    return this.tickets.listarDoCliente(ator, consultaChamados.parse(consulta) as ConsultaChamados);
  }

  // `SoAtendente()` exige `ticket.read`: esta é a fila do console, e sem ele a rota
  // era alcançável por qualquer token válido — o assinante recebia os próprios
  // chamados com o formato da fila, que é a tela de outra pessoa.
  @SoAtendente()
  @Get('queue')
  @ApiOperation({
    summary: 'Fila do atendente',
    description:
      'Ordenada por prioridade e depois por abertura. Documento sempre mascarado. ' +
      'Restrita aos departamentos do papel (§6.2): pedir canal de fora responde 403.',
  })
  fila(@AtorAtual() ator: Ator, @Query() consulta: unknown) {
    return this.tickets.fila(ator, consultaFila.parse(consulta) as ConsultaFila);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Um chamado',
    description: 'Chamado de outro cliente devolve 404, nao 403: 403 confirmaria que existe.',
  })
  buscar(@AtorAtual() ator: Ator, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.buscar(ator, id);
  }

  @Post(':id/close')
  @ApiOperation({ summary: 'Encerra o chamado' })
  fechar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(fecharChamado)) corpo: FecharChamado,
  ) {
    return this.tickets.fechar(ator, id, corpo);
  }

  @Post(':id/diagnostico')
  @HttpCode(HttpStatus.NO_CONTENT)
  @LimiteDeTaxa({ limite: 20, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Diagnostico do celular ao abrir o chamado',
    description:
      'Velocidade contra o servidor da UpDown, Wi-Fi ou dados moveis (nome da rede ou ' +
      'operadora) e localizacao. Vai para o painel do chat do NOC. Mandar de novo substitui.',
  })
  async diagnostico(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(diagnosticoDoAparelho)) corpo: DiagnosticoDoAparelho,
  ): Promise<void> {
    await this.tickets.registrarDiagnostico(ator, id, corpo);
  }

  @Post(':id/conexao')
  @HttpCode(HttpStatus.NO_CONTENT)
  // 20 s com a conversa aberta são 180 por hora; a folga é para reabrir a tela.
  @LimiteDeTaxa({ limite: 400, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Leitura atual do celular, repetida a cada 20 s com a conversa aberta',
    description:
      'Wi-Fi (nome da rede) ou dados moveis (operadora), localizacao e, no Wi-Fi, velocidade. ' +
      'Se e a rede da UpDown, a API diz pelo IP deste pedido. Vai ao chat do NOC a cada leitura.',
  })
  async conexao(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(conexaoDoAparelho)) corpo: ConexaoDoAparelho,
    @Req() req: Request,
  ): Promise<void> {
    // No 4G o IP é o da operadora: "é a nossa rede?" não se aplica.
    const pergunta = corpo.conexao !== 'movel' && corpo.conexao !== 'sem_conexao';
    this.rede ??= new RedeDaUpdown(config().REDE_UPDOWN_CIDRS);
    await this.tickets.registrarConexao(ator, id, corpo, pergunta ? this.rede.contem(req.ip) : null);
  }

  @Get(':id/messages')
  @ApiOperation({
    summary: 'Mensagens do chamado',
    description: 'Use `desde` na reconexao para recuperar o que chegou enquanto estava offline.',
  })
  mensagensDo(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() consulta: unknown,
  ) {
    return this.mensagens.listar(ator, id, consultaMensagens.parse(consulta) as ConsultaMensagens);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Marca mensagens como lidas',
    description:
      'O aviso pelo socket e so para o outro lado ver na hora; a marcacao que vale e esta, ' +
      'que grava no banco e sobrevive a reconexao.',
  })
  async marcarLidas(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(marcarComoLidas)) corpo: MarcarComoLidas,
  ) {
    return { marcadas: await this.mensagens.marcarLidas(ator, id, corpo.mensagemIds) };
  }

  @Post(':id/messages')
  @LimiteDeTaxa({ limite: 120, janelaSegundos: 600 })
  @ApiOperation({ summary: 'Envia mensagem no chamado' })
  enviar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(enviarMensagem)) corpo: EnviarMensagem,
  ) {
    return this.mensagens.enviar(ator, id, corpo);
  }
}
