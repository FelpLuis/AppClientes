import { Module } from '@nestjs/common';
import { AparelhoService } from './aparelho.service';
import {
  AparelhoController,
  ContratoController,
  LiberacaoController,
} from './autoatendimento.controller';
import { ContratoService } from './contrato.service';
import { LiberacaoService } from './liberacao.service';

@Module({
  controllers: [ContratoController, AparelhoController, LiberacaoController],
  providers: [AparelhoService, ContratoService, LiberacaoService],
  exports: [AparelhoService, ContratoService, LiberacaoService],
})
export class AutoatendimentoModule {}
