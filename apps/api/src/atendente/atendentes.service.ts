import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  AtendenteDoConsole,
  AtualizarAtendente,
  CriarAtendente,
  PapelDoConsole,
  RedefinirSenhaDeAtendente,
} from '@updown/contracts';
import { podeAdministrarContas } from '@updown/contracts';
import { Prisma } from '@updown/db';
import type { Ator } from '../comum/contexto';
import { SessoesDeAtendente } from '../comum/sessoes-de-atendente';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { AtendenteAuthService } from './atendente-auth.service';

/** O que a lista precisa de cada conta. Senha e segredo do TOTP não entram aqui. */
const SELECAO = {
  id: true,
  name: true,
  email: true,
  status: true,
  mfaSecretEnc: true,
  lastLoginAt: true,
  createdAt: true,
  role: { select: { id: true, key: true, name: true, permissions: true, channels: true } },
} satisfies Prisma.StaffUserSelect;

type LinhaDeAtendente = Prisma.StaffUserGetPayload<{ select: typeof SELECAO }>;

/**
 * Administração das contas do console (§6.1, §6.2).
 *
 * Três coisas separam isto de um CRUD:
 *
 * 1. **Toda alteração deixa elo no `audit_log`.** A invariante 1 do CLAUDE.md cita
 *    "alteração de permissão" por nome. Promover alguém a administrador é dar acesso
 *    ao chamado de todo assinante e ao documento de todo mundo; se isso não aparece
 *    na cadeia, ninguém responde por ter feito.
 *
 * 2. **A senha nunca é lida, logada nem devolvida.** Só o Argon2id vai ao banco, e o
 *    evento de auditoria registra que houve troca — não o valor, nem o hash.
 *
 * 3. **Ninguém consegue deixar o console sem administrador.** Rebaixar, suspender ou
 *    remover a última conta capaz de administrar é recusado, e mexer no próprio papel
 *    ou no próprio status também. Não existe rota para consertar isso de fora: o
 *    conserto seria `UPDATE` na mão, no Postgres, por quem tiver a senha do dono.
 */
@Injectable()
export class AtendentesService {
  private readonly logger = new Logger('atendentes');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly sessoes: SessoesDeAtendente,
  ) {}

  async listar(ator: Ator): Promise<AtendenteDoConsole[]> {
    return this.uow.executar(ator, async (tx) => {
      const linhas = await tx.staffUser.findMany({
        where: { deletedAt: null },
        select: SELECAO,
        orderBy: [{ status: 'asc' }, { name: 'asc' }],
      });
      return linhas.map((l) => paraConsole(l, ator.id));
    });
  }

  /**
   * Papéis disponíveis, com a contagem de quem usa cada um.
   *
   * A contagem não é enfeite: é o que deixa a tela avisar "este é o único
   * administrador" antes do clique, em vez de recusar depois dele.
   */
  async papeis(ator: Ator): Promise<PapelDoConsole[]> {
    return this.uow.executar(ator, async (tx) => {
      const papeis = await tx.role.findMany({
        where: { deletedAt: null },
        select: {
          key: true,
          name: true,
          permissions: true,
          channels: true,
          _count: { select: { staffUsers: { where: { deletedAt: null, status: 'ativo' } } } },
        },
        orderBy: { name: 'asc' },
      });

      return papeis.map((p) => ({
        chave: p.key,
        nome: p.name,
        permissoes: p.permissions,
        canais: p.channels,
        atendentes: p._count.staffUsers,
      }));
    });
  }

  async criar(ator: Ator, dados: CriarAtendente): Promise<AtendenteDoConsole> {
    // Fora da transação de propósito: o Argon2id custa ~50 ms por desenho, e segurar
    // uma transação aberta nesse tempo é prender conexão do pool à toa.
    const hash = await AtendenteAuthService.gerarHash(dados.senha);

    return this.uow.executar(ator, async (tx, auditar) => {
      const papel = await this.acharPapel(tx, dados.papel);

      const jaExiste = await tx.staffUser.findUnique({
        where: { email: dados.email },
        select: { deletedAt: true },
      });
      if (jaExiste) {
        // A conta removida continua segurando o e-mail: o `tickets.assigned_to`
        // aponta para ela e o `audit_log` cita o id dela. Apagar de verdade para
        // liberar o endereço seria reescrever histórico para caber um cadastro.
        throw new ConflictException({
          mensagem: jaExiste.deletedAt
            ? 'Já existiu uma conta com este e-mail e ela foi removida. Use outro endereço.'
            : 'Já existe uma conta com este e-mail.',
        });
      }

      const criado = await tx.staffUser.create({
        data: {
          roleId: papel.id,
          email: dados.email,
          name: dados.nome,
          passwordHash: hash,
        },
        select: SELECAO,
      });

      // `after` sem senha e sem hash. O que a auditoria precisa responder é "quem
      // ganhou acesso, com qual papel, por ordem de quem" — o hash não ajuda nisso
      // e vira material de ataque offline para quem ler a cadeia.
      await auditar({
        action: 'staff.user_created',
        entity: 'staff_user',
        entityId: criado.id,
        after: {
          email: criado.email,
          nome: criado.name,
          papel: papel.key,
          permissoes: papel.permissions,
          departamentos: papel.channels,
        },
      });

      return paraConsole(criado, ator.id);
    });
  }

  async atualizar(ator: Ator, id: string, dados: AtualizarAtendente): Promise<AtendenteDoConsole> {
    const { conta, precisaCortar } = await this.uow.executar(ator, async (tx, auditar) => {
      const antes = await this.acharConta(tx, id);

      if ((dados.papel !== undefined || dados.status !== undefined) && id === ator.id) {
        // Trocar o próprio papel é autopromoção sem revisão; suspender a si mesmo é
        // se trancar do lado de fora. Renomear a si mesmo continua liberado.
        throw new ForbiddenException({
          mensagem: 'Você não pode alterar o próprio papel nem o próprio acesso.',
        });
      }

      const papel =
        dados.papel !== undefined && dados.papel !== antes.role.key
          ? await this.acharPapel(tx, dados.papel)
          : null;

      const perdePoder =
        (papel !== null && !podeAdministrarContas(papel.permissions)) ||
        dados.status === 'suspenso';
      if (perdePoder) await this.exigirOutroAdministrador(tx, antes);

      const depois = await tx.staffUser.update({
        where: { id },
        data: {
          ...(dados.nome !== undefined ? { name: dados.nome } : {}),
          ...(papel ? { roleId: papel.id } : {}),
          ...(dados.status !== undefined ? { status: dados.status } : {}),
        },
        select: SELECAO,
      });

      // Um evento por natureza de mudança, e não um `staff.user_updated` guarda-chuva:
      // quem procura "quem virou administrador este mês" precisa de uma ação para
      // filtrar, não de um JSON para ler linha a linha.
      if (papel) {
        await auditar({
          action: 'staff.role_changed',
          entity: 'staff_user',
          entityId: id,
          // O departamento entra no elo junto das permissões: mudar de `suporte`
          // para `financeiro` não altera o que a pessoa pode fazer, altera de quem
          // ela passa a ver a conversa. Quem ler a cadeia depois precisa das duas.
          before: {
            papel: antes.role.key,
            permissoes: antes.role.permissions,
            departamentos: antes.role.channels,
          },
          after: {
            papel: papel.key,
            permissoes: papel.permissions,
            departamentos: papel.channels,
            email: antes.email,
          },
        });
      }
      if (dados.status !== undefined && dados.status !== antes.status) {
        await auditar({
          action: 'staff.status_changed',
          entity: 'staff_user',
          entityId: id,
          before: { status: antes.status },
          after: { status: dados.status, email: antes.email },
        });
      }
      if (dados.nome !== undefined && dados.nome !== antes.name) {
        await auditar({
          action: 'staff.user_renamed',
          entity: 'staff_user',
          entityId: id,
          before: { nome: antes.name },
          after: { nome: dados.nome, email: antes.email },
        });
      }

      // Papel novo ou acesso suspenso: o token que a pessoa já tem carrega as
      // permissões antigas por até 8 h, e o corte é o que interrompe isso.
      return {
        conta: paraConsole(depois, ator.id),
        precisaCortar: papel !== null || dados.status !== undefined,
      };
    });

    if (precisaCortar) await this.cortarSessao(id);
    return conta;
  }

  async redefinirSenha(
    ator: Ator,
    id: string,
    dados: RedefinirSenhaDeAtendente,
  ): Promise<AtendenteDoConsole> {
    const hash = await AtendenteAuthService.gerarHash(dados.senha);

    const atualizada = await this.uow.executar(ator, async (tx, auditar) => {
      const conta = await this.acharConta(tx, id);

      const depois = await tx.staffUser.update({
        where: { id },
        data: { passwordHash: hash },
        select: SELECAO,
      });

      await auditar({
        action: 'staff.password_reset',
        entity: 'staff_user',
        entityId: id,
        // Nem a senha, nem o hash, nem o tamanho dela. O motivo é o que interessa —
        // é ele que transforma "o administrador podia" em "respondeu por ter feito".
        after: { email: conta.email, motivo: dados.motivo },
      });

      return paraConsole(depois, ator.id);
    });

    // Senha trocada encerra o que estava aberto — inclusive a sessão de quem trocou,
    // quando trocou a própria. É o comportamento certo: a senha antiga não vale mais,
    // e a sessão nascida dela também não.
    await this.cortarSessao(id);
    return atualizada;
  }

  /**
   * Zera o segundo fator da conta.
   *
   * Existe porque celular quebra e é trocado. Sem esta rota, a única saída seria
   * `UPDATE` na mão no Postgres — e alguém acabaria desligando `STAFF_MFA` para toda
   * a empresa por causa de um aparelho perdido.
   */
  async resetarMfa(ator: Ator, id: string): Promise<AtendenteDoConsole> {
    const atualizada = await this.uow.executar(ator, async (tx, auditar) => {
      const conta = await this.acharConta(tx, id);

      const depois = await tx.staffUser.update({
        where: { id },
        data: { mfaSecretEnc: null, mfaEnabled: false },
        select: SELECAO,
      });

      await auditar({
        action: 'staff.mfa_reset',
        entity: 'staff_user',
        entityId: id,
        before: { mfaCadastrado: conta.mfaSecretEnc !== null },
        after: { mfaCadastrado: false, email: conta.email },
      });

      return paraConsole(depois, ator.id);
    });

    // O próximo login entrega um segredo novo para cadastrar. Até lá a conta está com
    // um fator só — por isso o evento fica na cadeia, e não num log solto.
    await this.cortarSessao(id);
    return atualizada;
  }

  /**
   * Remoção lógica.
   *
   * `updown_app` não tem `DELETE` em tabela nenhuma (migration 010), e isso é
   * proposital: a conta aparece em `tickets.assigned_to` e em cada elo de auditoria
   * que ela gerou. Apagar a linha transformaria a linha do tempo em "Desconhecido
   * respondeu ao chamado".
   */
  async remover(ator: Ator, id: string): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const conta = await this.acharConta(tx, id);

      if (id === ator.id) {
        throw new ForbiddenException({ mensagem: 'Você não pode remover a própria conta.' });
      }
      await this.exigirOutroAdministrador(tx, conta);

      await tx.staffUser.update({
        where: { id },
        data: { deletedAt: new Date(), status: 'suspenso' },
      });

      await auditar({
        action: 'staff.user_removed',
        entity: 'staff_user',
        entityId: id,
        before: { email: conta.email, papel: conta.role.key, status: conta.status },
        after: { removido: true },
      });
    });

    await this.cortarSessao(id);
  }

  // ------------------------------------------------------------------ apoio

  private async acharConta(tx: Tx, id: string): Promise<LinhaDeAtendente> {
    const conta = await tx.staffUser.findFirst({
      where: { id, deletedAt: null },
      select: SELECAO,
    });
    if (!conta) throw new NotFoundException({ mensagem: 'Esta conta não existe mais.' });
    return conta;
  }

  private async acharPapel(tx: Tx, chave: string) {
    const papel = await tx.role.findFirst({
      where: { key: chave, deletedAt: null },
      select: { id: true, key: true, permissions: true, channels: true },
    });
    if (!papel) throw new BadRequestException({ mensagem: 'Este papel não existe.' });
    return papel;
  }

  /**
   * Recusa quando a conta em questão é a última que ainda administra o console.
   *
   * A contagem olha para a PERMISSÃO, não para a chave `admin`: um papel novo com
   * `staff.*` administra tanto quanto o papel chamado "Administrador", e amarrar a
   * regra ao nome faria a trava proteger a palavra em vez da capacidade.
   */
  private async exigirOutroAdministrador(tx: Tx, conta: LinhaDeAtendente): Promise<void> {
    if (!podeAdministrarContas(conta.role.permissions)) return;
    if (conta.status !== 'ativo') return;

    const ativos = await tx.staffUser.findMany({
      where: { deletedAt: null, status: 'ativo', id: { not: conta.id } },
      select: { role: { select: { permissions: true } } },
    });

    if (!ativos.some((a) => podeAdministrarContas(a.role.permissions))) {
      throw new ConflictException({
        mensagem:
          'Esta é a única conta que administra o console. Promova outra pessoa antes de ' +
          'suspender, rebaixar ou remover esta.',
      });
    }
  }

  /**
   * Corta as sessões abertas da conta. **Sempre depois do COMMIT.**
   *
   * O corte é escrita no Redis, que não participa do rollback: dentro da transação,
   * uma falha posterior deixaria a pessoa deslogada por uma alteração que nunca
   * aconteceu.
   *
   * A falha do Redis não derruba a resposta — o banco já tem a verdade, e um 500
   * aqui faria a tela dizer que não salvou o que salvou. Mas ela vai para o log como
   * aviso, porque o efeito é real: a pessoa suspensa segue com o token velho até ele
   * expirar, e isso precisa aparecer para quem opera.
   */
  private async cortarSessao(id: string): Promise<void> {
    try {
      await this.sessoes.revogar(id);
    } catch (e) {
      this.logger.error(
        { atendente: id, erro: e instanceof Error ? e.message : 'desconhecido' },
        'alteracao gravada, mas a sessao aberta NAO foi cortada',
      );
    }
  }
}

// `atorId` é `string | null` porque o `Ator` de sistema não tem id. Aqui ele só
// decide a marca "sou eu" da linha — nulo nunca casa, que é a resposta certa.
function paraConsole(l: LinhaDeAtendente, atorId: string | null): AtendenteDoConsole {
  return {
    id: l.id,
    nome: l.name,
    email: l.email,
    papel: l.role.key,
    papelNome: l.role.name,
    canais: l.role.channels,
    permissoes: l.role.permissions,
    status: l.status === 'ativo' ? 'ativo' : 'suspenso',
    mfaCadastrado: l.mfaSecretEnc !== null,
    ultimoAcesso: l.lastLoginAt?.toISOString() ?? null,
    criadoEm: l.createdAt.toISOString(),
    souEu: l.id === atorId,
  };
}
