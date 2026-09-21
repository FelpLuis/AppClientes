import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { config } from '../config/config';
import { Disjuntor } from './disjuntor';
import { FalhaDeIntegracao, type GenieAcsPort, type ResultadoDeTarefa, type StatusDoAparelho } from './portas';

interface EstadoDoAparelho {
  online: boolean;
  voltaEm: number | null;
  ssid: string;
  modelo: string;
  ultimaVezVisto: Date;
}

const MODELOS = ['Huawei EG8145V5', 'ZTE F670L', 'Nokia G-140W-C', 'Intelbras TWIBI'];

/**
 * GenieACS **falso** — como o CLAUDE.md manda, com latência e falha simuladas atrás
 * da mesma interface que a versão real vai usar.
 *
 * O que ele imita de verdade: o reboot derruba o aparelho por 90 s e ele volta
 * sozinho. Isso importa porque a UI precisa mostrar o aparelho caindo e voltando —
 * se ele "reiniciasse" instantaneamente, a tela mentiria sobre o que o cliente vai
 * viver de fato.
 *
 * TODO: a implementação real chama `Reboot` e `setParameterValues` em
 * `InternetGatewayDevice.LANDevice.1.WLANConfiguration.{1,5}` (2.4 e 5 GHz juntos).
 * Ela substitui esta classe no módulo; nada mais muda.
 */
@Injectable()
export class GenieAcsMock implements GenieAcsPort {
  private readonly logger = new Logger('genieacs-mock');
  private readonly disjuntor = new Disjuntor('genieacs');
  private readonly aparelhos = new Map<string, EstadoDoAparelho>();

  private estadoDe(contratoId: string): EstadoDoAparelho {
    let estado = this.aparelhos.get(contratoId);
    if (!estado) {
      // Determinístico pelo id do contrato: o mesmo contrato mostra sempre o mesmo
      // modelo, em vez de trocar de aparelho a cada consulta na demonstração.
      const semente = [...contratoId].reduce((a, c) => a + c.charCodeAt(0), 0);
      estado = {
        online: true,
        voltaEm: null,
        ssid: `UpDown-${contratoId.slice(0, 4).toUpperCase()}`,
        modelo: MODELOS[semente % MODELOS.length]!,
        ultimaVezVisto: new Date(),
      };
      this.aparelhos.set(contratoId, estado);
    }

    if (estado.voltaEm !== null && Date.now() >= estado.voltaEm) {
      estado.online = true;
      estado.voltaEm = null;
      estado.ultimaVezVisto = new Date();
    }
    return estado;
  }

  private async simularRede(): Promise<void> {
    const { MOCK_LATENCY_MS_MIN: min, MOCK_LATENCY_MS_MAX: max, MOCK_FAILURE_RATE: falha } = config();
    await new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));
    if (Math.random() < falha) {
      throw new FalhaDeIntegracao('genieacs', 'indisponivel', 'aparelho nao respondeu (simulado)');
    }
  }

  async status(contratoId: string): Promise<StatusDoAparelho> {
    return this.disjuntor.executar('status', async () => {
      await this.simularRede();
      const e = this.estadoDe(contratoId);
      return {
        online: e.online,
        modelo: e.modelo,
        ultimaVezVisto: e.ultimaVezVisto,
        sinalDbm: e.online ? -(45 + Math.floor(Math.random() * 25)) : null,
        ssid: e.ssid,
      };
    });
  }

  async reiniciar(contratoId: string): Promise<ResultadoDeTarefa> {
    return this.disjuntor.executar('reboot', async () => {
      await this.simularRede();
      const e = this.estadoDe(contratoId);
      e.online = false;
      // 90 s fora do ar: perto do tempo real de um ONU reiniciando, e tempo bastante
      // para a demonstração mostrar a queda e a volta.
      e.voltaEm = Date.now() + 90_000;

      this.logger.log({ contrato: contratoId }, 'reboot simulado: aparelho cai por 90 s');
      return {
        tarefaId: randomUUID(),
        aceita: true,
        detalhe: 'Reinício enviado ao aparelho.',
      };
    });
  }

  async trocarSenhaDoWifi(contratoId: string, novaSenha: string): Promise<ResultadoDeTarefa> {
    return this.disjuntor.executar('wifi', async () => {
      await this.simularRede();
      const e = this.estadoDe(contratoId);
      e.ultimaVezVisto = new Date();

      // A senha chega até aqui e para aqui. Nada de `logger.log({ novaSenha })`:
      // registramos o tamanho, que serve para diagnóstico e não vaza nada.
      this.logger.log(
        { contrato: contratoId, caracteres: novaSenha.length },
        'senha do Wi-Fi trocada nas duas faixas (simulado)',
      );

      return {
        tarefaId: randomUUID(),
        aceita: true,
        detalhe: 'Senha trocada em 2.4 GHz e 5 GHz.',
      };
    });
  }

  /** Só para teste e demonstração: força o aparelho a um estado conhecido. */
  definirEstado(contratoId: string, online: boolean): void {
    const e = this.estadoDe(contratoId);
    e.online = online;
    e.voltaEm = online ? null : Date.now() + 90_000;
  }
}
