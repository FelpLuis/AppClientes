import { Logger } from '@nestjs/common';
import { FalhaDeIntegracao } from './portas';

type Estado = 'fechado' | 'aberto' | 'meio_aberto';

export interface RegraDoDisjuntor {
  /** Falhas seguidas até abrir (§3.3: 5 em 30 s). */
  falhasParaAbrir: number;
  janelaDeFalhasMs: number;
  /** Quanto fica aberto antes de deixar passar uma tentativa (§3.3: 60 s). */
  esperaParaMeioAbertoMs: number;
  timeoutMs: number;
}

export const REGRA_PADRAO: RegraDoDisjuntor = {
  falhasParaAbrir: 5,
  janelaDeFalhasMs: 30_000,
  esperaParaMeioAbertoMs: 60_000,
  // §3.3: 10 s no total. Agressivo de propósito — o cliente está olhando a tela.
  timeoutMs: 10_000,
};

/**
 * Disjuntor com timeout (§3.3).
 *
 * Existe agora, e não "quando o IXC cair em produção": o comportamento do sistema com
 * a integração fora do ar precisa ser demonstrável. Sem ele, o IXC lento vira fila de
 * requisições presas, e a fila presa vira a API inteira lenta.
 */
export class Disjuntor {
  private readonly logger: Logger;
  private estado: Estado = 'fechado';
  private falhas: number[] = [];
  private abertoDesde = 0;

  constructor(
    private readonly nome: 'ixc' | 'genieacs',
    private readonly regra: RegraDoDisjuntor = REGRA_PADRAO,
  ) {
    this.logger = new Logger(`disjuntor:${nome}`);
  }

  get estadoAtual(): Estado {
    return this.estado;
  }

  async executar<T>(operacao: string, tarefa: () => Promise<T>): Promise<T> {
    this.reavaliar();

    if (this.estado === 'aberto') {
      // Recusa imediata: melhor um "tente em alguns minutos" na hora do que o cliente
      // esperando 10 segundos por algo que já sabemos que vai falhar.
      throw new FalhaDeIntegracao(
        this.nome,
        'circuito_aberto',
        `${this.nome} indisponivel; circuito aberto em ${operacao}`,
      );
    }

    try {
      const resultado = await this.comTimeout(tarefa(), operacao);
      this.aoDarCerto();
      return resultado;
    } catch (erro) {
      this.aoFalhar();
      if (erro instanceof FalhaDeIntegracao) throw erro;
      throw new FalhaDeIntegracao(
        this.nome,
        'indisponivel',
        erro instanceof Error ? erro.message : String(erro),
      );
    }
  }

  private async comTimeout<T>(promessa: Promise<T>, operacao: string): Promise<T> {
    let relogio: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promessa,
        new Promise<never>((_, rejeitar) => {
          relogio = setTimeout(
            () =>
              rejeitar(
                new FalhaDeIntegracao(
                  this.nome,
                  'timeout',
                  `${operacao} passou de ${this.regra.timeoutMs} ms`,
                ),
              ),
            this.regra.timeoutMs,
          );
        }),
      ]);
    } finally {
      if (relogio) clearTimeout(relogio);
    }
  }

  private reavaliar(): void {
    if (this.estado !== 'aberto') return;
    if (Date.now() - this.abertoDesde >= this.regra.esperaParaMeioAbertoMs) {
      this.estado = 'meio_aberto';
      this.logger.log('meio aberto: deixando passar uma tentativa');
    }
  }

  private aoDarCerto(): void {
    if (this.estado === 'meio_aberto') {
      this.logger.log('voltou a funcionar; circuito fechado');
    }
    this.estado = 'fechado';
    this.falhas = [];
  }

  private aoFalhar(): void {
    const agora = Date.now();
    this.falhas = [...this.falhas.filter((t) => agora - t < this.regra.janelaDeFalhasMs), agora];

    // Uma falha no meio-aberto reabre na hora: se ainda não voltou, não adianta
    // mandar mais gente esperar.
    if (this.estado === 'meio_aberto' || this.falhas.length >= this.regra.falhasParaAbrir) {
      this.estado = 'aberto';
      this.abertoDesde = agora;
      this.falhas = [];
      this.logger.warn(
        { espera: this.regra.esperaParaMeioAbertoMs },
        'circuito aberto: parando de chamar por um tempo',
      );
    }
  }

  /** Só para teste: volta ao estado inicial. */
  reiniciar(): void {
    this.estado = 'fechado';
    this.falhas = [];
    this.abertoDesde = 0;
  }
}
