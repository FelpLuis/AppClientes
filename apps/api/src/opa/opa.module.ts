import { Module } from '@nestjs/common';
import { ChaveDoOpaGuard, OpaController } from './opa.controller';

/** Webchat do Opa!Suite ("Integrar aplicativo próprio"). Ver `opa.controller.ts`. */
@Module({
  controllers: [OpaController],
  providers: [ChaveDoOpaGuard],
})
export class OpaModule {}
