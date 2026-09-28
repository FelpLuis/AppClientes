import { Module } from '@nestjs/common';
import { AtendenteAuthService } from './atendente-auth.service';
import { AtendenteController } from './atendente.controller';
import { AtendentesService } from './atendentes.service';
import { AuditoriaService } from './auditoria.service';
import { PapeisService } from './papeis.service';

@Module({
  controllers: [AtendenteController],
  providers: [AtendenteAuthService, AtendentesService, AuditoriaService, PapeisService],
  exports: [AtendenteAuthService, AtendentesService, AuditoriaService],
})
export class AtendenteModule {}
