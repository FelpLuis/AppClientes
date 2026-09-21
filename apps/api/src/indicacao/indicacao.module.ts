import { Module } from '@nestjs/common';
import { IndicacaoController, IndicacaoDoConsoleController } from './indicacao.controller';
import { IndicacaoService } from './indicacao.service';

@Module({
  controllers: [IndicacaoController, IndicacaoDoConsoleController],
  providers: [IndicacaoService],
  exports: [IndicacaoService],
})
export class IndicacaoModule {}
