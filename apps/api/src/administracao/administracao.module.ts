import { Module } from '@nestjs/common';
import { MidiaModule } from '../midia/midia.module';
import { SorteioModule } from '../sorteio/sorteio.module';
import { AdministracaoController } from './administracao.controller';
import { CampanhasController } from './campanhas.controller';
import { CampanhasService } from './campanhas.service';
import { ClubeDoPainelService } from './clube.service';
import { EngajamentoDoPainelService } from './engajamento.service';
import { PlanosDoPainelService } from './planos.service';
import { VideosDoPainelService } from './videos.service';

/**
 * Painel de administrador do app: planos, vídeos, clube, indicações, criação de sorteios e
 * campanhas da home.
 */
@Module({
  imports: [MidiaModule, SorteioModule],
  controllers: [AdministracaoController, CampanhasController],
  providers: [
    VideosDoPainelService,
    ClubeDoPainelService,
    EngajamentoDoPainelService,
    CampanhasService,
    PlanosDoPainelService,
  ],
})
export class AdministracaoModule {}
