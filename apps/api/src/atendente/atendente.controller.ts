import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { loginAtendente, revelarDocumento } from '@updown/contracts';
import type { DocumentoRevelado, LoginAtendente, RevelarDocumento } from '@updown/contracts';
import { decryptOptional } from '@updown/db';
import type { Ator } from '../comum/contexto';
import { AtorAtual, Publico } from '../comum/jwt.guard';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { ExigePermissao, SoAtendente } from '../comum/papel.guard';
import { PipeZod } from '../comum/pipe-zod';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { AtendenteAuthService } from './atendente-auth.service';
import { AuditoriaService } from './auditoria.service';

@ApiTags('console do atendente')
@Controller('staff')
export class AtendenteController {
  constructor(
    private readonly auth: AtendenteAuthService,
    private readonly auditoria: AuditoriaService,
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
}
