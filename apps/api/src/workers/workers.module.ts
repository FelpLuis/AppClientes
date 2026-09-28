import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { TicketsModule } from '../tickets/tickets.module';
import { AparelhoWorker } from './aparelho.worker';
import { ConversaWorker } from './conversa.worker';
import { MidiaWorker } from './midia.worker';
import { OutboxRelay } from './outbox.relay';
import { VarreduraService } from './varredura.service';

@Module({
  // TicketsModule: o worker de mídia reenvia a mensagem quando o anexo é liberado.
  imports: [MidiaModule, TicketsModule],
  providers: [OutboxRelay, MidiaWorker, ConversaWorker, AparelhoWorker, VarreduraService],
  exports: [OutboxRelay],
})
export class WorkersModule {}
