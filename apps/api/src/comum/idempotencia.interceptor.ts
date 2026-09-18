import { createHash } from 'node:crypto';
import {
  BadRequestException,
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, from, of, switchMap, tap } from 'rxjs';
import { RedisService } from './redis.service';

const CABECALHO = 'idempotency-key';
const JANELA_SEGUNDOS = 24 * 60 * 60;

interface Guardado {
  status: number;
  corpo: unknown;
  hashDaRequisicao: string;
}

/**
 * `Idempotency-Key` em toda escrita (invariante 3 do CLAUDE.md).
 *
 * Repetir a mesma requisicao devolve a MESMA resposta guardada, e nao um 409 que o app
 * nao saberia tratar: o duplo toque no botao de liberar sinal nao pode virar duas
 * liberacoes, mas tambem nao pode virar erro na cara do cliente.
 *
 * A chave guarda o hash do corpo. Reaproveitar a mesma chave com corpo diferente e erro
 * do app — devolvemos 409, porque responder o resultado antigo seria mentir.
 *
 * A reserva usa `SET NX`: duas requisicoes simultaneas com a mesma chave, uma ganha e a
 * outra recebe 409 "ja esta sendo processada" em vez de executar o efeito duas vezes.
 */
@Injectable()
export class IdempotenciaInterceptor implements NestInterceptor {
  private readonly logger = new Logger('idempotencia');

  constructor(private readonly redis: RedisService) {}

  intercept(contexto: ExecutionContext, proximo: CallHandler): Observable<unknown> {
    const req = contexto.switchToHttp().getRequest<Request>();
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return proximo.handle();

    const chave = req.header(CABECALHO);
    if (!chave) return proximo.handle();
    if (chave.length < 8 || chave.length > 200) {
      throw new BadRequestException({ mensagem: 'Idempotency-Key invalida.' });
    }

    const hashDaRequisicao = createHash('sha256')
      .update(`${req.method} ${req.path} ${JSON.stringify(req.body ?? {})}`)
      .digest('hex');
    const ator = req.ator?.id ?? 'anonimo';
    const chaveRedis = `idem:${ator}:${chave}`;

    return from(this.redis.cliente.get(chaveRedis)).pipe(
      switchMap((bruto) => {
        if (bruto) {
          const guardado = JSON.parse(bruto) as Guardado | { processando: true };
          if ('processando' in guardado) {
            throw new ConflictException({
              mensagem: 'Esta operacao ainda esta sendo processada. Aguarde um instante.',
            });
          }
          if (guardado.hashDaRequisicao !== hashDaRequisicao) {
            throw new ConflictException({
              mensagem: 'Esta chave ja foi usada para outra operacao.',
            });
          }
          this.logger.debug({ chave }, 'resposta reaproveitada');
          contexto.switchToHttp().getResponse<Response>().status(guardado.status);
          return of(guardado.corpo);
        }

        return from(
          this.redis.cliente.set(chaveRedis, JSON.stringify({ processando: true }), 'EX', 120, 'NX'),
        ).pipe(
          switchMap((reservou) => {
            if (reservou !== 'OK') {
              throw new ConflictException({
                mensagem: 'Esta operacao ainda esta sendo processada. Aguarde um instante.',
              });
            }
            return proximo.handle().pipe(
              tap({
                next: (corpo) => {
                  const status = contexto.switchToHttp().getResponse<Response>().statusCode;
                  void this.redis.cliente.set(
                    chaveRedis,
                    JSON.stringify({ status, corpo, hashDaRequisicao } satisfies Guardado),
                    'EX',
                    JANELA_SEGUNDOS,
                  );
                },
                // Falhou: solta a reserva. Guardar o erro faria o cliente repetir a
                // chave e receber o mesmo erro para sempre, sem conseguir tentar de novo.
                error: () => void this.redis.cliente.del(chaveRedis),
              }),
            );
          }),
        );
      }),
    );
  }
}
