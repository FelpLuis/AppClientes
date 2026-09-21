import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { converterIndicacao, registrarIndicacao } from '@updown/contracts';
import type { ConverterIndicacao, RegistrarIndicacao } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { AtorAtual } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { ExigePermissao, SoCliente } from '../comum/papel.guard';
import { PipeZod } from '../comum/pipe-zod';
import { IndicacaoService } from './indicacao.service';

@ApiTags('engajamento')
@Controller('referrals')
export class IndicacaoController {
  constructor(private readonly indicacao: IndicacaoService) {}

  @Get()
  @SoCliente()
  @ApiOperation({
    summary: 'Código, link e acompanhamento das indicações',
    description: '"3 indicações · 1 virou cliente · R$ 50 de crédito" (§12).',
  })
  painel(@AtorAtual() ator: Ator) {
    return this.indicacao.painel(ator);
  }

  @Post()
  @SoCliente()
  // Limite baixo: cadastrar lista telefônica é o padrão de abuso deste programa, e
  // ele aparece como rajada muito antes de bater no limite mensal.
  @LimiteDeTaxa({ limite: 12, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Registra uma indicação',
    description:
      'O documento vira `doc_hash` na borda e o valor em claro não é persistido ' +
      'nem registrado em log — quem foi indicado ainda não é cliente (§12).',
  })
  registrar(
    @AtorAtual() ator: Ator,
    @Body(new PipeZod(registrarIndicacao)) corpo: RegistrarIndicacao,
  ) {
    return this.indicacao.registrar(ator, corpo);
  }
}

/**
 * Conversão da indicação.
 *
 * Em produção é o webhook do IXC que chama isto ("contrato ativado", "fatura paga").
 * Enquanto não há credencial de homologação, o console dispara — mesmo caso de uso,
 * mesma regra, mesma auditoria.
 */
@ApiTags('engajamento')
@Controller('staff/referrals')
export class IndicacaoDoConsoleController {
  constructor(private readonly indicacao: IndicacaoService) {}

  @Post('convert')
  @ExigePermissao('referral.convert')
  @ApiOperation({
    summary: 'Converte uma indicação e credita a recompensa',
    description:
      'Crédito só com contrato ativo E primeira fatura paga. Sem a segunda ' +
      'condição, indicação circular vira dinheiro (§12).',
  })
  converter(
    @AtorAtual() ator: Ator,
    @Body(new PipeZod(converterIndicacao)) corpo: ConverterIndicacao,
  ) {
    return this.indicacao.converter(ator, corpo);
  }
}
