import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { ConexoesDoOpa } from './conexoes';
import { ChaveDoOpaGuard, OpaController } from './opa.controller';
import { OpaService } from './opa.service';
import { OpaWorker } from './opa.worker';
import { VigiaDoOpa } from './vigia';

/** Webchat do Opa!Suite ("Integrar aplicativo próprio"). Ver `webchat.ts`. */
@Module({
  imports: [MidiaModule],
  controllers: [OpaController],
  providers: [OpaService, OpaWorker, ConexoesDoOpa, VigiaDoOpa, ChaveDoOpaGuard],
  exports: [OpaWorker, ConexoesDoOpa],
})
export class OpaModule {}
