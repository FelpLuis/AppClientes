import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { CriarPapel, EditarPapel, PapelDoConsole } from '@updown/contracts';
import { podeAdministrarContas } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { SessoesDeAtendente } from '../comum/sessoes-de-atendente';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';

/**
 * Papéis de acesso pelo painel: incluir, editar e excluir (pedido de 24/09/2026).
 *
 * As mesmas travas das contas, vistas pelo lado do papel:
 *
 * - **Editar um papel é alterar a permissão de todo mundo que o usa** (invariante 1).
 *   Elo `staff.role_updated` com o antes e o depois, e as sessões dessas pessoas são
 *   cortadas — o token de 8 h carrega permissões e departamentos dentro dele.
 * - **O console nunca fica sem administrador.** Tirar `staff.write` de um papel só
 *   passa se sobrar conta ativa, em OUTRO papel, que administre.
 * - **Excluir é lógico, e só papel vazio.** A chave fica reservada: o `audit_log` cita
 *   o papel pela chave, e reaproveitá-la faria um elo antigo apontar para outro poder.
 */
@Injectable()
export class PapeisService {
  private readonly logger = new Logger('papeis');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly sessoes: SessoesDeAtendente,
  ) {}

  async criar(ator: Ator, dados: CriarPapel): Promise<PapelDoConsole> {
    return this.uow.executar(ator, async (tx, auditar) => {
      const jaExiste = await tx.role.findUnique({
        where: { key: dados.chave },
        select: { deletedAt: true },
      });
      if (jaExiste) {
        throw new ConflictException({
          mensagem: jaExiste.deletedAt
            ? 'Já existiu um papel com esta chave e ele foi excluído. Use outra chave.'
            : 'Já existe um papel com esta chave.',
        });
      }

      const criado = await tx.role.create({
        data: {
          key: dados.chave,
          name: dados.nome,
          permissions: dados.permissoes,
          channels: dados.canais,
        },
      });

      await auditar({
        action: 'staff.role_created',
        entity: 'role',
        entityId: criado.id,
        after: {
          papel: criado.key,
          nome: criado.name,
          permissoes: criado.permissions,
          departamentos: criado.channels,
        },
      });

      return { chave: criado.key, nome: criado.name, permissoes: criado.permissions, canais: criado.channels, atendentes: 0 };
    });
  }

  async editar(ator: Ator, chave: string, dados: EditarPapel): Promise<PapelDoConsole> {
    const { papel, contas } = await this.uow.executar(ator, async (tx, auditar) => {
      const antes = await this.acharPapel(tx, chave);

      const permissoes = dados.permissoes ?? antes.permissions;
      const perdePoder =
        podeAdministrarContas(antes.permissions) && !podeAdministrarContas(permissoes);
      if (perdePoder) {
        if (ator.id && (await this.contasDoPapel(tx, antes.id)).includes(ator.id)) {
          throw new ForbiddenException({
            mensagem: 'Você não pode tirar do seu próprio papel o poder de administrar contas.',
          });
        }
        await this.exigirAdministradorForaDoPapel(tx, antes.id);
      }

      const depois = await tx.role.update({
        where: { id: antes.id },
        data: {
          ...(dados.nome !== undefined ? { name: dados.nome } : {}),
          ...(dados.permissoes !== undefined ? { permissions: dados.permissoes } : {}),
          ...(dados.canais !== undefined ? { channels: dados.canais } : {}),
          updatedAt: new Date(),
        },
      });

      await auditar({
        action: 'staff.role_updated',
        entity: 'role',
        entityId: antes.id,
        before: { nome: antes.name, permissoes: antes.permissions, departamentos: antes.channels },
        after: {
          papel: depois.key,
          nome: depois.name,
          permissoes: depois.permissions,
          departamentos: depois.channels,
        },
      });

      const ativas = await tx.staffUser.count({
        where: { roleId: antes.id, deletedAt: null, status: 'ativo' },
      });
      const mudouPoder = dados.permissoes !== undefined || dados.canais !== undefined;
      return {
        papel: {
          chave: depois.key,
          nome: depois.name,
          permissoes: depois.permissions,
          canais: depois.channels,
          atendentes: ativas,
        },
        contas: mudouPoder ? await this.contasDoPapel(tx, antes.id) : [],
      };
    });

    // Depois do COMMIT, pelo mesmo motivo de `AtendentesService.cortarSessao`.
    for (const id of contas) await this.cortarSessao(id);
    return papel;
  }

  async excluir(ator: Ator, chave: string): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const papel = await this.acharPapel(tx, chave);

      // Suspensa também conta: reativar a pessoa depois cairia num papel que não existe.
      const contas = await tx.staffUser.count({ where: { roleId: papel.id, deletedAt: null } });
      if (contas > 0) {
        throw new ConflictException({
          mensagem:
            contas === 1
              ? 'Ainda há 1 conta com este papel. Mova a pessoa para outro papel antes de excluir.'
              : `Ainda há ${contas} contas com este papel. Mova essas pessoas para outro papel antes de excluir.`,
        });
      }

      await tx.role.update({
        where: { id: papel.id },
        data: { deletedAt: new Date(), updatedAt: new Date() },
      });

      await auditar({
        action: 'staff.role_removed',
        entity: 'role',
        entityId: papel.id,
        before: { papel: papel.key, nome: papel.name, permissoes: papel.permissions, departamentos: papel.channels },
        after: { removido: true },
      });
    });
  }

  // ------------------------------------------------------------------ apoio

  private async acharPapel(tx: Tx, chave: string) {
    const papel = await tx.role.findFirst({ where: { key: chave, deletedAt: null } });
    if (!papel) throw new NotFoundException({ mensagem: 'Este papel não existe mais.' });
    return papel;
  }

  private async contasDoPapel(tx: Tx, roleId: string): Promise<string[]> {
    const contas = await tx.staffUser.findMany({
      where: { roleId, deletedAt: null },
      select: { id: true },
    });
    return contas.map((c) => c.id);
  }

  private async exigirAdministradorForaDoPapel(tx: Tx, roleId: string): Promise<void> {
    const outras = await tx.staffUser.findMany({
      where: { deletedAt: null, status: 'ativo', roleId: { not: roleId } },
      select: { role: { select: { permissions: true } } },
    });
    if (!outras.some((o) => podeAdministrarContas(o.role.permissions))) {
      throw new ConflictException({
        mensagem:
          'Este é o único papel com contas que administram o console. Dê esse poder a outro ' +
          'papel com alguém ativo antes de tirá-lo deste.',
      });
    }
  }

  private async cortarSessao(id: string): Promise<void> {
    try {
      await this.sessoes.revogar(id);
    } catch (e) {
      this.logger.error(
        { atendente: id, erro: e instanceof Error ? e.message : 'desconhecido' },
        'papel alterado, mas a sessao aberta NAO foi cortada',
      );
    }
  }
}
