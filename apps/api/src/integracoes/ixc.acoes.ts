import { Injectable, Logger } from '@nestjs/common';
import { config } from '../config/config';
import { FalhaDeIntegracao } from './portas';

export interface RespostaDeAcaoNoIxc {
  ok: boolean;
  /** O texto do IXC, já em português. */
  mensagem: string;
}

/**
 * **Escrita** no IXC — as únicas do sistema: o desbloqueio de confiança e a troca da
 * senha da Central, que regrava o cadastro do cliente.
 *
 * Classe própria, e não um método a mais no `IxcHttp`, porque as regras são outras:
 * o `IxcHttp` só lê e pode repetir à vontade; aqui cada chamada mexe no ERP de
 * produção de quem fatura. Então:
 *
 *  - **Nunca repete sozinha.** Um tempo esgotado não diz se o IXC executou ou não, e
 *    repetir um desbloqueio gasta o recurso do cliente de novo. Quem decide tentar
 *    outra vez é o cliente, e a idempotência fica no adaptador.
 *  - **Sem `ixcsoft: listar`.** É a ausência do cabeçalho que faz o POST ser ação.
 *  - O IXC responde 200 com `{type:'error'}` quando recusa: o status HTTP não basta.
 *  - **O corpo nunca entra em log**, nem no caminho de erro: o do cliente leva senha.
 *
 * Formato conferido em produção, contrato 14277, 23/09/2026:
 * `POST desbloqueio_confianca {"id":"<contrato>"}` →
 * `{"type":"success","message":"O CONTRATO FOI DESBLOQUEADO COM SUCESSO POR 1 DIA..."}`.
 */
@Injectable()
export class IxcAcoes {
  private readonly logger = new Logger('ixc-acoes');

  private autorizacao(): string {
    const token = config().IXC_TOKEN;
    const valor = token.includes(':') ? Buffer.from(token).toString('base64') : token;
    return `Basic ${valor}`;
  }

  async desbloqueioDeConfianca(ixcContratoId: string): Promise<RespostaDeAcaoNoIxc> {
    return this.enviar('POST', 'desbloqueio_confianca', { id: ixcContratoId }, {
      rotulo: 'desbloqueio_confianca',
      contexto: { contrato_ixc: ixcContratoId },
      // Em `timeout` o desbloqueio PODE ter acontecido. Fica no log para quem for
      // conferir no IXC; o cliente recebe "tente de novo", e na segunda vez o
      // adaptador vê o contrato já desbloqueado e não chama de novo.
      semResposta: 'desbloqueio sem resposta do IXC',
    });
  }

  /**
   * Regrava o cadastro do cliente (`PUT cliente/<id>`).
   *
   * **O PUT do IXC substitui o registro inteiro**: campo ausente no corpo vira campo
   * apagado no ERP. Por isso quem chama manda o registro COMPLETO, exatamente como
   * acabou de ler, com só o campo que muda trocado — nunca um corpo montado à mão.
   */
  async regravarCliente(
    ixcClienteId: string,
    registro: Record<string, unknown>,
  ): Promise<RespostaDeAcaoNoIxc> {
    return this.enviar('PUT', `cliente/${encodeURIComponent(ixcClienteId)}`, registro, {
      rotulo: 'cliente',
      contexto: { cliente_ixc: ixcClienteId },
      semResposta: 'regravacao de cliente sem resposta do IXC',
    });
  }

  private async enviar(
    metodo: 'POST' | 'PUT',
    caminho: string,
    corpo: unknown,
    log: { rotulo: string; contexto: Record<string, string>; semResposta: string },
  ): Promise<RespostaDeAcaoNoIxc> {
    const base = config().IXC_BASE_URL.replace(/\/+$/, '');
    let resposta: Response;
    try {
      resposta = await fetch(`${base}/${caminho}`, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', Authorization: this.autorizacao() },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(config().IXC_ACAO_TIMEOUT_MS),
      });
    } catch (erro) {
      const e = erro as Error;
      const tipo = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'indisponivel';
      this.logger.error({ ...log.contexto, tipo }, log.semResposta);
      throw new FalhaDeIntegracao('ixc', tipo, `IXC ${log.rotulo}: ${tipo}`);
    }

    if (!resposta.ok) {
      this.logger.warn({ ...log.contexto, status: resposta.status }, `IXC recusou ${log.rotulo}`);
      throw new FalhaDeIntegracao(
        'ixc',
        resposta.status >= 500 ? 'indisponivel' : 'recusado',
        `IXC ${log.rotulo}: HTTP ${resposta.status}`,
      );
    }

    const devolvido = (await resposta.json().catch(() => null)) as {
      type?: string;
      message?: string;
    } | null;
    if (!devolvido || (devolvido.type !== 'success' && devolvido.type !== 'error')) {
      throw new FalhaDeIntegracao('ixc', 'recusado', `IXC ${log.rotulo}: resposta ilegivel`);
    }
    return { ok: devolvido.type === 'success', mensagem: textoDoIxc(devolvido.message ?? '') };
  }
}

/**
 * O IXC escreve as mensagens em CAIXA ALTA e às vezes com HTML. Na tela do cliente
 * isso soa como grito; vira frase normal, sem tags.
 */
export function textoDoIxc(bruto: string): string {
  const semHtml = bruto.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (semHtml !== semHtml.toUpperCase()) return semHtml;
  const minusculo = semHtml.toLocaleLowerCase('pt-BR');
  // Primeira letra de cada frase de volta em maiúscula.
  return minusculo.replace(/(^|[.!?]\s+)(\p{L})/gu, (_m, antes: string, letra: string) =>
    antes + letra.toLocaleUpperCase('pt-BR'),
  );
}
