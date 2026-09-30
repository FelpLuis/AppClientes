import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { AssinaturaDaMidiaGuard, AssinaturaDoNocGuard, NocController } from './noc.controller';
import { NocService } from './noc.service';
import { NocWorker } from './noc.worker';

/** Ponte com o chat do NOC. Ver `packages/contracts/src/noc.ts`. */
@Module({
  imports: [MidiaModule],
  controllers: [NocController],
  providers: [NocService, NocWorker, AssinaturaDoNocGuard, AssinaturaDaMidiaGuard],
  exports: [NocWorker],
})
export class NocModule {}
