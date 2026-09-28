import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  atualizarAtendente,
  criarAtendente,
  criarPapel,
  editarPapel,
  loginAtendente,
  redefinirSenhaDeAtendente,
  revelarDocumento,
} from '@updown/contracts';
import type {
  AtendenteDoConsole,
  AtualizarAtendente,
  CriarAtendente,
  CriarPapel,
  DocumentoRevelado,
  EditarPapel,
  LoginAtendente,
  PapelDoConsole,
  RedefinirSenhaDeAtendente,
  RevelarDocumento,
} from '@updown/contracts';
import { decryptOptional } from '@updown/db';
import type { Ator } from '../comum/contexto';
import { exigirClienteNoEscopo } from '../comum/escopo-de-canal';
import { AtorAtual, Publico } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { ExigePermissao, SoAtendente } from '../comum/papel.guard';
import { PipeZod } from '../comum/pipe-zod';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { AtendenteAuthService } from './atendente-auth.service';
import { AtendentesService } from './atendentes.service';
import { AuditoriaService } from './auditoria.service';
import { PapeisService } from './papeis.service';

@ApiTags('console do atendente')
@Controller('staff')
export class AtendenteController {
  constructor(
    private readonly auth: AtendenteAuthService,
    private readonly auditoria: AuditoriaService,
    private readonly atendentes: AtendentesService,
    private readonly papeisDoConsole: PapeisService,
    private readonly uow: UnidadeDeTrabalho,
  ) {}

  @Publico()
  @Post('login')
  @LimiteDeTaxa({ limite: 10, janelaSegundos: 900, porCampoDoCorpo: 'email' })
  @ApiOperation({
    summary: 'Login do atendente',
    description:
      'Senha Argon2id e TOTP obrigatório. Sem o código, devolve o desafio de segundo ' +
      'fator; no primeiro acesso, devolve também o segredo para cadastrar.',
  })
  entrar(@Body(new PipeZod(loginAtendente)) corpo: LoginAtendente) {
    return this.auth.entrar(corpo);
  }

  @SoAtendente()
  @Get('customers/:id/audit')
  @ApiOperation({
    summary: 'Linha do tempo de auditoria do cliente',
    description:
      'Cada elo traz autor, horário, IP e hash, e a resposta diz se a cadeia fecha. ' +
      'Auditoria que ninguém consegue conferir é um log com nome bonito.',
  })
  linhaDoTempo(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) clienteId: string,
    @Query('limite') limite?: string,
  ) {
    return this.auditoria.doCliente(ator, clienteId, Math.min(Number(limite) || 200, 500));
  }

  @ExigePermissao('doc.reveal')
  @Post('customers/:id/reveal-document')
  @LimiteDeTaxa({ limite: 20, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Revela o documento do cliente',
    description:
      'Exige justificativa e gera evento de auditoria (§6.3). O documento aparece ' +
      'mascarado por padrão em todo o resto do console.',
  })
  async revelar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) clienteId: string,
    @Body(new PipeZod(revelarDocumento)) corpo: RevelarDocumento,
  ): Promise<DocumentoRevelado> {
    return this.uow.executar(ator, async (tx, auditar) => {
      // Departamento antes do documento (§6.2). `doc.reveal` responde "esta pessoa
      // pode ver documento?"; isto responde "de quem". Sem a segunda pergunta, o
      // financeiro revelaria o CPF de qualquer assinante da base — inclusive de quem
      // nunca falou com o financeiro.
      await exigirClienteNoEscopo(tx, ator, clienteId);

      const cliente = await tx.customer.findUniqueOrThrow({
        where: { id: clienteId },
        select: { docEnc: true, docType: true },
      });

      // A justificativa entra no audit_log. É o que transforma "o atendente pode ver"
      // em "o atendente respondeu por ter visto".
      await auditar({
        action: 'doc.reveal',
        entity: 'customer',
        entityId: clienteId,
        before: { visivel: 'mascarado' },
        after: {
          visivel: 'completo',
          tipo: cliente.docType,
          justificativa: corpo.justificativa,
        },
      });

      return {
        documento: decryptOptional(cliente.docEnc as Buffer) ?? '',
        reveladoEm: new Date().toISOString(),
      };
    });
  }

  // ------------------------------------------- contas do console (§6.1, §6.2)
  //
  // `staff.read` vê; `staff.write` mexe. A divisão já existia no seed da sessão 4 —
  // o supervisor tem `staff.read` e o administrador tem `*` —, e é ela que deixa o
  // supervisor conferir quem tem acesso sem poder se promover.

  @ExigePermissao('staff.read')
  @Get('users')
  @ApiOperation({
    summary: 'Contas do console',
    description:
      'Nome, papel, situação, se já cadastrou segundo fator e último acesso. ' +
      'Senha e segredo do TOTP não saem daqui — nem mascarados.',
  })
  contas(@AtorAtual() ator: Ator): Promise<AtendenteDoConsole[]> {
    return this.atendentes.listar(ator);
  }

  @ExigePermissao('staff.read')
  @Get('roles')
  @ApiOperation({
    summary: 'Papéis disponíveis e o que cada um autoriza',
    description:
      'Traz a contagem de contas ativas por papel: é o que deixa a tela avisar ' +
      '"este é o último administrador" antes do clique, e não depois.',
  })
  papeis(@AtorAtual() ator: Ator): Promise<PapelDoConsole[]> {
    return this.atendentes.papeis(ator);
  }

  @ExigePermissao('staff.write')
  @Post('users')
  @ApiOperation({
    summary: 'Cria uma conta do console',
    description:
      'A senha inicial vira Argon2id e não volta na resposta nem entra no ' +
      '`audit_log`. Com `STAFF_MFA=true`, o segundo fator é cadastrado no primeiro acesso.',
  })
  criarConta(
    @AtorAtual() ator: Ator,
    @Body(new PipeZod(criarAtendente)) corpo: CriarAtendente,
  ): Promise<AtendenteDoConsole> {
    return this.atendentes.criar(ator, corpo);
  }

  @ExigePermissao('staff.write')
  @Patch('users/:id')
  @ApiOperation({
    summary: 'Altera nome, papel ou situação de uma conta',
    description:
      'Trocar o papel é alteração de permissão (invariante 1): gera elo próprio no ' +
      '`audit_log` com o antes e o depois, e corta as sessões abertas da conta.',
  })
  alterarConta(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(atualizarAtendente)) corpo: AtualizarAtendente,
  ): Promise<AtendenteDoConsole> {
    return this.atendentes.atualizar(ator, id, corpo);
  }

  @ExigePermissao('staff.write')
  @Post('users/:id/password')
  @LimiteDeTaxa({ limite: 20, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Redefine a senha de uma conta do console',
    description:
      'Exige motivo, que vai para o `audit_log` — a senha, não. Encerra as sessões ' +
      'abertas da conta: senha antiga inválida, sessão nascida dela também.',
  })
  redefinirSenha(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new PipeZod(redefinirSenhaDeAtendente)) corpo: RedefinirSenhaDeAtendente,
  ): Promise<AtendenteDoConsole> {
    return this.atendentes.redefinirSenha(ator, id, corpo);
  }

  @ExigePermissao('staff.write')
  @Post('users/:id/mfa-reset')
  @ApiOperation({
    summary: 'Zera o segundo fator da conta',
    description:
      'Para quando o celular foi trocado ou perdido. O próximo acesso entrega um ' +
      'segredo novo para cadastrar. Fica na cadeia de auditoria.',
  })
  resetarMfa(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AtendenteDoConsole> {
    return this.atendentes.resetarMfa(ator, id);
  }

  @ExigePermissao('staff.write')
  @Delete('users/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove uma conta do console',
    description:
      'Remoção lógica: a conta responde por chamados e por elos de auditoria, e ' +
      'apagar a linha transformaria a linha do tempo em "Desconhecido respondeu".',
  })
  async removerConta(
    @AtorAtual() ator: Ator,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.atendentes.remover(ator, id);
  }

  // ------------------------------------------------ papéis de acesso (24/09/2026)

  @ExigePermissao('staff.write')
  @Post('roles')
  @ApiOperation({
    summary: 'Cria um papel de acesso',
    description: 'Permissões só do catálogo (`CATALOGO_DE_PERMISSOES`). Fica no `audit_log`.',
  })
  criarPapel(
    @AtorAtual() ator: Ator,
    @Body(new PipeZod(criarPapel)) corpo: CriarPapel,
  ): Promise<PapelDoConsole> {
    return this.papeisDoConsole.criar(ator, corpo);
  }

  @ExigePermissao('staff.write')
  @Patch('roles/:chave')
  @ApiOperation({
    summary: 'Edita nome, permissões ou departamentos de um papel',
    description:
      'Alteração de permissão de todas as contas do papel: elo no `audit_log` e sessões ' +
      'dessas contas cortadas. Recusa tirar o último poder de administrar o console.',
  })
  editarPapel(
    @AtorAtual() ator: Ator,
    @Param('chave') chave: string,
    @Body(new PipeZod(editarPapel)) corpo: EditarPapel,
  ): Promise<PapelDoConsole> {
    return this.papeisDoConsole.editar(ator, chave, corpo);
  }

  @ExigePermissao('staff.write')
  @Delete('roles/:chave')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Exclui um papel sem contas',
    description: 'Exclusão lógica. Recusa (409) enquanto houver conta com o papel, ativa ou suspensa.',
  })
  async excluirPapel(@AtorAtual() ator: Ator, @Param('chave') chave: string): Promise<void> {
    await this.papeisDoConsole.excluir(ator, chave);
  }
}
