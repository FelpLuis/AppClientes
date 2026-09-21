import { createHash } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { PedirOtp, RespostaPedirOtp, Sessao, VerificarOtp } from '@updown/contracts';
import { decryptOptional, hashDoc, mascararDoc, paraBytes } from '@updown/db';
import { ATOR_SISTEMA, exigirContexto } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { OtpService } from './otp.service';
import { TokensService } from './tokens.service';

/**
 * Sempre a mesma frase, exista ou nao o documento. O destino real so aparece depois
 * que a pessoa provou ter acesso a ele — dizer "enviamos para a***@gmail.com" antes
 * disso entrega meio e-mail de um assinante para quem digitou um CPF qualquer.
 */
const DESTINO_NEUTRO = 'o e-mail cadastrado no seu contrato';

@Injectable()
export class AuthService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly otp: OtpService,
    private readonly tokens: TokensService,
  ) {}

  /**
   * Resposta IDENTICA para documento que existe e que nao existe (§6.1). Se as duas
   * respostas diferissem — no corpo, no status ou no tempo — a rota viraria consulta
   * de base: qualquer um descobriria quem e assinante testando documentos.
   */
  async pedirOtp(dados: PedirOtp): Promise<RespostaPedirOtp> {
    const docHash = hashDoc(dados.documento);

    await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const cliente = await tx.customer.findFirst({
        where: { docHash: paraBytes(docHash), deletedAt: null },
        select: { id: true, emailEnc: true },
      });

      if (cliente) {
        await this.otp.emitir(docHash, cliente.id, decryptOptional(cliente.emailEnc as Buffer | null));
      }

      // Auditamos os dois casos, inclusive o documento que nao existe: uma rajada de
      // pedidos para documentos inexistentes e exatamente o desenho de quem esta
      // varrendo a base. O que fica gravado e o doc_hash (pseudonimo), nunca o documento.
      await auditar({
        action: 'auth.otp_requested',
        entity: 'customer',
        entityId: cliente?.id ?? null,
        ...(cliente ? { actorKind: 'customer' as const, actorId: cliente.id } : {}),
        after: { doc_hash: docHash.toString('hex'), encontrado: Boolean(cliente) },
      });
    });

    return {
      enviado: true,
      destinoMascarado: DESTINO_NEUTRO,
      expiraEmSegundos: config().OTP_TTL_SEGUNDOS,
    };
  }

  async verificar(dados: VerificarOtp): Promise<Sessao> {
    const ctx = exigirContexto();
    const docHash = hashDoc(dados.documento);
    const conferencia = await this.otp.conferir(docHash, dados.codigo);

    if (!conferencia.ok) {
      // Tentativa falha tambem e auditada: rajada de codigo errado e o desenho de
      // quem esta tentando forca bruta. Gravamos ANTES de lancar, em transacao
      // propria, senao o throw desfaria o registro.
      await this.uow.executar(ATOR_SISTEMA, async (_tx, auditar) => {
        await auditar({
          action: 'auth.otp_failed',
          entity: 'customer',
          after: { doc_hash: docHash.toString('hex'), motivo: conferencia.motivo },
        });
      });

      // Mensagem unica para codigo errado, expirado e esgotado. Distinguir diria a
      // quem esta tentando se o documento existe e se ainda ha janela aberta.
      throw new UnauthorizedException({
        mensagem: 'Codigo invalido ou expirado. Peca um novo codigo.',
      });
    }

    return this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const cliente = await tx.customer.findUniqueOrThrow({
        where: { id: conferencia.customerId },
        select: { id: true, name: true, docType: true, docEnc: true },
      });

      const instalacao = await this.registrarInstalacao(tx, cliente.id, dados);

      const par = await this.tokens.emitir(tx, {
        customerId: cliente.id,
        appInstallId: instalacao.id,
        ehEmpresa: cliente.docType === 'CNPJ',
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      });

      await auditar({
        action: 'auth.login',
        entity: 'customer',
        entityId: cliente.id,
        // Quem entrou foi o cliente, mesmo a transação rodando como sistema.
        actorKind: 'customer',
        actorId: cliente.id,
        after: {
          sessao: par.sessaoId,
          app_install: instalacao.id,
          plataforma: dados.plataforma,
          versao_app: dados.versaoApp,
        },
      });

      const documento = decryptOptional(cliente.docEnc as Buffer) ?? '';
      return {
        accessToken: par.accessToken,
        refreshToken: par.refreshToken,
        expiraEm: par.expiraEm,
        appInstallId: instalacao.id,
        cliente: {
          id: cliente.id,
          nome: cliente.name,
          documentoMascarado: mascararDoc(documento),
          ehEmpresa: cliente.docType === 'CNPJ',
        },
      };
    });
  }

  /**
   * O `app_installs.id` e o "ID do app" da §4.1 — e ele que o sorteio usa para
   * provar "app ativo". A unicidade e `(customer_id, device_hash)`: sem isso, o
   * cliente instala em 10 aparelhos e multiplica as chances no sorteio.
   */
  private async registrarInstalacao(
    tx: Tx,
    customerId: string,
    dados: VerificarOtp,
  ): Promise<{ id: string }> {
    // Hash da impressao do aparelho, nunca o IMEI: nao precisamos identificar o
    // aparelho, so reconhecer que e o mesmo de antes.
    const deviceHash = paraBytes(createHash('sha256').update(dados.aparelho).digest());

    return tx.appInstall.upsert({
      where: { customerId_deviceHash: { customerId, deviceHash } },
      create: {
        customerId,
        deviceHash,
        platform: dados.plataforma,
        appVersion: dados.versaoApp,
        pushToken: dados.tokenPush ?? null,
      },
      update: {
        lastSeenAt: new Date(),
        appVersion: dados.versaoApp,
        platform: dados.plataforma,
        pushToken: dados.tokenPush ?? undefined,
        // Reinstalar reativa: o cliente que apagou e instalou de novo nao deveria
        // precisar do suporte para voltar a receber notificacao.
        revokedAt: null,
      },
      select: { id: true },
    });
  }

  async renovar(refreshToken: string): Promise<Sessao> {
    const ctx = exigirContexto();

    // O throw fica FORA da transacao de proposito.
    //
    // Quando detectamos reuso, a transacao revoga a familia inteira e grava a
    // auditoria. Se o 401 fosse lancado la dentro, o Prisma desfaria tudo junto: a
    // familia continuaria viva e o evento sumiria — o controle de seguranca viraria
    // enfeite. Entao a transacao SEMPRE termina bem, devolvendo sucesso ou motivo,
    // e a resposta de erro e montada aqui fora, com o efeito ja comprometido.
    const resultado = await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const r = await this.tokens.renovar(
        tx,
        refreshToken,
        { ip: ctx.ip, userAgent: ctx.userAgent },
        auditar,
      );

      if (!r.ok) return { erro: r.motivo } as const;

      const cliente = await tx.customer.findUniqueOrThrow({
        where: { id: r.customerId },
        select: { id: true, name: true, docType: true, docEnc: true },
      });

      await auditar({
        action: 'auth.refresh',
        entity: 'auth_session',
        entityId: r.par.sessaoId,
        after: { cliente: r.customerId },
      });

      const documento = decryptOptional(cliente.docEnc as Buffer) ?? '';
      return {
        sessao: {
          accessToken: r.par.accessToken,
          refreshToken: r.par.refreshToken,
          expiraEm: r.par.expiraEm,
          appInstallId: r.appInstallId,
          cliente: {
            id: cliente.id,
            nome: cliente.name,
            documentoMascarado: mascararDoc(documento),
            ehEmpresa: r.ehEmpresa,
          },
        } satisfies Sessao,
      } as const;
    });

    if ('erro' in resultado) {
      if (resultado.erro === 'reuso_detectado') {
        throw new UnauthorizedException({
          mensagem:
            'Detectamos um acesso suspeito e encerramos todas as sessoes deste aparelho. Entre novamente.',
        });
      }
      throw new UnauthorizedException({ mensagem: 'Sua sessao expirou. Entre novamente.' });
    }
    return resultado.sessao;
  }

  /** Logout: derruba a familia inteira, nao so o token atual. */
  async sair(customerId: string, sessaoId: string): Promise<void> {
    await this.uow.executar(
      { kind: 'customer', id: customerId, customerId },
      async (tx, auditar) => {
        const sessao = await tx.authSession.findUnique({
          where: { id: sessaoId },
          select: { familyId: true },
        });
        if (!sessao) return;
        const n = await this.tokens.revogarFamilia(tx, sessao.familyId, 'logout');
        await auditar({
          action: 'auth.logout',
          entity: 'auth_session',
          entityId: sessaoId,
          after: { sessoes_revogadas: n },
        });
      },
    );
  }
}
