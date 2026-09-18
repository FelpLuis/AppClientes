import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { paraBytes } from '@updown/db';
import { config } from '../config/config';
import type { Auditar, Tx } from '../comum/unidade-de-trabalho';

export interface ParDeTokens {
  accessToken: string;
  refreshToken: string;
  sessaoId: string;
  expiraEm: number;
}

export type ResultadoRenovacao =
  | { ok: true; par: ParDeTokens; customerId: string; appInstallId: string; ehEmpresa: boolean }
  | { ok: false; motivo: 'desconhecido' | 'expirado' | 'revogado' | 'reuso_detectado' };

/**
 * Emissao e rotacao de tokens (§6.1).
 *
 * Refresh rotativo com deteccao de reuso: cada renovacao queima o token usado e emite
 * outro na mesma familia. Se um token JA ROTACIONADO reaparecer, so ha duas
 * explicacoes — foi copiado do aparelho ou interceptado. Nos dois casos a resposta e a
 * mesma: derruba a familia inteira e obriga login novo. Preferimos incomodar o cliente
 * legitimo uma vez a manter uma sessao clonada viva por 30 dias.
 */
@Injectable()
export class TokensService {
  private readonly logger = new Logger('tokens');

  constructor(private readonly jwt: JwtService) {}

  private hash(token: string): Buffer {
    return createHash('sha256').update(token).digest();
  }

  private async assinarAcesso(dados: {
    customerId: string;
    sessaoId: string;
    appInstallId: string;
    ehEmpresa: boolean;
  }): Promise<string> {
    return this.jwt.signAsync(
      { sub: dados.customerId, sid: dados.sessaoId, aid: dados.appInstallId, emp: dados.ehEmpresa },
      { expiresIn: config().JWT_ACCESS_TTL },
    );
  }

  /** Cria a primeira sessao de uma familia (login). */
  async emitir(
    tx: Tx,
    dados: {
      customerId: string;
      appInstallId: string;
      ehEmpresa: boolean;
      ip: string | null;
      userAgent: string | null;
    },
  ): Promise<ParDeTokens> {
    const refreshToken = randomBytes(48).toString('base64url');
    const expiraEm = new Date(Date.now() + config().JWT_REFRESH_TTL_DIAS * 86400000);

    const sessao = await tx.authSession.create({
      data: {
        customerId: dados.customerId,
        appInstallId: dados.appInstallId,
        // A familia comeca apontando para si mesma; o id sai do uuidv7() do banco.
        familyId: '00000000-0000-0000-0000-000000000000',
        tokenHash: paraBytes(this.hash(refreshToken)),
        expiresAt: expiraEm,
        ip: dados.ip,
        userAgent: dados.userAgent,
      },
    });
    await tx.authSession.update({ where: { id: sessao.id }, data: { familyId: sessao.id } });

    return {
      accessToken: await this.assinarAcesso({ ...dados, sessaoId: sessao.id }),
      refreshToken,
      sessaoId: sessao.id,
      expiraEm: this.segundosDoAcesso(),
    };
  }

  /**
   * Rotaciona. Devolve `reuso_detectado` quando o token apresentado ja tinha sido
   * usado — e o sinal de sessao clonada.
   */
  async renovar(
    tx: Tx,
    refreshToken: string,
    contexto: { ip: string | null; userAgent: string | null },
    auditar: Auditar,
  ): Promise<ResultadoRenovacao> {
    const tokenHash = paraBytes(this.hash(refreshToken));
    const sessao = await tx.authSession.findUnique({
      where: { tokenHash },
      include: { customer: { select: { docType: true } } },
    });

    if (!sessao) return { ok: false, motivo: 'desconhecido' };

    if (sessao.usedAt) {
      // Token ja rotacionado reaparecendo: alguem tem uma copia. Derruba a familia.
      const derrubadas = await tx.authSession.updateMany({
        where: { familyId: sessao.familyId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'reuso_detectado' },
      });
      await auditar({
        action: 'auth.refresh_reuse_detected',
        entity: 'auth_session',
        entityId: sessao.id,
        after: {
          familia: sessao.familyId,
          sessoes_revogadas: derrubadas.count,
          rotacionado_em: sessao.usedAt.toISOString(),
        },
      });
      this.logger.warn(
        { familia: sessao.familyId, sessoes: derrubadas.count },
        'reuso de refresh token: familia revogada',
      );
      return { ok: false, motivo: 'reuso_detectado' };
    }

    if (sessao.revokedAt) return { ok: false, motivo: 'revogado' };
    if (sessao.expiresAt.getTime() <= Date.now()) return { ok: false, motivo: 'expirado' };

    const novoToken = randomBytes(48).toString('base64url');
    const nova = await tx.authSession.create({
      data: {
        customerId: sessao.customerId,
        appInstallId: sessao.appInstallId,
        familyId: sessao.familyId,
        parentId: sessao.id,
        tokenHash: paraBytes(this.hash(novoToken)),
        // A validade e da FAMILIA, nao de cada rotacao: renovar a cada 15 min nao
        // pode transformar 30 dias em sessao eterna.
        expiresAt: sessao.expiresAt,
        ip: contexto.ip,
        userAgent: contexto.userAgent,
      },
    });
    await tx.authSession.update({ where: { id: sessao.id }, data: { usedAt: new Date() } });

    const ehEmpresa = sessao.customer.docType === 'CNPJ';
    return {
      ok: true,
      customerId: sessao.customerId,
      appInstallId: sessao.appInstallId,
      ehEmpresa,
      par: {
        accessToken: await this.assinarAcesso({
          customerId: sessao.customerId,
          sessaoId: nova.id,
          appInstallId: sessao.appInstallId,
          ehEmpresa,
        }),
        refreshToken: novoToken,
        sessaoId: nova.id,
        expiraEm: this.segundosDoAcesso(),
      },
    };
  }

  /** Encerra uma familia inteira (logout, suporte revogando aparelho perdido). */
  async revogarFamilia(tx: Tx, familyId: string, motivo: string): Promise<number> {
    const r = await tx.authSession.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: motivo },
    });
    return r.count;
  }

  private segundosDoAcesso(): number {
    return config().JWT_ACCESS_TTL;
  }
}
