import { Global, Module } from '@nestjs/common';
import { GenieAcsMock } from './genieacs.mock';
import { IxcMock } from './ixc.mock';

/** Token de injeção: o domínio pede a PORTA, nunca a implementação. */
export const IXC = 'IxcPort';
export const GENIE_ACS = 'GenieAcsPort';

/**
 * Trocar o mock pelo real é mudar a classe aqui, e só aqui.
 *
 * Os dois `useClass` abaixo são o ponto de virada: `IXC_MODE=real` e
 * `GENIEACS_MODE=real` no `.env` indicam a intenção, e a fábrica escolhe. Enquanto as
 * implementações reais não existem, o modo `real` falha na partida em vez de subir
 * uma API que promete falar com o IXC e não fala.
 */
@Global()
@Module({
  providers: [
    GenieAcsMock,
    IxcMock,
    { provide: GENIE_ACS, useExisting: GenieAcsMock },
    { provide: IXC, useExisting: IxcMock },
  ],
  exports: [GENIE_ACS, IXC, GenieAcsMock, IxcMock],
})
export class IntegracoesModule {}
