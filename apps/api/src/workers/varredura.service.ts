import { Injectable, Logger } from '@nestjs/common';

export type ResultadoVarredura = { limpo: true } | { limpo: false; ameaca: string };

/**
 * Varredura antivirus da midia (§6.4, item 3).
 *
 * MOCK NESTA VERSAO — como o IxcAdapter e o GenieAcsAdapter. Nao ha ClamAV no
 * compose, e fingir que ha seria pior do que dizer que nao ha: alguem levaria para
 * producao achando que o arquivo foi varrido.
 *
 * O que ele faz de verdade: recusa assinatura de executavel e o arquivo de teste
 * EICAR, que e o padrao da industria para conferir se o caminho de recusa funciona.
 * Trocar pelo ClamAV real e implementar esta interface, nao reescrever o worker.
 */
@Injectable()
export class VarreduraService {
  private readonly logger = new Logger('varredura');

  /** Assinatura oficial de teste do EICAR, montada em pedacos para nao virar alarme falso no repositorio. */
  private readonly eicar = [
    'X5O!P%@AP[4',
    String.fromCharCode(92) + 'PZX54(P^)7CC)7}',
    '$EICAR-STANDARD-',
    'ANTIVIRUS-TEST-FILE!$H+H*',
  ].join('');

  async varrer(conteudo: Buffer): Promise<ResultadoVarredura> {
    const inicio = conteudo.subarray(0, 256).toString('latin1');

    if (inicio.includes(this.eicar)) return { limpo: false, ameaca: 'EICAR-Test-File' };
    if (conteudo.subarray(0, 2).toString('latin1') === 'MZ') {
      return { limpo: false, ameaca: 'Executavel-Windows' };
    }
    if (conteudo.subarray(0, 4).toString('latin1') === '\x7fELF') {
      return { limpo: false, ameaca: 'Executavel-Linux' };
    }

    this.logger.debug('varredura simulada (DEMO): nenhum antivirus real neste ambiente');
    return { limpo: true };
  }
}
