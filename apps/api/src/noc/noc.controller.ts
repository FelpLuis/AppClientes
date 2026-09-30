import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  ServiceUnavailableException,
  StreamableFile,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
  type RawBodyRequest,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { eventoDoNoc, type EventoDoNoc } from '@updown/contracts';
import type { Request } from 'express';
import { Publico } from '../comum/jwt.guard';
import { PipeZod } from '../comum/pipe-zod';
import { config } from '../config/config';
import { CABECALHO_ASSINATURA, CABECALHO_TIMESTAMP, conferir } from './assinatura';
import { NocService } from './noc.service';

/**
 * Sem JWT, com assinatura: quem chama é o servidor do NOC, não uma pessoa.
 *
 * Guard e não pipe, porque guard roda antes da validação — quem não assina não
 * recebe nem a lista de campos que faltam.
 */
@Injectable()
export class AssinaturaDoNocGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const segredo = config().NOC_SEGREDO;
    if (!segredo) {
      throw new ServiceUnavailableException({ mensagem: 'Integração com o NOC desligada.' });
    }
    const req = contexto.switchToHttp().getRequest<RawBodyRequest<Request>>();
    const corpo = req.rawBody ?? Buffer.alloc(0);
    const r = conferir(
      segredo,
      req.header(CABECALHO_TIMESTAMP),
      req.header(CABECALHO_ASSINATURA),
      corpo,
    );
    if (r !== 'ok') throw new ForbiddenException({ mensagem: `Assinatura do NOC recusada (${r}).` });
    return true;
  }
}

/**
 * Download de mídia pelo NOC. GET não tem corpo: o que se assina é o id da mídia,
 * com o mesmo timestamp e HMAC dos eventos.
 */
@Injectable()
export class AssinaturaDaMidiaGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const segredo = config().NOC_SEGREDO;
    if (!segredo) {
      throw new ServiceUnavailableException({ mensagem: 'Integração com o NOC desligada.' });
    }
    const req = contexto.switchToHttp().getRequest<Request>();
    const r = conferir(
      segredo,
      req.header(CABECALHO_TIMESTAMP),
      req.header(CABECALHO_ASSINATURA),
      Buffer.from(String(req.params.id ?? '')),
    );
    if (r !== 'ok') throw new ForbiddenException({ mensagem: `Assinatura do NOC recusada (${r}).` });
    return true;
  }
}

@ApiExcludeController()
@Controller('integracoes/noc')
export class NocController {
  constructor(private readonly noc: NocService) {}

  @Post('eventos')
  @Publico()
  @UseGuards(AssinaturaDoNocGuard)
  @HttpCode(HttpStatus.OK)
  async receber(@Body(new PipeZod(eventoDoNoc)) evento: EventoDoNoc) {
    const resultado = await this.noc.aplicar(evento);
    if (resultado === 'chamado_desconhecido') {
      throw new NotFoundException({ mensagem: 'Chamado não encontrado.' });
    }
    return { resultado };
  }

  /** Anexo que o cliente mandou pelo app, para o chat do NOC. Só mídia já liberada. */
  @Get('midia/:id')
  @Publico()
  @UseGuards(AssinaturaDaMidiaGuard)
  async midia(@Param('id', new ParseUUIDPipe()) id: string) {
    const midia = await this.noc.midiaParaONoc(id);
    if (!midia) throw new NotFoundException({ mensagem: 'Mídia não encontrada ou ainda não liberada.' });
    return new StreamableFile(midia.conteudo, { type: midia.mime, length: midia.conteudo.length });
  }
}
