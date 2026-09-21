/**
 * Fronteira com os sistemas externos (§3.3, padrão anti-corrupção).
 *
 * O domínio só conhece estas interfaces. Trocar o mock pelo IXC e pelo GenieACS reais
 * é implementar a interface, não reescrever o caso de uso — e é por isso que os nomes
 * aqui são do nosso negócio ("liberar sinal"), não do vocabulário deles
 * ("desbloqueio de confiança", "setParameterValues").
 */

export interface StatusDoAparelho {
  online: boolean;
  modelo: string;
  ultimaVezVisto: Date;
  sinalDbm: number | null;
  /** Nome da rede Wi-Fi. Nunca a senha. */
  ssid: string | null;
}

export interface ResultadoDeTarefa {
  tarefaId: string;
  aceita: boolean;
  detalhe: string;
}

/** GenieACS: o que mexe no aparelho do cliente. */
export interface GenieAcsPort {
  status(contratoId: string): Promise<StatusDoAparelho>;
  reiniciar(contratoId: string): Promise<ResultadoDeTarefa>;
  /**
   * Troca a senha nas duas faixas (2.4 e 5 GHz) de uma vez.
   *
   * A senha chega aqui e para aqui: quem implementar esta interface **não pode**
   * persistir nem registrar em log (invariante 2 do CLAUDE.md).
   */
  trocarSenhaDoWifi(contratoId: string, novaSenha: string): Promise<ResultadoDeTarefa>;
}

export interface SituacaoFinanceira {
  inadimplente: boolean;
  diasEmAtraso: number;
  valorEmAbertoCentavos: number;
  bloqueado: boolean;
}

export interface ResultadoDeLiberacao {
  aceita: boolean;
  expiraEm: Date | null;
  protocoloNoIxc: string | null;
  motivo: string | null;
}

/** IXC: a fonte da verdade de contrato e financeiro. */
export interface IxcPort {
  situacaoFinanceira(contratoId: string): Promise<SituacaoFinanceira>;
  liberarSinalPor48h(contratoId: string, idempotencyKey: string): Promise<ResultadoDeLiberacao>;
}

/** Erro de fronteira. O caso de uso decide o que dizer ao cliente. */
export class FalhaDeIntegracao extends Error {
  constructor(
    readonly sistema: 'ixc' | 'genieacs',
    readonly tipo: 'timeout' | 'indisponivel' | 'circuito_aberto' | 'recusado',
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'FalhaDeIntegracao';
  }

  /** Texto para o cliente: em português, sem citar o sistema que caiu. */
  get mensagemParaOCliente(): string {
    return this.tipo === 'circuito_aberto'
      ? 'Este serviço está instável agora. Tente de novo em alguns minutos.'
      : 'Não conseguimos completar agora. Já estamos avisados e você pode tentar de novo.';
  }
}
