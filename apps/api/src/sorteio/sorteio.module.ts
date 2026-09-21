import { Module } from '@nestjs/common';
import { SorteioController } from './sorteio.controller';
import { SorteioService } from './sorteio.service';

@Module({ controllers: [SorteioController], providers: [SorteioService] })
export class SorteioModule {}
