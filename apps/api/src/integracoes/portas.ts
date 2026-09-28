/**
 * Fronteira com os sistemas externos (§3.3, padrão anti-corrupção).
 *
 * O domínio só conhece estas interfaces. Trocar de ERP ou de ACS é implementar a
 * interface, não reescrever o caso de uso — e é por isso que os nomes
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

/**
 * O motivo de a ONU estar fora do ar, como a OLT viu. Quem sabe disso é a OLT, não
 * o ACS: sem luz na fibra ou sem energia, a ONU simplesmente para de falar com ele.
 */
export type MotivoForaDoAr = 'sem_sinal' | 'sem_energia' | 'desconhecido';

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
   * As redes principais (2,4 e 5 GHz) como estão agora no aparelho, lidas na hora.
   *
   * A senha volta para quem chamou e para ali: quem implementar **não pode**
   * persistir nem registrar em log (invariante 2 do CLAUDE.md).
   */
  lerWifi(contratoId: string): Promise<RedeWifiNoAparelho[]>;
  /**
   * Troca senha e/ou nome das redes, tudo numa tarefa só no aparelho.
   *
   * A senha chega aqui e para aqui: mesma regra de `lerWifi`.
   */
  configurarWifi(contratoId: string, mudanca: MudancaDeWifi): Promise<ResultadoDeTarefa>;
}

export interface RedeWifiNoAparelho {
  faixa: '2,4 GHz' | '5 GHz';
  ssid: string | null;
  /** `null` quando o aparelho não devolve a senha na leitura. */
  senha: string | null;
}

/** O que muda no Wi-Fi. Campo ausente fica como está no aparelho. */
export interface MudancaDeWifi {
  senha?: string;
  ssid24?: string;
  ssid5?: string;
}

export interface SituacaoFinanceira {
  inadimplente: boolean;
  diasEmAtraso: number;
  valorEmAbertoCentavos: number;
  bloqueado: boolean;
  /** Sempre `false`: não há mais adaptador falso. Fica pelo APK já instalado. */
  simulado: boolean;
}

export interface ResultadoDeLiberacao {
  aceita: boolean;
  expiraEm: Date | null;
  protocoloNoIxc: string | null;
  motivo: string | null;
  /** Sempre `false`: não há mais adaptador falso. Fica pela coluna e pelo contrato. */
  simulado: boolean;
}

/** O que a Central do Assinante sabe sobre quem acabou de entrar. */
export interface ClienteDaCentral {
  /** `cliente.id` no IXC. É por ele que o espelho local se amarra ao ERP. */
  ixcId: string;
  nome: string;
  /** Só dígitos. */
  documento: string;
  email: string | null;
  telefone: string | null;
  endereco: string | null;
  ehEmpresa: boolean;
}

/**
 * Conferência da credencial da Central do Assinante.
 *
 * Porta separada do `IxcPort` porque o ciclo de vida é outro: situação financeira e
 * liberação de 48 h podem esperar numa fila (invariante 4), e login não pode. Quem
 * implementa esta porta responde **dentro** do ciclo de request, e é a única coisa
 * no sistema que tem essa licença — por decisão do negócio, registrada em
 * `docs/PROGRESSO.md`.
 */
export interface CentralPort {
  /**
   * `null` quando a credencial não confere. Erro de rede vira `FalhaDeIntegracao`:
   * "senha errada" e "não consegui perguntar" são respostas diferentes para o
   * cliente, e confundir as duas faz o app acusar de errado quem digitou certo.
   */
  autenticar(documento: string, senha: string): Promise<ClienteDaCentral | null>;
  /**
   * Troca a senha da Central — que é também a senha do app. **Escrita no ERP.**
   *
   * Quem implementa confere a senha atual antes de gravar e relê depois, porque o
   * que prova a troca é a senha nova conferir no IXC, não o IXC dizer "sucesso".
   * As duas senhas chegam aqui e param aqui: nem log, nem auditoria (invariante 2).
   */
  trocarSenha(documento: string, senhaAtual: string, senhaNova: string): Promise<ResultadoDaTrocaDeSenha>;
}

/**
 * - `trocada`: a senha nova confere no IXC.
 * - `senha_atual_nao_confere`: nada foi gravado.
 * - `incerta`: o IXC não respondeu à gravação nem à releitura. Pode ter trocado ou
 *   não — o cliente precisa ouvir isso, e não "deu certo" nem "deu errado".
 */
export type ResultadoDaTrocaDeSenha = 'trocada' | 'senha_atual_nao_confere' | 'incerta';

export interface FaturaNoIxc {
  id: string;
  /** AAAA-MM-DD. */
  vencimento: string;
  valorCentavos: number;
  valorEmAbertoCentavos: number;
  situacao: 'aberta' | 'vencida' | 'paga';
  pagaEm: string | null;
  linhaDigitavel: string | null;
}

export interface PixNoIxc {
  copiaECola: string;
  qrCodePngBase64: string | null;
  valorCentavos: number;
}

/** IXC: a fonte da verdade de contrato e financeiro. */
export interface IxcPort {
  situacaoFinanceira(contratoId: string): Promise<SituacaoFinanceira>;
  liberarSinalPor48h(contratoId: string, idempotencyKey: string): Promise<ResultadoDeLiberacao>;
  /** Faturas do contrato: as em aberto e as pagas mais recentes. */
  faturas(contratoId: string): Promise<FaturaNoIxc[]>;
  /**
   * PDF da 2ª via. Quem implementa **confere que a fatura é do contrato** antes de
   * gerar: sem isso, trocar o número na URL baixaria o boleto de outro cliente.
   * Fatura de outro contrato vira `FaturaDeOutroContrato`, e o serviço responde 404.
   */
  boletoPdf(contratoId: string, faturaId: string): Promise<Buffer>;
  /** PIX da fatura, com a mesma conferência de dono do boleto. */
  pix(contratoId: string, faturaId: string): Promise<PixNoIxc>;
}

/** A fatura pedida não é deste contrato (ou não existe). O serviço responde 404. */
export class FaturaDeOutroContrato extends Error {
  constructor() {
    super('fatura nao pertence ao contrato');
    this.name = 'FaturaDeOutroContrato';
  }
}

/** Erro de fronteira. O caso de uso decide o que dizer ao cliente. */
export class FalhaDeIntegracao extends Error {
  constructor(
    readonly sistema: 'ixc' | 'genieacs',
    readonly tipo:
      | 'timeout'
      | 'indisponivel'
      | 'circuito_aberto'
      | 'recusado'
      /**
       * O ACS respondeu, mas o aparelho não. É caso próprio porque a resposta ao
       * cliente é outra: "o problema está aí na sua casa" pede uma ação dele
       * (conferir se a ONU está ligada), e "estamos instáveis" pede que ele espere.
       * Confundir os dois é mandar o cliente esperar por algo que não vai mudar
       * sozinho.
       */
      | 'aparelho_offline'
      /** O ACS respondeu, mas não existe aparelho amarrado a este contrato. */
      | 'aparelho_desconhecido',
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'FalhaDeIntegracao';
  }

  /** Texto para o cliente: em português, sem citar o sistema que caiu. */
  get mensagemParaOCliente(): string {
    switch (this.tipo) {
      case 'circuito_aberto':
        return 'Este serviço está instável agora. Tente de novo em alguns minutos.';
      case 'aparelho_offline':
        return 'Seu aparelho não respondeu. Confira se ele está ligado e com as luzes ' +
          'acesas e tente de novo em alguns minutos.';
      case 'aparelho_desconhecido':
        return 'Não encontramos o seu aparelho no nosso sistema. Fale com o suporte que ' +
          'a gente resolve isso para você.';
      default:
        return 'Não conseguimos completar agora. Já estamos avisados e você pode tentar de novo.';
    }
  }
}

/** O texto do resultado da mudança de Wi-Fi. */
export function detalheDaMudancaDeWifi(mudanca: MudancaDeWifi): string {
  const nome = mudanca.ssid24 !== undefined || mudanca.ssid5 !== undefined;
  const senha = mudanca.senha !== undefined;
  if (nome && senha) return 'Nome e senha do Wi-Fi trocados.';
  if (nome) return 'Nome da rede trocado.';
  return 'Senha trocada em 2.4 GHz e 5 GHz.';
}
