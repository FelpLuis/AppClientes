import { Module } from '@nestjs/common';
import { ChecadorDeServicos } from './checador';
import { ServicosController } from './servicos.controller';

/** "Caiu para todo mundo?": status dos apps mais usados, verificado pela UpDown. */
@Module({
  controllers: [ServicosController],
  providers: [ChecadorDeServicos],
})
export class ServicosModule {}
