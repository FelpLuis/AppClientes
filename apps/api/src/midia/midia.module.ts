import { Module } from '@nestjs/common';
import { ArmazenamentoService } from './armazenamento.service';
import { MidiaController } from './midia.controller';
import { MidiaService } from './midia.service';

@Module({
  controllers: [MidiaController],
  providers: [MidiaService, ArmazenamentoService],
  exports: [MidiaService, ArmazenamentoService],
})
export class MidiaModule {}
