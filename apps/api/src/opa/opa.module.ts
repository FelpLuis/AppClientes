import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { ChaveDoOpaGuard, OpaController } from './opa.controller';
import { OpaService } from './opa.service';
import { OpaWorker } from './opa.worker';
import { VigiaDoOpa } from './vigia';

/** Webchat do Opa!Suite ("Integrar aplicativo próprio"). Ver `webchat.ts`. */
@Module({
  imports: [MidiaModule],
  controllers: [OpaController],
  providers: [OpaService, OpaWorker, VigiaDoOpa, ChaveDoOpaGuard],
  exports: [OpaWorker],
})
export class OpaModule {}
