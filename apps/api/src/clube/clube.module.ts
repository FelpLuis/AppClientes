import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { ClubeController, ParceiroController } from './clube.controller';
import { ClubeService } from './clube.service';
import { ParceiroAuthService } from './parceiro-auth.service';
import { ParceiroService } from './parceiro.service';

/** MidiaModule entra pelo `ArmazenamentoService`: o logo do parceiro é URL pré-assinada. */
@Module({
  imports: [MidiaModule],
  controllers: [ClubeController, ParceiroController],
  providers: [ClubeService, ParceiroService, ParceiroAuthService],
  exports: [ClubeService],
})
export class ClubeModule {}
