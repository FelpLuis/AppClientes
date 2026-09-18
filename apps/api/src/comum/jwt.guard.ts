import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { conteudoToken } from '@updown/contracts';
import type { Request } from 'express';
import { contextoAtual, type Ator } from './contexto';

export const SEM_AUTENTICACAO = 'sem_autenticacao';
/** Rota publica: login, saude, webhook. Precisa ser explicito. */
export const Publico = () => SetMetadata(SEM_AUTENTICACAO, true);

/**
 * Valida o JWT e TROCA O ATOR do contexto.
 *
 * Trocar aqui, e nao no controller, e o que garante que toda consulta feita depois
 * ja nasce com `app.customer_id` correto. O token vai sempre no header Authorization:
 * query string aparece em log de proxy e em historico de navegador.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const publico = this.reflector.getAllAndOverride<boolean>(SEM_AUTENTICACAO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (publico) return true;

    const req = contexto.switchToHttp().getRequest<Request>();
    const cabecalho = req.header('authorization');
    if (!cabecalho?.startsWith('Bearer ')) {
      throw new UnauthorizedException({ mensagem: 'Entre na sua conta para continuar.' });
    }

    let conteudo;
    try {
      conteudo = conteudoToken.parse(await this.jwt.verifyAsync(cabecalho.slice(7)));
    } catch {
      // Expirado, adulterado ou com formato estranho: a resposta e a mesma.
      // Distinguir os casos so ajudaria quem esta testando token.
      throw new UnauthorizedException({ mensagem: 'Sua sessao expirou. Entre novamente.' });
    }

    const ator: Ator = {
      kind: 'customer',
      id: conteudo.sub,
      customerId: conteudo.sub,
      sessaoId: conteudo.sid,
      appInstallId: conteudo.aid,
      ehEmpresa: conteudo.emp,
    };
    const ctx = contextoAtual();
    if (ctx) ctx.ator = ator;
    req.ator = ator;
    return true;
  }
}

declare module 'express-serve-static-core' {
  interface Request {
    ator?: Ator;
  }
}

/** `@AtorAtual() ator: Ator` no controller. */
export const AtorAtual = createParamDecorator((_dado: unknown, contexto: ExecutionContext): Ator => {
  const req = contexto.switchToHttp().getRequest<Request>();
  if (!req.ator) throw new UnauthorizedException({ mensagem: 'Entre na sua conta para continuar.' });
  return req.ator;
});
