import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { SorteioController, SorteioDoConsoleController } from './sorteio.controller';
import { SorteioService } from './sorteio.service';

/** MidiaModule entra pela foto do prêmio e pelo CSV do snapshot no MinIO. */
@Module({
  imports: [MidiaModule],
  controllers: [SorteioController, SorteioDoConsoleController],
  providers: [SorteioService],
  exports: [SorteioService],
})
export class SorteioModule {}
