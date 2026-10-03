import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { CODIGOS_ERRO, MENSAGEM_PADRAO, type CodigoErro, type ErroApi } from '@updown/contracts';
import type { Request, Response } from 'express';
import type { ZodError } from 'zod';
import { redigir, redigirTexto, redigirUrl } from './redacao';

/**
 * Reconhece o ZodError pela FORMA, nao por instanceof.
 *
 * `instanceof` compara identidade de classe. Quando o pnpm resolve duas copias do
 * zod — uma para @updown/contracts, outra para a API — o schema lanca o erro de uma
 * copia e o filtro compara com a classe da outra: a checagem da falso, e todo erro de
 * validacao vira 500 na cara do cliente. Aconteceu de verdade no e2e desta sessao.
 */
function ehErroDeValidacao(e: unknown): e is ZodError {
  return (
    e instanceof Error &&
    e.name === 'ZodError' &&
    Array.isArray((e as { issues?: unknown }).issues)
  );
}

const POR_STATUS: Record<number, CodigoErro> = {
  400: CODIGOS_ERRO.VALIDACAO,
  401: CODIGOS_ERRO.NAO_AUTENTICADO,
  403: CODIGOS_ERRO.SEM_PERMISSAO,
  404: CODIGOS_ERRO.NAO_ENCONTRADO,
  409: CODIGOS_ERRO.CONFLITO,
  429: CODIGOS_ERRO.LIMITE_EXCEDIDO,
  503: CODIGOS_ERRO.INDISPONIVEL,
};

/**
 * Tratamento global de erro.
 *
 * Duas regras que nao se negociam:
 *  1. o cliente NUNCA recebe stack trace, nome de tabela, SQL ou documento;
 *  2. o log do servidor recebe tudo, menos o que a redacao proibe.
 *
 * A ponte entre os dois e o requestId: o cliente le "informe o codigo 8f3a...",
 * e quem investiga acha a excecao inteira por ele.
 */
@Catch()
export class FiltroDeExcecao implements ExceptionFilter {
  private readonly logger = new Logger('erro');

  catch(excecao: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId ?? '00000000-0000-4000-8000-000000000000';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let codigo: CodigoErro = CODIGOS_ERRO.INTERNO;
    let mensagem = MENSAGEM_PADRAO.interno;
    let detalhes: ErroApi['detalhes'];

    if (ehErroDeValidacao(excecao)) {
      status = HttpStatus.BAD_REQUEST;
      codigo = CODIGOS_ERRO.VALIDACAO;
      mensagem = MENSAGEM_PADRAO.validacao;
      // So o NOME do campo e o problema. Nunca o valor: seria o CPF de volta na resposta.
      detalhes = excecao.issues.map((i) => ({
        campo: i.path.join('.') || '(corpo)',
        problema: i.message,
      }));
    } else if (excecao instanceof HttpException) {
      status = excecao.getStatus();
      codigo = POR_STATUS[status] ?? CODIGOS_ERRO.INTERNO;
      // Adivinhar o idioma da mensagem do framework nao funciona: qualquer frase
      // em ingles passa por qualquer heuristica razoavel. A regra aqui e explicita —
      // so aproveitamos a mensagem quando o proprio codigo a escreveu, lancando
      // { mensagem: '...' } no corpo da excecao. Todo o resto (inclusive o
      // "Cannot GET /x" do Express) cai na mensagem padrao em portugues.
      const corpo = excecao.getResponse();
      const nossa =
        corpo !== null &&
        typeof corpo === 'object' &&
        typeof (corpo as { mensagem?: unknown }).mensagem === 'string'
          ? (corpo as { mensagem: string }).mensagem
          : undefined;
      mensagem = nossa ? redigirTexto(nossa) : (MENSAGEM_PADRAO[codigo] ?? MENSAGEM_PADRAO.interno);
    }

    const paraOLog = {
      requestId,
      rota: `${req.method} ${redigirUrl(req.originalUrl)}`,
      status,
      erro: excecao instanceof Error ? excecao.message : String(excecao),
      pilha: excecao instanceof Error ? excecao.stack : undefined,
      corpo: redigir(req.body),
    };
    if (status >= 500) this.logger.error(paraOLog);
    else this.logger.warn({ ...paraOLog, pilha: undefined });

    const resposta: ErroApi = detalhes
      ? { codigo, mensagem, requestId, detalhes }
      : { codigo, mensagem, requestId };
    res.status(status).json(resposta);
  }
}
