import { Injectable, Logger } from '@nestjs/common';
import { config } from '../config/config';
import { FalhaDeIntegracao } from './portas';

/**
 * Cliente HTTP do NBI do GenieACS.
 *
 * O NBI é a porta 7557 (a 3000 é a interface web, e ela não serve para isto). Ele
 * fala JSON e não tem cliente oficial em Node: são três chamadas ao todo, e uma
 * dependência a mais para montar três URLs não se paga.
 *
 * Três coisas que não são detalhe:
 *
 * 1. **O corpo da tarefa nunca entra em log.** É por ele que a senha do Wi-Fi viaja
 *    (invariante 2 do CLAUDE.md). Este arquivo registra a operação e o status HTTP,
 *    nunca o que foi enviado. Nem em erro — principalmente em erro, que é quando dá
 *    vontade de "só desta vez" despejar o payload para entender.
 * 2. **`_id` de aparelho vai codificado na URL.** Ele tem a forma
 *    `202BC1-BM632w-0000001`, mas fabricante nenhum garante isso: serial com `/` ou
 *    `%` é comum, e concatenar cru monta outra URL, que atinge outro aparelho.
 * 3. **202 não é sucesso.** O NBI responde 202 quando aceitou a tarefa mas não
 *    conseguiu falar com o aparelho: ela fica guardada para o próximo informe. Quem
 *    tratar 202 como 200 diz ao cliente que a senha trocou enquanto ela não trocou.
 *    Aqui ele vira `aparelho_offline`.
 */
export interface TarefaNoAcs {
  name: 'reboot' | 'setParameterValues' | 'refreshObject';
  parameterValues?: [string, string, string][];
  objectName?: string;
}

/** O que sai de uma consulta: o JSON cru do aparelho, com valores aninhados. */
export type AparelhoNoAcs = Record<string, unknown>;

@Injectable()
export class GenieAcsHttp {
  private readonly logger = new Logger('genieacs-http');

  private base(): string {
    return config().GENIEACS_BASE_URL.replace(/\/+$/, '');
  }

  /**
   * `Basic base64(user:senha)`, ou nenhum cabeçalho quando o usuário está vazio.
   *
   * NBI atrás de firewall costuma subir sem autenticação. Mandar `Basic Og==`
   * (dois-pontos em base64, que é o que "usuário e senha vazios" vira) faz
   * instalação com autenticação ligada responder 401 com mensagem que não explica
   * nada — e instalação sem autenticação ignorar em silêncio. Melhor não mandar.
   */
  private cabecalhos(): Record<string, string> {
    const { GENIEACS_USER: usuario, GENIEACS_PASSWORD: senha } = config();
    const cabecalhos: Record<string, string> = { 'Content-Type': 'application/json' };
    if (usuario) {
      cabecalhos.Authorization = `Basic ${Buffer.from(`${usuario}:${senha}`).toString('base64')}`;
    }
    return cabecalhos;
  }

  /**
   * Consulta aparelhos. `projecao` limita os campos que voltam — sem ela o GenieACS
   * devolve a árvore TR-069 inteira, que passa de um megabyte por aparelho.
   */
  async consultar(
    consulta: Record<string, unknown>,
    projecao: string[],
  ): Promise<AparelhoNoAcs[]> {
    const url =
      `${this.base()}/devices/?query=${encodeURIComponent(JSON.stringify(consulta))}` +
      (projecao.length > 0 ? `&projection=${encodeURIComponent(projecao.join(','))}` : '');

    const resposta = await this.pedir(url, { method: 'GET', headers: this.cabecalhos() }, 'consulta');

    if (!resposta.ok) {
      this.logger.warn({ status: resposta.status }, 'GenieACS recusou a consulta');
      throw new FalhaDeIntegracao(
        'genieacs',
        resposta.status >= 500 ? 'indisponivel' : 'recusado',
        `GenieACS consulta: HTTP ${resposta.status}`,
      );
    }

    const corpo = (await resposta.json().catch(() => null)) as AparelhoNoAcs[] | null;
    // Consulta sem resultado devolve `[]`, e isso não é erro: é "não achei".
    // Quem decide o que fazer com zero aparelhos é o adaptador, não este cliente.
    return Array.isArray(corpo) ? corpo : [];
  }

  /**
   * Envia a tarefa e espera o aparelho executar (`connection_request`).
   *
   * Sem `connection_request` o NBI só enfileira, e a tarefa fica parada até o
   * próximo informe — que pode ser daqui a horas. Para o cliente que está olhando a
   * tela, "enfileirado" e "não aconteceu" são a mesma coisa.
   */
  async executarTarefa(idDoAparelho: string, tarefa: TarefaNoAcs, operacao: string): Promise<void> {
    // Sem `timeout` o NBI espera só 3 s pelo aparelho — pouco para uma ZTE ler o
    // ramo do Wi-Fi. Fica 1,5 s abaixo do nosso limite de rede, para a resposta do
    // ACS chegar antes de a gente desistir dela.
    const espera = Math.max(1000, config().GENIEACS_TIMEOUT_MS - 1500);
    const url =
      `${this.base()}/devices/${encodeURIComponent(idDoAparelho)}/tasks` +
      `?connection_request&timeout=${espera}`;

    const resposta = await this.pedir(
      url,
      {
        method: 'POST',
        headers: this.cabecalhos(),
        // O corpo pode conter a senha do Wi-Fi. Ele é montado aqui e não sai daqui.
        body: JSON.stringify(tarefa),
      },
      operacao,
    );

    // 200: o aparelho executou. 202: o ACS guardou para depois porque não alcançou
    // o aparelho — que para o cliente é um "não aconteceu" com nome bonito.
    if (resposta.status === 202) {
      this.logger.warn({ operacao }, 'GenieACS enfileirou: aparelho nao alcancado');
      // O 202 deixa a tarefa na fila, e ela roda no próximo informe do aparelho.
      // Se ficasse lá, o cliente leria "não deu certo" e minutos depois a senha
      // mudaria sozinha — com ele já tentando outra. "Não aconteceu" tem de ser
      // verdade, então a tarefa sai da fila.
      await this.cancelarPendente(resposta, operacao);
      throw new FalhaDeIntegracao(
        'genieacs',
        'aparelho_offline',
        `GenieACS ${operacao}: aparelho nao respondeu ao connection request`,
      );
    }

    if (!resposta.ok) {
      const detalhe = await resposta.text().catch(() => '');
      this.logger.warn({ operacao, status: resposta.status }, 'GenieACS recusou a tarefa');
      throw new FalhaDeIntegracao(
        'genieacs',
        resposta.status >= 500 ? 'indisponivel' : 'recusado',
        // O texto de erro do NBI cita o parâmetro recusado, nunca o valor — por isso
        // ele pode entrar na mensagem. Cortado em 200 caracteres para não arrastar
        // um stack trace inteiro do ACS para dentro do nosso log.
        `GenieACS ${operacao}: HTTP ${resposta.status} ${detalhe.slice(0, 200)}`.trim(),
      );
    }
  }

  /**
   * Tira da fila a tarefa que o NBI guardou com 202. O corpo da resposta é a
   * própria tarefa, com o `_id` dela.
   *
   * Melhor esforço: se a remoção falhar, o 202 continua sendo erro para o cliente,
   * e o log registra que sobrou tarefa pendente para alguém olhar.
   */
  private async cancelarPendente(resposta: Response, operacao: string): Promise<void> {
    const corpo = (await resposta.json().catch(() => null)) as { _id?: unknown } | null;
    const idDaTarefa = typeof corpo?._id === 'string' ? corpo._id : null;
    if (!idDaTarefa) {
      this.logger.error({ operacao }, 'tarefa enfileirada sem _id: pode executar depois');
      return;
    }
    try {
      const r = await this.pedir(
        `${this.base()}/tasks/${encodeURIComponent(idDaTarefa)}`,
        { method: 'DELETE', headers: this.cabecalhos() },
        operacao,
      );
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
    } catch (e) {
      this.logger.error(
        { operacao, erro: e instanceof Error ? e.message : String(e) },
        'nao consegui tirar a tarefa da fila: pode executar depois',
      );
    }
  }

  /** `fetch` com tempo limite e erro de rede já traduzido. */
  private async pedir(url: string, init: RequestInit, operacao: string): Promise<Response> {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(config().GENIEACS_TIMEOUT_MS) });
    } catch (erro) {
      const e = erro as Error;
      const tipo = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'indisponivel';
      // Só o tipo: a mensagem do fetch pode carregar a URL inteira, e a URL da
      // consulta carrega o login PPPoE do cliente.
      this.logger.warn({ operacao, tipo }, 'GenieACS nao respondeu');
      throw new FalhaDeIntegracao('genieacs', tipo, `GenieACS ${operacao}: ${tipo}`);
    }
  }
}
