import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { LoginParceiro, SessaoDeParceiro } from '@updown/contracts';
import * as argon2 from 'argon2';
import { ATOR_SISTEMA, exigirContexto } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';

/** Conteúdo do JWT do parceiro. `ptn` separa dele o token do assinante e o do atendente. */
export interface ConteudoTokenDeParceiro {
  sub: string;
  ptn: true;
  /** Parceiro a que este usuário pertence. Vira `app.partner_id` na RLS. */
  pid: string;
}

/**
 * Login do parceiro do clube (§10).
 *
 * Sem TOTP, ao contrário do atendente — e a diferença é deliberada. O balconista da
 * pizzaria valida cupom com o celular na mão, numa fila; exigir autenticador ali
 * significa que ele para de usar o painel e liga para o suporte. O que justifica a
 * diferença é o que cada um alcança: o atendente vê a conversa dos assinantes do
 * departamento dele, o parceiro vê primeiro nome e código dos cupons das próprias
 * ofertas.
 *
 * TODO(negócio): antes de parceiro real, exigir aceite de termos no primeiro acesso
 * e troca de senha — hoje o seed cria senha de demonstração.
 */
@Injectable()
export class ParceiroAuthService {
  private readonly logger = new Logger('parceiro-auth');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly jwt: JwtService,
  ) {}

  async entrar(dados: LoginParceiro): Promise<SessaoDeParceiro> {
    const ctx = exigirContexto();

    const resultado = await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const usuario = await tx.partnerUser.findFirst({
        where: { email: dados.email.toLowerCase().trim(), deletedAt: null },
        include: { partner: true },
      });

      // Mesma resposta para e-mail inexistente, senha errada e conta suspensa.
      const recusar = async (motivo: string) => {
        await auditar({
          action: 'partner.login_failed',
          entity: 'partner_user',
          entityId: usuario?.id ?? null,
          after: { email: dados.email.toLowerCase().trim(), motivo },
        });
        return { erro: true } as const;
      };

      if (!usuario || usuario.status !== 'ativo') return recusar('desconhecido_ou_suspenso');
      if (usuario.partner.status !== 'ativo' || usuario.partner.deletedAt) {
        return recusar('parceiro_inativo');
      }

      const confere = await argon2.verify(usuario.passwordHash, dados.senha).catch(() => false);
      if (!confere) return recusar('senha');

      await tx.partnerUser.update({
        where: { id: usuario.id },
        data: { lastLoginAt: new Date() },
      });

      await auditar({
        action: 'partner.login',
        entity: 'partner_user',
        entityId: usuario.id,
        after: { email: usuario.email, parceiro: usuario.partner.name },
      });

      return {
        usuario: {
          id: usuario.id,
          nome: usuario.name,
          email: usuario.email,
          parceiroId: usuario.partnerId,
          parceiro: usuario.partner.name,
        },
      } as const;
    });

    // O throw fica fora da transação para a tentativa recusada sobreviver ao 401.
    if ('erro' in resultado) {
      this.logger.warn({ email: dados.email, ip: ctx.ip }, 'login de parceiro recusado');
      throw new UnauthorizedException({ mensagem: 'E-mail ou senha não conferem.' });
    }

    const conteudo: ConteudoTokenDeParceiro = {
      sub: resultado.usuario.id,
      ptn: true,
      pid: resultado.usuario.parceiroId,
    };

    return {
      accessToken: await this.jwt.signAsync(conteudo, { expiresIn: config().JWT_STAFF_TTL }),
      expiraEm: config().JWT_STAFF_TTL,
      usuario: resultado.usuario,
    };
  }
}
