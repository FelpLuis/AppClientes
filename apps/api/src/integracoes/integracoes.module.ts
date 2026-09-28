import { Global, Module } from '@nestjs/common';
import { CentralRealNoIxc } from './central.real';
import { GenieAcsHttp } from './genieacs.http';
import { GenieAcsRealNoTr069 } from './genieacs.real';
import { IxcAcoes } from './ixc.acoes';
import { IxcCobranca } from './ixc.cobranca';
import { IxcFibra } from './ixc.fibra';
import { IxcHttp } from './ixc.http';
import { IxcRealNoErp } from './ixc.real';

/** Token de injeção: o domínio pede a PORTA, nunca a implementação. */
export const IXC = 'IxcPort';
export const GENIE_ACS = 'GenieAcsPort';
export const CENTRAL = 'CentralPort';

/**
 * Um adaptador por porta, e todos de verdade: login e financeiro no IXC, aparelho
 * no GenieACS por TR-069. Não há mais modo falso — a partida recusa subir sem o
 * endereço e o token de cada um (`config.ts`).
 */
@Global()
@Module({
  providers: [
    GenieAcsHttp,
    GenieAcsRealNoTr069,
    IxcHttp,
    IxcAcoes,
    IxcCobranca,
    IxcFibra,
    IxcRealNoErp,
    CentralRealNoIxc,
    { provide: GENIE_ACS, useExisting: GenieAcsRealNoTr069 },
    { provide: IXC, useExisting: IxcRealNoErp },
    { provide: CENTRAL, useExisting: CentralRealNoIxc },
  ],
  exports: [GENIE_ACS, IXC, CENTRAL, IxcFibra],
})
export class IntegracoesModule {}
