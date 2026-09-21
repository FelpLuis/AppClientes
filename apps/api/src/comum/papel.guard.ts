import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UseGuards,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

const CHAVE = 'permissao_exigida';

/**
 * Autorização por permissão do papel (§6.2, RBAC).
 *
 * É a primeira das duas barreiras; a segunda é a RLS no banco. Uma rota de atendente
 * sem `@ExigePermissao` é alcançável por qualquer atendente autenticado — por isso a
 * lista de permissões fica no papel, no banco, e não espalhada em `if` pelo código.
 */
@Injectable()
export class PapelGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const exigida = this.reflector.getAllAndOverride<string>(CHAVE, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (!exigida) return true;

    const ator = contexto.switchToHttp().getRequest<Request>().ator;
    if (!ator || ator.kind !== 'staff') {
      throw new ForbiddenException({ mensagem: 'Esta área é do atendimento.' });
    }

    const permissoes = ator.permissoes ?? [];
    // `*` é do administrador. `ticket.*` cobre `ticket.read`, `ticket.reply` e o que vier.
    const autorizado =
      permissoes.includes('*') ||
      permissoes.includes(exigida) ||
      permissoes.some((p) => p.endsWith('.*') && exigida.startsWith(p.slice(0, -1)));

    if (!autorizado) {
      throw new ForbiddenException({ mensagem: 'Seu perfil não tem acesso a esta operação.' });
    }
    return true;
  }
}

export function ExigePermissao(permissao: string) {
  return applyDecorators(SetMetadata(CHAVE, permissao), UseGuards(PapelGuard));
}

/** Só exige que seja atendente, sem permissão específica além de ler chamado. */
export const SoAtendente = () => ExigePermissao('ticket.read');

/**
 * Rota do painel do parceiro (§10).
 *
 * Existe separada da permissão de atendente porque parceiro **não é** atendente: ele
 * não tem papel no RBAC, não aparece em `staff_users` e a RLS o reconhece por
 * `app.partner_id`. Deixar as duas portas na mesma fechadura seria a pizzaria
 * entrando na fila de chamados.
 */
@Injectable()
export class ParceiroGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const ator = contexto.switchToHttp().getRequest<Request>().ator;
    if (!ator || ator.kind !== 'partner' || !ator.partnerId) {
      throw new ForbiddenException({ mensagem: 'Esta área é do parceiro do clube.' });
    }
    return true;
  }
}

export const SoParceiro = () => UseGuards(ParceiroGuard);

/**
 * Rota do assinante. Sem ela, um token de parceiro ou de atendente alcançaria as
 * rotas do clube e do sorteio com `customerId` nulo — e o erro apareceria como
 * "não encontrado", escondendo que a porta estava destrancada.
 */
@Injectable()
export class ClienteGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const ator = contexto.switchToHttp().getRequest<Request>().ator;
    if (!ator || ator.kind !== 'customer' || !ator.customerId) {
      throw new ForbiddenException({ mensagem: 'Entre com a sua conta de assinante.' });
    }
    return true;
  }
}

export const SoCliente = () => UseGuards(ClienteGuard);
