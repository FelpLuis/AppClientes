import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  consultaDoClube,
  darBaixaNoCupom,
  loginParceiro,
  resgatarCupom,
} from '@updown/contracts';
import type {
  ConsultaDoClube,
  DarBaixaNoCupom,
  LoginParceiro,
  ResgatarCupom,
} from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { AtorAtual, Publico } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { SoCliente, SoParceiro } from '../comum/papel.guard';
import { PipeZod } from '../comum/pipe-zod';
import { ClubeService } from './clube.service';
import { ParceiroAuthService } from './parceiro-auth.service';
import { ParceiroService } from './parceiro.service';

@ApiTags('clube')
@Controller('club')
export class ClubeController {
  constructor(private readonly clube: ClubeService) {}

  @Get('offers')
  @SoCliente()
  @ApiOperation({
    summary: 'Ofertas do clube, por categoria ou busca',
    description:
      'Cada cartão já diz se o cliente pode resgatar e, quando não pode, por quê — ' +
      'a cota que acabou e o cupom que ele já tem levam a ações diferentes.',
  })
  ofertas(@AtorAtual() ator: Ator, @Query(new PipeZod(consultaDoClube)) consulta: ConsultaDoClube) {
    return this.clube.ofertas(ator, consulta);
  }

  @Get('coupons')
  @SoCliente()
  @ApiOperation({ summary: 'Cupons deste cliente, com código e QR' })
  cupons(@AtorAtual() ator: Ator) {
    return this.clube.meusCupons(ator);
  }

  @Post('offers/:ofertaId/redeem')
  @SoCliente()
  @LimiteDeTaxa({ limite: 20, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Resgata um cupom da oferta',
    description:
      'A cota total e a cota por cliente são aplicadas por constraint no banco ' +
      '(§10): dois toques simultâneos não furam a cota, e o segundo vira 409.',
  })
  resgatar(
    @AtorAtual() ator: Ator,
    @Param('ofertaId', ParseUUIDPipe) ofertaId: string,
    @Body(new PipeZod(resgatarCupom)) _corpo: ResgatarCupom,
  ) {
    return this.clube.resgatar(ator, ofertaId);
  }
}

/**
 * Painel do parceiro. Rota separada de propósito: `/partner/*` nunca compartilha
 * guard nem serviço com `/staff/*`, e a separação fica visível na URL.
 */
@ApiTags('clube')
@Controller('partner')
export class ParceiroController {
  constructor(
    private readonly auth: ParceiroAuthService,
    private readonly parceiro: ParceiroService,
  ) {}

  @Post('login')
  @Publico()
  @LimiteDeTaxa({ limite: 10, janelaSegundos: 900 })
  @ApiOperation({ summary: 'Entrada do parceiro do clube' })
  entrar(@Body(new PipeZod(loginParceiro)) corpo: LoginParceiro) {
    return this.auth.entrar(corpo);
  }

  @Get('panel')
  @SoParceiro()
  @ApiOperation({ summary: 'Ofertas do parceiro, emissão e conversão' })
  painel(@AtorAtual() ator: Ator) {
    return this.parceiro.painel(ator);
  }

  @Get('coupons')
  @SoParceiro()
  @ApiOperation({
    summary: 'Cupons das ofertas deste parceiro',
    description: 'Primeiro nome e código. Documento, telefone e endereço não existem aqui.',
  })
  cupons(@AtorAtual() ator: Ator, @Query('oferta') oferta?: string) {
    return this.parceiro.cupons(ator, oferta);
  }

  @Post('coupons/redeem')
  @SoParceiro()
  @LimiteDeTaxa({ limite: 120, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Dá baixa no cupom, por código ou QR',
    description: 'Ação sensível: entra no audit_log como `coupon.redeem` (invariante 1).',
  })
  darBaixa(@AtorAtual() ator: Ator, @Body(new PipeZod(darBaixaNoCupom)) corpo: DarBaixaNoCupom) {
    return this.parceiro.darBaixa(ator, corpo.codigo);
  }
}
