import { Injectable, Logger } from '@nestjs/common';
import { config } from '../config/config';
import { IxcHttp } from './ixc.http';
import type { MotivoForaDoAr } from './portas';

/**
 * Por que a ONU caiu, lido do módulo fibra do IXC.
 *
 * O GenieACS só sabe "faz tempo que não falo com o aparelho": LOS e falta de energia
 * derrubam a ONU do mesmo jeito para ele. Quem distingue é a OLT (fase `LOS` ou
 * `DyingGasp` na ZTE), e o IXC guarda o que coletou dela no cadastro de fibra do
 * cliente.
 *
 * **Desligado por padrão, e é de propósito** — o mesmo motivo do sinal em
 * `genieacs.real.ts`: o nome do campo e os valores que ele assume dependem de como
 * o IXC deste provedor coleta a OLT. Dizer "sem energia" para quem teve a fibra
 * cortada manda o cliente para o disjuntor em vez de chamar o técnico. Sem
 * `IXC_FIBRA_CAMPO_STATUS`, a resposta é sempre `desconhecido`, e a tela diz só
 * "sem conexão".
 * TODO(negócio): confirmar no IXC a tabela, o campo e os valores de LOS e dying gasp.
 */
@Injectable()
export class IxcFibra {
  private readonly logger = new Logger('ixc-fibra');

  constructor(private readonly ixc: IxcHttp) {}

  async motivoForaDoAr(ixcContractId: string): Promise<MotivoForaDoAr> {
    const { IXC_FIBRA_TABELA: tabela, IXC_FIBRA_CAMPO_STATUS: campo } = config();
    if (!campo) return 'desconhecido';

    try {
      const { registros } = await this.ixc.listar<Record<string, unknown>>({
        tabela,
        campo: 'id_contrato',
        valor: ixcContractId,
        porPagina: 5,
        // Curto: é complemento de uma tela que já tem a resposta do ACS. Esperar o
        // IXC não pode segurar o "sem conexão" que já sabemos.
        timeoutMs: 4000,
      });
      for (const r of registros) {
        const motivo = classificarStatusDaOnu(String(r[campo] ?? ''));
        if (motivo !== 'desconhecido') return motivo;
      }
      return 'desconhecido';
    } catch {
      this.logger.warn({ tabela }, 'status da ONU no IXC indisponivel');
      return 'desconhecido';
    }
  }
}

/**
 * O texto que a OLT/IXC usa → o nosso motivo.
 *
 * Energia é conferida antes de LOS: a ZTE registra `DyingGasp` e, logo depois, pode
 * também marcar perda de sinal — mas quem avisou que ia apagar foi a energia.
 */
export function classificarStatusDaOnu(bruto: string): MotivoForaDoAr {
  const valor = bruto.trim().toLowerCase();
  if (!valor) return 'desconhecido';
  if (/dying|gasp|\bdgi\b|energia|power ?off/.test(valor)) return 'sem_energia';
  if (/\blos\b|\blosi\b|\blofi\b|sem sinal|sem luz|link ?loss/.test(valor)) return 'sem_sinal';
  return 'desconhecido';
}
