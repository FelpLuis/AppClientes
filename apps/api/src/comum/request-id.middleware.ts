import { randomUUID } from 'node:crypto';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

export const CABECALHO_REQUEST_ID = 'x-request-id';

declare module 'express-serve-static-core' {
  interface Request {
    requestId: string;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * O `request_id` nasce na borda e acompanha tudo: log, fila, audit_log e trace
 * (§5.3). Da reclamacao do cliente ate a chamada no GenieACS, e uma busca so.
 *
 * Aceita o id vindo do app (permite correlacionar do celular ate o banco), mas so
 * se for um UUID de verdade — senao vira vetor de injecao em log.
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const vindoDeFora = req.header(CABECALHO_REQUEST_ID);
    req.requestId = vindoDeFora && UUID.test(vindoDeFora) ? vindoDeFora.toLowerCase() : randomUUID();
    res.setHeader(CABECALHO_REQUEST_ID, req.requestId);
    next();
  }
}
