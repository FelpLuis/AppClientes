import { Module } from '@nestjs/common';
import { ChaveDoOpaGuard, OpaController } from './opa.controller';
import { OpaService } from './opa.service';
import { OpaWorker } from './opa.worker';

/** Webchat do Opa!Suite ("Integrar aplicativo próprio"). Ver `webchat.ts`. */
@Module({
  controllers: [OpaController],
  providers: [OpaService, OpaWorker, ChaveDoOpaGuard],
  exports: [OpaWorker],
})
export class OpaModule {}
