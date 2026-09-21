import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { AparelhoWorker } from './aparelho.worker';
import { ConversaWorker } from './conversa.worker';
import { MidiaWorker } from './midia.worker';
import { OutboxRelay } from './outbox.relay';
import { VarreduraService } from './varredura.service';

@Module({
  imports: [MidiaModule],
  providers: [OutboxRelay, MidiaWorker, ConversaWorker, AparelhoWorker, VarreduraService],
  exports: [OutboxRelay],
})
export class WorkersModule {}
