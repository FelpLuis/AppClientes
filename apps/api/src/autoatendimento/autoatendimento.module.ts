import { Module } from '@nestjs/common';
import { AparelhoService } from './aparelho.service';
import { AparelhoController, LiberacaoController } from './autoatendimento.controller';
import { LiberacaoService } from './liberacao.service';

@Module({
  controllers: [AparelhoController, LiberacaoController],
  providers: [AparelhoService, LiberacaoService],
  exports: [AparelhoService, LiberacaoService],
})
export class AutoatendimentoModule {}
