import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { pedirOtp, renovarSessao, verificarOtp } from '@updown/contracts';
import type { PedirOtp, RenovarSessao, VerificarOtp } from '@updown/contracts';
import { AtorAtual, Publico } from '../comum/jwt.guard';
import type { Ator } from '../comum/contexto';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { PipeZod } from '../comum/pipe-zod';
import { config } from '../config/config';
import { AuthService } from './auth.service';

@ApiTags('identidade')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Publico()
  @Post('otp')
  @HttpCode(HttpStatus.OK)
  @LimiteDeTaxa({
    limite: () => config().OTP_RATE_LIMIT_PER_HOUR,
    janelaSegundos: 3600,
    porCampoDoCorpo: 'documento',
  })
  @ApiOperation({
    summary: 'Pede o codigo de acesso',
    description:
      'Responde igual exista ou nao o documento. Limite de 5 por hora, contado por ' +
      'documento e por IP separadamente.',
  })
  pedir(@Body(new PipeZod(pedirOtp)) corpo: PedirOtp) {
    return this.auth.pedirOtp(corpo);
  }

  @Publico()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @LimiteDeTaxa({ limite: 10, janelaSegundos: 3600, porCampoDoCorpo: 'documento' })
  @ApiOperation({ summary: 'Troca o codigo por uma sessao' })
  verificar(@Body(new PipeZod(verificarOtp)) corpo: VerificarOtp) {
    return this.auth.verificar(corpo);
  }

  @Publico()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @LimiteDeTaxa({ limite: 60, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Renova a sessao',
    description: 'Rotaciona o refresh. Token reaproveitado revoga a familia inteira.',
  })
  renovar(@Body(new PipeZod(renovarSessao)) corpo: RenovarSessao) {
    return this.auth.renovar(corpo.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Encerra todas as sessoes deste aparelho' })
  async sair(@AtorAtual() ator: Ator): Promise<void> {
    await this.auth.sair(ator.customerId!, ator.sessaoId!);
  }
}
