import { Module } from '@nestjs/common';
import { VelocidadeController } from './velocidade.controller';

@Module({
  controllers: [VelocidadeController],
})
export class VelocidadeModule {}
