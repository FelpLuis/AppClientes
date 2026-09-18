import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
  applyDecorators,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RedisService } from './redis.service';

export interface RegraDeLimite {
  /**
   * Quantas chamadas cabem na janela.
   *
   * Aceita funcao porque decorator e avaliado no momento do IMPORT, antes de
   * carregarConfig() rodar. Ler config() direto aqui derruba a API na partida.
   */
  limite: number | (() => number);
  janelaSegundos: number;
  /** Chave adicional extraida do corpo (ex.: o documento no pedido de OTP). */
  porCampoDoCorpo?: string;
}

const CHAVE_META = 'limite_de_taxa';

@Injectable()
export class LimiteDeTaxaGuard implements CanActivate {
  constructor(
    private readonly redis: RedisService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const regra = this.reflector.getAllAndOverride<RegraDeLimite>(CHAVE_META, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (!regra) return true;

    const req = contexto.switchToHttp().getRequest<Request>();
    const rota = `${req.method}:${req.route?.path ?? req.path}`;

    // Duas contagens independentes: por IP e pelo campo do corpo (o documento).
    // Só por IP, uma operadora inteira compartilha o limite; só por documento, quem
    // varre a base troca o documento a cada tentativa e nunca esbarra em nada.
    const chaves = [`taxa:${rota}:ip:${req.ip ?? 'sem-ip'}`];
    if (regra.porCampoDoCorpo) {
      const valor = (req.body as Record<string, unknown> | undefined)?.[regra.porCampoDoCorpo];
      if (typeof valor === 'string' && valor.length > 0) {
        chaves.push(`taxa:${rota}:campo:${valor.replace(/\D/g, '') || valor}`);
      }
    }

    const limite = typeof regra.limite === 'function' ? regra.limite() : regra.limite;

    for (const chave of chaves) {
      const usos = await this.redis.contar(chave, regra.janelaSegundos);
      if (usos > limite) {
        const restaSegundos = await this.redis.cliente.ttl(chave);
        throw new HttpException(
          {
            mensagem: `Voce fez muitas tentativas. Tente de novo em ${Math.max(1, Math.ceil(restaSegundos / 60))} minuto(s).`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    return true;
  }
}

/** `@LimiteDeTaxa({ limite: 5, janelaSegundos: 3600, porCampoDoCorpo: 'documento' })` */
export function LimiteDeTaxa(regra: RegraDeLimite) {
  return applyDecorators(SetMetadata(CHAVE_META, regra), UseGuards(LimiteDeTaxaGuard));
}
