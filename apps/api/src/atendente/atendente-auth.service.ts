import { randomUUID } from 'node:crypto';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type {
  DesafioDeSegundoFator,
  LoginAtendente,
  SessaoDeAtendente,
} from '@updown/contracts';
import { decryptOptional, encryptField, paraBytes } from '@updown/db';
import * as argon2 from 'argon2';
import { generateSecret, generateURI, verify as verificarTotp } from 'otplib';
import { ATOR_SISTEMA, exigirContexto, type Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';

/** Conteúdo do JWT do atendente. `stf` separa dele o token do assinante. */
export interface ConteudoTokenDeAtendente {
  sub: string;
  stf: true;
  papel: string;
  perm: string[];
  /**
   * Departamentos do papel (§6.2). Vai DENTRO do token, junto das permissões, para
   * a API não consultar o banco a cada requisição só para montar o `WHERE` da fila.
   * Trocar o papel de alguém corta as sessões abertas, então o escopo aqui nunca
   * sobrevive mais que o tempo entre a alteração e o corte.
   */
  can: string[];
}

/**
 * Login do atendente: senha Argon2id e, com `STAFF_MFA=true`, TOTP (§6.1).
 *
 * Com o segundo fator ligado são duas etapas, de propósito: a primeira confere a senha
 * e, se o atendente ainda não tem segundo fator, devolve o segredo para ele cadastrar
 * no aplicativo autenticador; a segunda exige o código.
 *
 * Com `STAFF_MFA=false` — o padrão desta versão de demonstração — a senha basta e a
 * primeira etapa já devolve a sessão. A trava foi desligada a pedido do negócio, para
 * a aprovação acontecer com uma conta curta digitada no telão. Ela não foi apagada:
 * quem entra aqui lê a conversa de todo assinante do departamento dele, e em ambiente
 * compartilhado senha sozinha não pode abrir essa porta.
 * TODO(segurança): religar antes disso acontecer.
 */
@Injectable()
export class AtendenteAuthService {
  private readonly logger = new Logger('atendente-auth');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly jwt: JwtService,
  ) {}

  async entrar(dados: LoginAtendente): Promise<SessaoDeAtendente | DesafioDeSegundoFator> {
    const ctx = exigirContexto();

    const resultado = await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const atendente = await tx.staffUser.findFirst({
        where: { email: dados.email.toLowerCase().trim(), deletedAt: null },
        include: { role: true },
      });

      // Mesma resposta para e-mail que não existe, senha errada e conta suspensa.
      // Distinguir diria a quem está tentando quais e-mails são de gente de verdade.
      const recusar = async (motivo: string) => {
        await auditar({
          action: 'staff.login_failed',
          entity: 'staff_user',
          entityId: atendente?.id ?? null,
          after: { email: dados.email.toLowerCase().trim(), motivo },
        });
        return { erro: 'credencial' } as const;
      };

      if (!atendente || atendente.status !== 'ativo') return recusar('desconhecido_ou_suspenso');

      const senhaConfere = await argon2
        .verify(atendente.passwordHash, dados.senha)
        .catch(() => false);
      if (!senhaConfere) return recusar('senha');

      // TODO(seguranca) parcial: em produção o painel fica na internet
      // (app.updown.com.br) e, com STAFF_MFA=false, `admin`/`admin` abriria a conversa
      // de todos os assinantes. Senha igual ao login não entra em produção — a conta
      // da demonstração precisa de senha própria (deploy/servidor/senha-do-painel.sh).
      // Resposta igual à de senha errada: não confirma para quem chuta que acertou.
      if (
        config().NODE_ENV === 'production' &&
        dados.senha.trim().toLowerCase() === atendente.email.trim().toLowerCase()
      ) {
        this.logger.error(
          { email: atendente.email },
          'senha igual ao login recusada em produção: troque com deploy/servidor/senha-do-painel.sh',
        );
        return recusar('senha_igual_ao_login');
      }

      // Segundo fator desligado: a senha basta e a sessão sai aqui. O registro em
      // auditoria diz `mfa: false` — quem ler a cadeia depois precisa saber que
      // aquele acesso passou sem o segundo fator, e não descobrir isso por dedução.
      if (!config().STAFF_MFA) {
        await tx.staffUser.update({
          where: { id: atendente.id },
          data: { lastLoginAt: new Date() },
        });
        await auditar({
          action: 'staff.login',
          entity: 'staff_user',
          entityId: atendente.id,
          after: { email: atendente.email, papel: atendente.role.key, mfa: false },
        });
        return {
          atendente: {
            id: atendente.id,
            nome: atendente.name,
            email: atendente.email,
            papel: atendente.role.key,
            permissoes: atendente.role.permissions,
            canais: atendente.role.channels,
          },
        } as const;
      }

      // Primeiro acesso: entrega o segredo do TOTP e para aqui. O atendente cadastra
      // no aplicativo e volta com o código — não existe login sem segundo fator.
      //
      // A condição olha só para o SEGREDO, nunca para `mfaEnabled`. Olhar para a
      // bandeira fazia quem tinha `mfa_enabled = false` gerar um segredo novo a cada
      // tentativa: o atendente cadastrava um código no autenticador, voltava, e o
      // servidor já tinha trocado o segredo por outro. Login impossível, em laço.
      // `mfaEnabled` passa a ser consequência da primeira verificação bem-sucedida.
      if (!atendente.mfaSecretEnc) {
        const segredo = generateSecret();
        await tx.staffUser.update({
          where: { id: atendente.id },
          data: { mfaSecretEnc: paraBytes(encryptField(segredo)) },
        });
        await auditar({
          action: 'staff.mfa_enrolled',
          entity: 'staff_user',
          entityId: atendente.id,
          after: { email: atendente.email },
        });
        return {
          desafio: {
            precisaDeTotp: true as const,
            segredoParaCadastro: segredo,
            urlParaQrCode: generateURI({
              issuer: 'UpDown Internet',
              label: atendente.email,
              secret: segredo,
            }),
          },
        } as const;
      }

      if (!dados.totp) {
        return {
          desafio: {
            precisaDeTotp: true as const,
            segredoParaCadastro: null,
            urlParaQrCode: null,
          },
        } as const;
      }

      const segredo = decryptOptional(atendente.mfaSecretEnc as Buffer);
      if (!segredo) return recusar('totp');

      // A tolerância padrão aceita a janela vizinha: relógio de celular atrasa, e
      // recusar por 30 segundos de diferença gera chamado interno, não segurança.
      const conferencia = await verificarTotp({ secret: segredo, token: dados.totp });
      if (!conferencia.valid) return recusar('totp');

      await tx.staffUser.update({
        where: { id: atendente.id },
        data: { lastLoginAt: new Date(), mfaEnabled: true },
      });

      await auditar({
        action: 'staff.login',
        entity: 'staff_user',
        entityId: atendente.id,
        after: { email: atendente.email, papel: atendente.role.key, mfa: true },
      });

      return {
        atendente: {
          id: atendente.id,
          nome: atendente.name,
          email: atendente.email,
          papel: atendente.role.key,
          permissoes: atendente.role.permissions,
          canais: atendente.role.channels,
        },
      } as const;
    });

    // O throw fica fora da transação: o registro da tentativa recusada precisa
    // sobreviver à resposta de erro. Mesma lição do reuso de refresh na sessão 2.
    if ('erro' in resultado) {
      this.logger.warn({ email: dados.email, ip: ctx.ip }, 'login de atendente recusado');
      // Com o segundo fator desligado, citar "código" mandaria o atendente procurar
      // um campo que a tela não tem.
      throw new UnauthorizedException({
        mensagem: config().STAFF_MFA
          ? 'E-mail, senha ou código não conferem.'
          : 'Usuário ou senha não conferem.',
      });
    }
    if ('desafio' in resultado && resultado.desafio) return resultado.desafio;

    const conteudo: ConteudoTokenDeAtendente = {
      sub: resultado.atendente.id,
      stf: true,
      papel: resultado.atendente.papel,
      perm: resultado.atendente.permissoes,
      can: resultado.atendente.canais,
    };

    return {
      // Sessão curta: o console fica aberto em máquina compartilhada de operação.
      accessToken: await this.jwt.signAsync(conteudo, { expiresIn: config().JWT_STAFF_TTL }),
      expiraEm: config().JWT_STAFF_TTL,
      atendente: resultado.atendente,
    };
  }

  /** Hash de senha no padrão que o seed e o console usam. */
  static async gerarHash(senha: string): Promise<string> {
    return argon2.hash(senha, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  }

  atorDe(conteudo: ConteudoTokenDeAtendente): Ator {
    return {
      kind: 'staff',
      id: conteudo.sub,
      // Atendente não tem `customer_id`: a RLS o reconhece pelo `actor_kind = staff`.
      customerId: null,
      sessaoId: randomUUID(),
    };
  }
}
