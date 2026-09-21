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
import type { ConteudoToken } from '@updown/contracts';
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

    let conteudo: unknown;
    try {
      const bruto = await this.jwt.verifyAsync(cabecalho.slice(7));
      const marcado = bruto as { stf?: boolean; ptn?: boolean };
      conteudo = marcado.stf === true || marcado.ptn === true ? bruto : conteudoToken.parse(bruto);
    } catch {
      // Expirado, adulterado ou com formato estranho: a resposta e a mesma.
      // Distinguir os casos so ajudaria quem esta testando token.
      throw new UnauthorizedException({ mensagem: 'Sua sessao expirou. Entre novamente.' });
    }

    // Token de atendente tem  e nao tem : a RLS o reconhece
    // pelo actor_kind, e ele enxerga a fila inteira em vez de um cliente so.
    if ((conteudo as { stf?: boolean }).stf === true) {
      const bruto = conteudo as unknown as { sub: string; papel: string; perm: string[] };
      const atendente: Ator = {
        kind: 'staff',
        id: bruto.sub,
        customerId: null,
        papel: bruto.papel,
        permissoes: bruto.perm,
      };
      const contexto = contextoAtual();
      if (contexto) contexto.ator = atendente;
      req.ator = atendente;
      return true;
    }

    // Token do parceiro do clube (§10). Terceiro ator, nem cliente nem atendente:
    // ele recebe `partnerId` e nenhum `customerId`, e a RLS so lhe abre os cupons
    // das proprias ofertas.
    if ((conteudo as { ptn?: boolean }).ptn === true) {
      const bruto = conteudo as unknown as { sub: string; pid: string };
      const parceiro: Ator = {
        kind: 'partner',
        id: bruto.sub,
        customerId: null,
        partnerId: bruto.pid,
      };
      const contexto = contextoAtual();
      if (contexto) contexto.ator = parceiro;
      req.ator = parceiro;
      return true;
    }

    const cliente = conteudo as ConteudoToken;
    const ator: Ator = {
      kind: 'customer',
      id: cliente.sub,
      customerId: cliente.sub,
      sessaoId: cliente.sid,
      appInstallId: cliente.aid,
      ehEmpresa: cliente.emp,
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
