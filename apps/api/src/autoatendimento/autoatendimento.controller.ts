import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { pedirLiberacao, pedirReboot, trocarSenhaDoWifi } from '@updown/contracts';
import type { PedirLiberacao, PedirReboot, TrocarSenhaDoWifi } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { AtorAtual } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { PipeZod } from '../comum/pipe-zod';
import { AparelhoService } from './aparelho.service';
import { ContratoService } from './contrato.service';
import { LiberacaoService } from './liberacao.service';

/**
 * Ação sensível exige `Idempotency-Key` (invariante 3) — e aqui ela é **obrigatória**,
 * não opcional: duplo toque no botão de reiniciar não pode derrubar a internet do
 * cliente duas vezes, nem gerar duas liberações de 48 h.
 */
function exigirChave(chave: string | undefined): string {
  if (!chave || chave.length < 8) {
    throw new BadRequestException({
      mensagem: 'Esta operação precisa de uma chave de idempotência.',
    });
  }
  return chave;
}

@ApiTags('autoatendimento')
@Controller('devices')
export class AparelhoController {
  constructor(private readonly aparelho: AparelhoService) {}

  @Get(':contratoId/status')
  @ApiOperation({ summary: 'Estado do aparelho do cliente' })
  status(@AtorAtual() ator: Ator, @Param('contratoId', ParseUUIDPipe) contratoId: string) {
    return this.aparelho.status(ator, contratoId);
  }

  @Get(':contratoId/wifi')
  @Header('Cache-Control', 'no-store')
  @LimiteDeTaxa({ limite: 30, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Nome e senha atuais do Wi-Fi',
    description:
      'Lidos na ONU na hora. A senha não é guardada nem registrada em log; a leitura ' +
      'fica na auditoria (quem leu e quando, nunca o valor).',
  })
  wifi(@AtorAtual() ator: Ator, @Param('contratoId', ParseUUIDPipe) contratoId: string) {
    return this.aparelho.wifiAtual(ator, contratoId);
  }

  @Get(':contratoId/actions')
  @ApiOperation({ summary: 'Ações recentes no aparelho' })
  acoes(@AtorAtual() ator: Ator, @Param('contratoId', ParseUUIDPipe) contratoId: string) {
    return this.aparelho.listarDoContrato(ator, contratoId);
  }

  @Post(':contratoId/reboot')
  @LimiteDeTaxa({ limite: 4, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Reinicia o aparelho',
    description:
      'Ação destrutiva: derruba a conexão por ~2 min. Exige confirmação explícita, ' +
      'Idempotency-Key e respeita o intervalo de 15 minutos entre reinícios.',
  })
  reiniciar(
    @AtorAtual() ator: Ator,
    @Param('contratoId', ParseUUIDPipe) contratoId: string,
    @Body(new PipeZod(pedirReboot)) corpo: PedirReboot,
    @Headers('idempotency-key') chave?: string,
  ) {
    return this.aparelho.reiniciar(ator, contratoId, corpo, exigirChave(chave));
  }

  @Post(':contratoId/wifi-password')
  @LimiteDeTaxa({ limite: 6, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Troca a senha e/ou o nome das redes Wi-Fi',
    description:
      'A senha não é persistida nem registrada em log: o banco guarda apenas o ' +
      'sha256 do payload, que prova que houve troca, não qual foi.',
  })
  trocarSenha(
    @AtorAtual() ator: Ator,
    @Param('contratoId', ParseUUIDPipe) contratoId: string,
    @Body(new PipeZod(trocarSenhaDoWifi)) corpo: TrocarSenhaDoWifi,
    @Headers('idempotency-key') chave?: string,
  ) {
    return this.aparelho.trocarSenhaDoWifi(ator, contratoId, corpo, exigirChave(chave));
  }
}

@ApiTags('autoatendimento')
@Controller('contracts')
export class ContratoController {
  constructor(private readonly contratos: ContratoService) {}

  @Get()
  @ApiOperation({
    summary: 'Contratos do assinante',
    description:
      'O app precisa do id do contrato antes de qualquer botão de autoatendimento: ' +
      'as ações são todas endereçadas ao contrato, e a sessão só carrega o cliente.',
  })
  meus(@AtorAtual() ator: Ator) {
    return this.contratos.meus(ator);
  }
}

@ApiTags('autoatendimento')
@Controller('contracts')
export class LiberacaoController {
  constructor(private readonly liberacao: LiberacaoService) {}

  @Get(':contratoId/trust-release')
  @ApiOperation({
    summary: 'Saldo de liberações de 48 h',
    description: 'Mostrado ANTES de o cliente pedir, para ele não pedir e ouvir não.',
  })
  saldo(@AtorAtual() ator: Ator, @Param('contratoId', ParseUUIDPipe) contratoId: string) {
    return this.liberacao.saldo(ator, contratoId);
  }

  @Post(':contratoId/trust-release')
  @LimiteDeTaxa({ limite: 5, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Concede a liberação de 48 h',
    description:
      'Máximo de 3 por ano com carência de 30 dias (TODO(negócio): confirmar com o ' +
      'Financeiro). Duas chamadas simultâneas concedem uma só.',
  })
  conceder(
    @AtorAtual() ator: Ator,
    @Param('contratoId', ParseUUIDPipe) contratoId: string,
    @Body(new PipeZod(pedirLiberacao)) corpo: PedirLiberacao,
    @Headers('idempotency-key') chave?: string,
  ) {
    return this.liberacao.conceder(ator, contratoId, corpo, exigirChave(chave));
  }
}
