import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { TicketsModule } from '../tickets/tickets.module';
import { ConteudoController } from './conteudo.controller';
import { ConteudoService } from './conteudo.service';

/** TicketsModule entra pelo botão "quero este plano", que abre chamado em vendas. */
@Module({
  imports: [MidiaModule, TicketsModule],
  controllers: [ConteudoController],
  providers: [ConteudoService],
})
export class ConteudoModule {}
