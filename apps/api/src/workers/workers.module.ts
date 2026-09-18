import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { ConversaWorker } from './conversa.worker';
import { MidiaWorker } from './midia.worker';
import { OutboxRelay } from './outbox.relay';
import { VarreduraService } from './varredura.service';

@Module({
  imports: [MidiaModule],
  providers: [OutboxRelay, MidiaWorker, ConversaWorker, VarreduraService],
  exports: [OutboxRelay],
})
export class WorkersModule {}
