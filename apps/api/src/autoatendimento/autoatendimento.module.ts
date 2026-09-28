import { Module } from '@nestjs/common';
import { AparelhoService } from './aparelho.service';
import {
  AparelhoController,
  ContratoController,
  LiberacaoController,
} from './autoatendimento.controller';
import { ContratoService } from './contrato.service';
import { LiberacaoService } from './liberacao.service';
import { BoletoController, FaturasController } from './faturas.controller';
import { FaturasService } from './faturas.service';

@Module({
  controllers: [
    ContratoController,
    AparelhoController,
    LiberacaoController,
    FaturasController,
    BoletoController,
  ],
  providers: [AparelhoService, ContratoService, LiberacaoService, FaturasService],
  exports: [AparelhoService, ContratoService, LiberacaoService],
})
export class AutoatendimentoModule {}
