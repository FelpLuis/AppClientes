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
import { SessoesDeAtendente } from './sessoes-de-atendente';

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
    private readonly sessoes: SessoesDeAtendente,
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

    // Token de atendente: a RLS o reconhece pelo `actor_kind`, e nao por um
    // `customer_id`. Ele nao ve um cliente so — ve a fila dos departamentos do papel
    // dele, que viajam no token em `can` (migration 016).
    if ((conteudo as { stf?: boolean }).stf === true) {
      const bruto = conteudo as unknown as {
        sub: string;
        papel: string;
        perm: string[];
        can?: string[];
        iat?: number;
      };

      // Corte de sessao (§6.1). O token do console carrega as permissoes dentro e
      // dura 8 h: sem esta conferencia, suspender ou rebaixar uma conta so teria
      // efeito no proximo login, e quem estava com a aba aberta seguiria com o
      // acesso antigo. Uma leitura no Redis por requisicao de atendente.
      if (await this.sessoes.foiRevogado(bruto.sub, bruto.iat)) {
        throw new UnauthorizedException({
          mensagem: 'Seu acesso foi alterado por um administrador. Entre novamente.',
        });
      }

      const atendente: Ator = {
        kind: 'staff',
        id: bruto.sub,
        customerId: null,
        papel: bruto.papel,
        permissoes: bruto.perm,
        // Token emitido antes de o departamento existir nao tem `can`: vira escopo
        // vazio, que nao abre fila nenhuma. E o lado certo do erro — a pessoa entra
        // de novo e recebe o escopo do proprio papel. O contrario seria tratar
        // ausencia como "todos", que e exatamente o acesso que estamos fechando.
        canais: bruto.can ?? [],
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
      const bruto = conteudo as unknown as { sub: string; pid: string; iat?: number };
      // Mesmo corte do atendente: acesso excluído ou suspenso pelo painel não pode
      // continuar dando baixa em cupom até o token vencer.
      if (await this.sessoes.foiRevogado(bruto.sub, bruto.iat)) {
        throw new UnauthorizedException({
          mensagem: 'Seu acesso foi alterado pela UpDown. Entre novamente.',
        });
      }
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
