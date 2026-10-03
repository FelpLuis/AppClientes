import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  Post,
  ServiceUnavailableException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { Publico } from '../comum/jwt.guard';
import { PipeZod } from '../comum/pipe-zod';
import { config } from '../config/config';
import { chaveConfere } from './chave';
import { opaLigado } from './espelho';
import { chamadaDoOpa, OpaService, type ChamadaDoOpa } from './opa.service';

/**
 * Duas conferências: a chave no caminho da URL cadastrada no Opa e o `x-signature`,
 * que o Opa manda com o "token segurança" da integração (conferido em 03/10/2026:
 * o valor vem em claro, igual em toda chamada).
 *
 * Qualquer recusa responde 404, como rota inexistente: quem varre a API não aprende
 * que existe uma integração aqui.
 */
@Injectable()
export class ChaveDoOpaGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    if (!opaLigado()) {
      throw new ServiceUnavailableException({ mensagem: 'Integração com o Opa!Suite desligada.' });
    }
    const { OPA_CHAVE_ENTRADA, OPA_WEBCHAT_SEGURANCA } = config();
    const req = contexto.switchToHttp().getRequest<Request>();
    const chave = req.params.chave;
    if (typeof chave !== 'string' || !chaveConfere(OPA_CHAVE_ENTRADA, chave)) throw new NotFoundException();
    // GET é o teste de URL do painel do Opa, que não assina.
    if (req.method !== 'GET' && !chaveConfere(OPA_WEBCHAT_SEGURANCA, req.header('x-signature'))) {
      throw new NotFoundException();
    }
    return true;
  }
}

/**
 * "API de envio de mensagens" do Webchat do Opa!Suite (Integrar aplicativo próprio):
 * o Opa chama esta rota com cada mensagem de atendente ou robô do canal.
 */
@ApiExcludeController()
@Controller('integracoes/opa/mensagens/:chave')
export class OpaController {
  private readonly logger = new Logger('opa');

  constructor(private readonly opa: OpaService) {}

  @Post()
  @Publico()
  @UseGuards(ChaveDoOpaGuard)
  @HttpCode(HttpStatus.OK)
  async receber(@Body(new PipeZod(chamadaDoOpa)) chamada: ChamadaDoOpa) {
    const resultado = await this.opa.aplicar(chamada);
    // Ignorado é a conversa de quem não é do app (o canal é o do site): nem o id fica.
    if (resultado !== 'ignorado') {
      this.logger.log({ resultado, atendimento: chamada.customerService._id }, 'mensagem do Opa');
    }
    return { ok: true };
  }

  @Get()
  @Publico()
  @UseGuards(ChaveDoOpaGuard)
  testar() {
    return { ok: true };
  }
}
