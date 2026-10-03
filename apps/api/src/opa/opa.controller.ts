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
  Req,
  ServiceUnavailableException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
  type RawBodyRequest,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { Publico } from '../comum/jwt.guard';
import { PipeZod } from '../comum/pipe-zod';
import { RedisService } from '../comum/redis.service';
import { config } from '../config/config';
import { cabecalhosSemCredencial, chaveConfere } from './chave';

/** Lista no Redis com as últimas chamadas do Opa, para conferir o formato. */
export const CHAVE_AMOSTRAS = 'opa:entrada:amostras';
const MAX_AMOSTRAS = 50;
const VALIDADE_AMOSTRAS_S = 7 * 24 * 3600;

/**
 * Chave errada responde 404, como rota inexistente: quem varre a API não aprende
 * que existe uma integração aqui.
 */
@Injectable()
export class ChaveDoOpaGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const esperada = config().OPA_CHAVE_ENTRADA;
    if (!esperada) {
      throw new ServiceUnavailableException({ mensagem: 'Integração com o Opa!Suite desligada.' });
    }
    const req = contexto.switchToHttp().getRequest<Request>();
    const chave = req.params.chave;
    if (typeof chave !== 'string' || !chaveConfere(esperada, chave)) throw new NotFoundException();
    return true;
  }
}

/**
 * Formato do que o Opa manda ainda não documentado: aceita qualquer objeto ou lista
 * e guarda como veio. Trocar por um contrato de verdade quando a amostra chegar.
 */
const chamadaDoOpa = z.union([z.record(z.unknown()), z.array(z.unknown())]);

/**
 * "API de envio de mensagens" do Webchat do Opa!Suite (Integrar aplicativo próprio):
 * o Opa chama esta rota com a mensagem do atendente para o nosso app entregar.
 *
 * Primeira etapa: só registra. A conversa do app ainda segue pelo chat do NOC.
 */
@ApiExcludeController()
@Controller('integracoes/opa/mensagens/:chave')
export class OpaController {
  private readonly logger = new Logger('opa');

  constructor(private readonly redis: RedisService) {}

  @Post()
  @Publico()
  @UseGuards(ChaveDoOpaGuard)
  @HttpCode(HttpStatus.OK)
  async receber(
    @Body(new PipeZod(chamadaDoOpa)) corpo: z.infer<typeof chamadaDoOpa>,
    @Req() req: RawBodyRequest<Request>,
  ) {
    return this.guardar('POST', corpo, req);
  }

  /** Alguns painéis testam a URL com GET antes de salvar. */
  @Get()
  @Publico()
  @UseGuards(ChaveDoOpaGuard)
  async testar() {
    return { ok: true };
  }

  private async guardar(metodo: string, corpo: unknown, req: RawBodyRequest<Request>) {
    const bruto = req.rawBody?.toString('utf8') ?? JSON.stringify(corpo);
    const amostra = JSON.stringify({
      recebidaEm: new Date().toISOString(),
      metodo,
      cabecalhos: cabecalhosSemCredencial(req.headers),
      corpo: bruto.slice(0, 32_000),
    });
    await this.redis.cliente
      .multi()
      .lpush(CHAVE_AMOSTRAS, amostra)
      .ltrim(CHAVE_AMOSTRAS, 0, MAX_AMOSTRAS - 1)
      .expire(CHAVE_AMOSTRAS, VALIDADE_AMOSTRAS_S)
      .exec();
    // Só a forma no log: o conteúdo é conversa de cliente e pode trazer documento.
    const campos = Array.isArray(corpo) ? [`[lista de ${corpo.length}]`] : Object.keys(corpo as object);
    this.logger.log({ campos, bytes: bruto.length }, 'chamada do Opa!Suite guardada');
    return { ok: true };
  }
}
