import { Module } from '@nestjs/common';
import { MensagensService } from '../mensagens/mensagens.service';
import { MidiaModule } from '../midia/midia.module';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [MidiaModule],
  controllers: [TicketsController],
  providers: [TicketsService, MensagensService],
  exports: [TicketsService, MensagensService],
})
export class TicketsModule {}
