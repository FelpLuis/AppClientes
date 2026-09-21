import { Module } from '@nestjs/common';
import { AtendenteAuthService } from './atendente-auth.service';
import { AtendenteController } from './atendente.controller';
import { AuditoriaService } from './auditoria.service';

@Module({
  controllers: [AtendenteController],
  providers: [AtendenteAuthService, AuditoriaService],
  exports: [AtendenteAuthService, AuditoriaService],
})
export class AtendenteModule {}
