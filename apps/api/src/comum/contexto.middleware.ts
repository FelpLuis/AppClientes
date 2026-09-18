import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ATOR_SISTEMA, comContexto } from './contexto';

/**
 * Abre o AsyncLocalStorage no inicio da requisicao, com o ator anonimo.
 * O guard de JWT troca o ator depois de validar o token — antes disso ninguem
 * e ninguem, e a RLS nega por omissao.
 */
@Injectable()
export class ContextoMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    comContexto(
      {
        requestId: req.requestId,
        ator: { ...ATOR_SISTEMA },
        ip: req.ip ?? null,
        userAgent: req.header('user-agent') ?? null,
      },
      () => next(),
    );
  }
}
