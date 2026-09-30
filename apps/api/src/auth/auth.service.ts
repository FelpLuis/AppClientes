import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  EntrarComSenha,
  PedirOtp,
  RespostaPedirOtp,
  SenhaDoAppTrocada,
  Sessao,
  TrocarSenhaDoApp,
  VerificarOtp,
} from '@updown/contracts';
import { decryptOptional, encryptField, hashDoc, mascararDoc, paraBytes } from '@updown/db';
import { ATOR_SISTEMA, exigirContexto, type Ator } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { CENTRAL } from '../integracoes/integracoes.module';
import { FalhaDeIntegracao, type CentralPort, type ClienteDaCentral } from '../integracoes/portas';
import { OtpService } from './otp.service';
import { TokensService } from './tokens.service';

/**
 * Sempre a mesma frase, exista ou nao o documento. O destino real so aparece depois
 * que a pessoa provou ter acesso a ele — dizer "enviamos para a***@gmail.com" antes
 * disso entrega meio e-mail de um assinante para quem digitou um CPF qualquer.
 */
const DESTINO_NEUTRO = 'o e-mail cadastrado no seu contrato';

/**
 * Mesma frase para documento que nao existe, senha errada e cliente sem credencial
 * na Central. Distinguir os tres transformaria a rota em consulta de base.
 */
const CREDENCIAL_NAO_CONFERE =
  'CPF/CNPJ ou senha nao conferem. Use os mesmos dados da Central do Assinante.';

@Injectable()
export class AuthService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly otp: OtpService,
    private readonly tokens: TokensService,
    private readonly redis: RedisService,
    @Inject(CENTRAL) private readonly central: CentralPort,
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

  /**
   * Entrada com a credencial da Central do Assinante (§4.5).
   *
   * A senha é conferida **no IXC a cada entrada** — decisão do
   * negócio, e exceção consciente à invariante 4: é a única chamada externa que
   * acontece dentro do ciclo de request. O preço está assumido e mitigado: tempo
   * limite curto (`IXC_LOGIN_TIMEOUT_MS`), disjuntor, e IXC fora do ar vira 503 com
   * texto em português — nunca "senha errada", que acusaria de errado quem digitou
   * certo.
   */
  async entrarComSenha(dados: EntrarComSenha): Promise<Sessao> {
    const ctx = exigirContexto();
    const docHash = hashDoc(dados.documento);

    let naCentral: ClienteDaCentral | null;
    try {
      naCentral = await this.central.autenticar(dados.documento, dados.senha);
    } catch (erro) {
      if (!(erro instanceof FalhaDeIntegracao)) throw erro;
      // Fica no audit_log: uma rajada disto é o IXC caindo, e o primeiro lugar
      // onde alguém vai procurar é a linha do tempo, não o log da aplicação.
      await this.uow.executar(ATOR_SISTEMA, async (_tx, auditar) => {
        await auditar({
          action: 'auth.login_indisponivel',
          entity: 'customer',
          after: { doc_hash: docHash.toString('hex'), motivo: erro.tipo },
        });
      });
      throw new ServiceUnavailableException({ mensagem: erro.mensagemParaOCliente });
    }

    if (!naCentral) {
      await this.uow.executar(ATOR_SISTEMA, async (_tx, auditar) => {
        await auditar({
          action: 'auth.login_failed',
          entity: 'customer',
          after: { doc_hash: docHash.toString('hex'), motivo: 'credencial' },
        });
      });
      throw new UnauthorizedException({ mensagem: CREDENCIAL_NAO_CONFERE });
    }

    const central = naCentral;

    return this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const existente = await tx.customer.findFirst({
        where: { docHash: paraBytes(docHash), deletedAt: null },
        select: { id: true, name: true, docType: true, docEnc: true },
      });

      // Autenticou no IXC e não está no espelho: cria com o que o IXC acabou de
      // devolver. É a sincronização se completando sozinha, e evita que quem
      // entrou hoje dependa da próxima rodada do sincronizador para usar o app.
      // Só INSERT: `updown_app` não tem UPDATE em customers (migration 015), e
      // manter o espelho em dia é trabalho do sincronizador, que roda como dono.
      const cliente = existente ?? (await this.criarDoEspelho(tx, central, docHash));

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
        actorKind: 'customer',
        actorId: cliente.id,
        after: {
          sessao: par.sessaoId,
          app_install: instalacao.id,
          plataforma: dados.plataforma,
          versao_app: dados.versaoApp,
          // Como entrou, nunca com o que entrou. A senha não aparece aqui nem em
          // hash: o audit_log é lido por gente, e hash de senha não tem o que
          // fazer lá.
          metodo: 'central_ixc',
          criado_agora: existente === null,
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
      } satisfies Sessao;
    });
  }

  /** Espelha no Postgres o cliente que o IXC acabou de autenticar. */
  private async criarDoEspelho(
    tx: Tx,
    central: ClienteDaCentral,
    docHash: Buffer,
  ): Promise<{ id: string; name: string; docType: string; docEnc: Uint8Array }> {
    return tx.customer.create({
      data: {
        ixcId: /^\d+$/.test(central.ixcId) ? BigInt(central.ixcId) : null,
        docType: central.ehEmpresa ? 'CNPJ' : 'CPF',
        docHash: paraBytes(docHash),
        docEnc: paraBytes(encryptField(central.documento)),
        name: central.nome,
        emailEnc: central.email ? paraBytes(encryptField(central.email)) : null,
        phoneEnc: central.telefone ? paraBytes(encryptField(central.telefone)) : null,
        addressEnc: central.endereco ? paraBytes(encryptField(central.endereco)) : null,
        syncedAt: new Date(),
        centralLogin: central.documento,
        centralSyncedAt: new Date(),
      },
      select: { id: true, name: true, docType: true, docEnc: true },
    });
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
    // Os dois caminhos de entrada (codigo e senha da Central) trazem os mesmos
    // campos de aparelho, entao o parametro e a forma, nao o DTO de um deles.
    dados: Pick<VerificarOtp, 'aparelho' | 'plataforma' | 'versaoApp' | 'tokenPush'>,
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

  /**
   * Troca da senha do app — a mesma da Central do Assinante, gravada no IXC.
   *
   * É chamada externa (e escrita no ERP) dentro do request, exceção consciente à
   * invariante 4, como o login e a liberação de 48 h: o cliente está olhando a
   * tela e precisa saber agora se a senha nova vale. Mandar para a fila deixaria o
   * app dizendo "estamos trocando" para alguém que vai sair e tentar entrar.
   *
   * Depois da troca, as sessões dos **outros** aparelhos caem: quem troca a senha
   * porque desconfia de acesso alheio espera que o outro saia. Este aparelho segue
   * logado.
   */
  async trocarSenha(ator: Ator, dados: TrocarSenhaDoApp): Promise<SenhaDoAppTrocada> {
    // Token de atendente e de parceiro também passa pelo guard. Senha de assinante só
    // o próprio assinante troca, e sabendo a atual.
    if (ator.kind !== 'customer' || !ator.customerId) {
      throw new ForbiddenException({ mensagem: 'Só o próprio assinante pode trocar esta senha.' });
    }
    const customerId = ator.customerId;

    const cliente = await this.uow.executar(ator, (tx) =>
      tx.customer.findFirst({
        where: { id: customerId, deletedAt: null },
        select: { docEnc: true },
      }),
    );
    const documento = cliente ? decryptOptional(cliente.docEnc as Buffer) : null;
    if (!documento) throw new NotFoundException({ mensagem: 'Não encontramos o seu cadastro.' });

    // Dois aparelhos trocando ao mesmo tempo (chaves de idempotência diferentes)
    // virariam dois PUTs no cadastro, e o segundo leria o registro no meio do
    // primeiro. Um por cliente enquanto o IXC responde.
    const trava = `central:senha:trava:${customerId}`;
    const pegou = await this.redis.cliente.set(trava, '1', 'EX', 60, 'NX');
    if (pegou !== 'OK') {
      throw new ConflictException({
        mensagem: 'Já estamos trocando a sua senha. Aguarde um instante.',
      });
    }

    let resultado: Awaited<ReturnType<CentralPort['trocarSenha']>>;
    try {
      resultado = await this.central.trocarSenha(documento, dados.senhaAtual, dados.senhaNova);
    } catch (erro) {
      if (!(erro instanceof FalhaDeIntegracao)) throw erro;
      await this.auditarRecusaDaTroca(ator, erro.tipo);
      throw new ServiceUnavailableException({
        mensagem: 'Não conseguimos trocar a sua senha agora. A senha atual continua valendo.',
      });
    } finally {
      await this.redis.cliente.del(trava).catch(() => 0);
    }

    if (resultado === 'senha_atual_nao_confere') {
      // Rajada disto numa sessão aberta é alguém com o aparelho de outro na mão.
      await this.auditarRecusaDaTroca(ator, 'senha_atual');
      // 403, e não 401: o app trata 401 como sessão vencida e tentaria renovar e
      // repetir — uma segunda conferência no IXC com a mesma senha errada.
      throw new ForbiddenException({ mensagem: 'A senha atual não confere.' });
    }
    if (resultado === 'incerta') {
      await this.auditarRecusaDaTroca(ator, 'incerta');
      throw new ServiceUnavailableException({
        mensagem:
          'Não conseguimos confirmar a troca. Tente entrar com a senha nova; se não ' +
          'funcionar, use a atual. Se nenhuma das duas entrar, fale com a gente.',
      });
    }

    return this.uow.executar(ator, async (tx, auditar) => {
      const atual = ator.sessaoId
        ? await tx.authSession.findUnique({ where: { id: ator.sessaoId }, select: { familyId: true } })
        : null;
      const outras = await tx.authSession.updateMany({
        where: {
          customerId,
          revokedAt: null,
          ...(atual ? { familyId: { not: atual.familyId } } : {}),
        },
        data: { revokedAt: new Date(), revokedReason: 'senha_trocada' },
      });

      const trocadaEm = new Date();
      await auditar({
        action: 'auth.password_changed',
        entity: 'customer',
        entityId: customerId,
        // Que trocou, onde e o efeito. Nem a senha nem o hash dela: o audit_log é
        // lido por gente, e o hash não serve para nada lá.
        after: { metodo: 'central_ixc', sessoes_encerradas: outras.count },
      });

      return {
        trocadaEm: trocadaEm.toISOString(),
        outrasSessoesEncerradas: outras.count,
      } satisfies SenhaDoAppTrocada;
    });
  }

  /** Transação própria: a recusa fica gravada mesmo com o erro lançado logo depois. */
  private async auditarRecusaDaTroca(ator: Ator, motivo: string): Promise<void> {
    await this.uow.executar(ator, async (_tx, auditar) => {
      await auditar({
        action: 'auth.password_change_failed',
        entity: 'customer',
        entityId: ator.customerId,
        after: { motivo },
      });
    });
  }

  /** Logout: derruba a familia inteira, nao so o token atual. */
  /**
   * Guarda o token de notificação deste aparelho.
   *
   * O mesmo celular pode ter tido outro assinante antes (a família troca de conta no
   * app). O token é do aparelho, não da pessoa: se ele continuasse na instalação do
   * dono anterior, a conversa de um apareceria na tela de bloqueio do outro. Por isso
   * ele sai de qualquer outra instalação — é a única escrita fora do próprio cliente, e
   * só apaga, pela igualdade exata do token que este aparelho acabou de provar ter.
   */
  async registrarPush(ator: Ator, token: string | null): Promise<void> {
    const appInstallId = ator.appInstallId;
    if (ator.kind !== 'customer' || !ator.customerId || !appInstallId) {
      throw new ForbiddenException({ mensagem: 'Só o app do assinante registra notificação.' });
    }
    if (token) {
      await this.uow.executar(ATOR_SISTEMA, (tx) =>
        tx.appInstall.updateMany({
          where: { pushToken: token, id: { not: appInstallId } },
          data: { pushToken: null },
        }),
      );
    }
    await this.uow.executar(ator, (tx) =>
      tx.appInstall.updateMany({ where: { id: appInstallId }, data: { pushToken: token } }),
    );
  }

  async sair(customerId: string, sessaoId: string): Promise<void> {
    await this.uow.executar(
      { kind: 'customer', id: customerId, customerId },
      async (tx, auditar) => {
        const sessao = await tx.authSession.findUnique({
          where: { id: sessaoId },
          select: { familyId: true, appInstallId: true },
        });
        if (!sessao) return;
        // Quem saiu do app não recebe mais a conversa na tela de bloqueio.
        await tx.appInstall.updateMany({ where: { id: sessao.appInstallId }, data: { pushToken: null } });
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
