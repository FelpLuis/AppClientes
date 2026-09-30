import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { NocModule } from '../noc/noc.module';
import { NotificacoesWorker } from '../notificacoes/notificacoes.worker';
import { TicketsModule } from '../tickets/tickets.module';
import { AparelhoWorker } from './aparelho.worker';
import { ConversaWorker } from './conversa.worker';
import { MidiaWorker } from './midia.worker';
import { OutboxRelay } from './outbox.relay';
import { VarreduraService } from './varredura.service';

@Module({
  // TicketsModule: o worker de mídia reenvia a mensagem quando o anexo é liberado.
  // NocModule: o espelho dos chamados no chat do NOC.
  imports: [MidiaModule, TicketsModule, NocModule],
  providers: [OutboxRelay, MidiaWorker, ConversaWorker, AparelhoWorker, NotificacoesWorker, VarreduraService],
  exports: [OutboxRelay, NotificacoesWorker],
})
export class WorkersModule {}
