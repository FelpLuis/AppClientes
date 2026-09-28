import { Injectable, Logger } from '@nestjs/common';
import { config } from '../config/config';
import { FalhaDeIntegracao } from './portas';

/**
 * Cliente HTTP do webservice v1 do IXC.
 *
 * O protocolo é o mesmo que o coletor do NOC (`Topologia-NOC.github.io`) já usa em
 * produção contra este IXC, e foi copiado de lá de propósito: uma segunda
 * interpretação do mesmo webservice é uma segunda chance de errar.
 *
 * Duas coisas que não são detalhe:
 *
 * 1. **`ixcsoft: listar` é obrigatório.** Sem esse cabeçalho, o IXC entende o POST
 *    como INSERÇÃO e cria registro no ERP do provedor. Por isso ele não é parâmetro
 *    de nada: está fixo no único ponto que monta requisição.
 * 2. **Este cliente só lê.** Ação de escrita no IXC (desbloqueio de confiança,
 *    alteração de cadastro) mexe no sistema de produção de quem fatura, e não entra
 *    aqui de carona — quando existir, vai em classe própria, com auditoria e
 *    idempotência, e com a decisão tomada por escrito.
 */
export interface ConsultaIxc {
  /** Tabela do IXC: `cliente`, `cliente_contrato`, `radusuarios`. */
  tabela: string;
  /** Campo do filtro, sem o prefixo da tabela (`cnpj_cpf`, `id`, `id_cliente`). */
  campo: string;
  valor: string;
  operador?: '=' | '>' | '>=' | '<' | 'L';
  pagina?: number;
  porPagina?: number;
  /** Tempo limite próprio. O login usa um curto; a sincronização, um generoso. */
  timeoutMs?: number;
  /**
   * Filtros além do principal (`grid_param` do IXC). Sem eles, os títulos em aberto
   * de um contrato antigo ficariam depois das 100 primeiras linhas, todas pagas.
   */
  alemDisso?: { campo: string; operador?: '=' | '>' | '>=' | '<' | '<=' | '!='; valor: string }[];
  /** Ordem, quando a padrão (id crescente) não serve. */
  ordem?: { campo: string; sentido: 'asc' | 'desc' };
}

export interface PaginaIxc<T> {
  registros: T[];
  total: number;
}

@Injectable()
export class IxcHttp {
  private readonly logger = new Logger('ixc-http');

  /**
   * `Basic base64(<id>:<chave>)`. Quem colou no `.env` o valor já codificado (sem
   * dois-pontos) não é penalizado: codificar de novo daria 401 com mensagem que não
   * explica nada.
   */
  private autorizacao(): string {
    const token = config().IXC_TOKEN;
    const valor = token.includes(':') ? Buffer.from(token).toString('base64') : token;
    return `Basic ${valor}`;
  }

  async listar<T>(consulta: ConsultaIxc): Promise<PaginaIxc<T>> {
    const base = config().IXC_BASE_URL.replace(/\/+$/, '');
    const {
      tabela,
      campo,
      valor,
      operador = '=',
      pagina = 1,
      porPagina = 100,
      timeoutMs = config().IXC_LOGIN_TIMEOUT_MS,
      alemDisso = [],
      ordem = { campo: 'id', sentido: 'asc' },
    } = consulta;

    let resposta: Response;
    try {
      resposta = await fetch(`${base}/${tabela}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: this.autorizacao(),
          ixcsoft: 'listar',
        },
        body: JSON.stringify({
          qtype: `${tabela}.${campo}`,
          query: valor,
          oper: operador,
          page: String(pagina),
          rp: String(porPagina),
          sortname: `${tabela}.${ordem.campo}`,
          sortorder: ordem.sentido,
          ...(alemDisso.length > 0
            ? {
                grid_param: JSON.stringify(
                  alemDisso.map((f) => ({ TB: `${tabela}.${f.campo}`, OP: f.operador ?? '=', P: f.valor })),
                ),
              }
            : {}),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (erro) {
      const e = erro as Error;
      const tipo = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'indisponivel';
      // A mensagem do erro de rede pode carregar a URL inteira; o `.message` do
      // fetch não traz o cabeçalho, mas registramos só o tipo por garantia.
      this.logger.warn({ tabela, tipo }, 'IXC nao respondeu');
      throw new FalhaDeIntegracao('ixc', tipo, `IXC ${tabela}: ${tipo}`);
    }

    if (!resposta.ok) {
      this.logger.warn({ tabela, status: resposta.status }, 'IXC recusou a consulta');
      throw new FalhaDeIntegracao(
        'ixc',
        resposta.status >= 500 ? 'indisponivel' : 'recusado',
        `IXC ${tabela}: HTTP ${resposta.status}`,
      );
    }

    const corpo = (await resposta.json().catch(() => null)) as {
      registros?: T[];
      total?: number | string;
      type?: string;
      message?: string;
    } | null;

    // O IXC responde 200 com `{type:'error'}` — tratar só pelo status deixaria o
    // erro passar como lista vazia, e "cliente nao encontrado" viraria o diagnóstico
    // errado para um token expirado.
    if (!corpo || corpo.type === 'error') {
      throw new FalhaDeIntegracao(
        'ixc',
        'recusado',
        `IXC ${tabela}: ${corpo?.message ?? 'resposta ilegivel'}`,
      );
    }

    // Consulta sem resultado volta SEM a chave `registros` — não é erro, é zero.
    // Tratar a ausência como falha fazia o login responder 503 ("não conseguimos
    // agora") para quem digitou um documento que não existe, quando a resposta
    // certa é "não confere". O primeiro caso manda tentar de novo; o segundo, não.
    if (!Array.isArray(corpo.registros)) return { registros: [], total: 0 };

    return { registros: corpo.registros, total: Number(corpo.total ?? corpo.registros.length) };
  }
}
