import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Put,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  entrarComSenha,
  pedirOtp,
  registrarPush,
  renovarSessao,
  trocarSenhaDoApp,
  verificarOtp,
} from '@updown/contracts';
import type {
  EntrarComSenha,
  PedirOtp,
  RegistrarPush,
  RenovarSessao,
  TrocarSenhaDoApp,
  VerificarOtp,
} from '@updown/contracts';
import { AtorAtual, Publico } from '../comum/jwt.guard';
import type { Ator } from '../comum/contexto';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { SoCliente } from '../comum/papel.guard';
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
  @Post('central')
  @HttpCode(HttpStatus.OK)
  // Mais apertado que o OTP: aqui o atacante tenta senha, nao codigo de 6 digitos
  // que ele nao recebe. 10 por hora por documento e por IP, contados em separado.
  @LimiteDeTaxa({ limite: 10, janelaSegundos: 3600, porCampoDoCorpo: 'documento' })
  @ApiOperation({
    summary: 'Entra com a credencial da Central do Assinante',
    description:
      'Mesmo login e mesma senha da Central do IXC. A conferencia e feita contra a ' +
      'copia sincronizada no Postgres — o IXC nao e chamado dentro do request.',
  })
  entrarComSenha(@Body(new PipeZod(entrarComSenha)) corpo: EntrarComSenha) {
    return this.auth.entrarComSenha(corpo);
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

  @Post('password')
  @HttpCode(HttpStatus.OK)
  // Cada chamada confere senha e grava no IXC. 5 por hora é folga para quem erra a
  // atual duas vezes, e pouco para quem está testando senhas com o aparelho alheio.
  @LimiteDeTaxa({ limite: 5, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Troca a senha de acesso ao app',
    description:
      'É a senha da Central do Assinante, gravada no IXC. Exige a senha atual e ' +
      'Idempotency-Key. Encerra as sessões dos outros aparelhos; este continua. ' +
      'Nenhuma das duas senhas é guardada nem registrada em log.',
  })
  trocarSenha(
    @AtorAtual() ator: Ator,
    @Body(new PipeZod(trocarSenhaDoApp)) corpo: TrocarSenhaDoApp,
    @Headers('idempotency-key') chave?: string,
  ) {
    // Obrigatória, não opcional: o duplo toque não pode virar dois PUTs no ERP.
    if (!chave || chave.length < 8) {
      throw new BadRequestException({ mensagem: 'Esta operação precisa de uma chave de idempotência.' });
    }
    return this.auth.trocarSenha(ator, corpo);
  }

  @Put('push')
  @HttpCode(HttpStatus.NO_CONTENT)
  @SoCliente()
  @LimiteDeTaxa({ limite: 60, janelaSegundos: 3600 })
  @ApiOperation({
    summary: 'Registra o token de notificação deste aparelho',
    description:
      'Token do Firebase Cloud Messaging. Com ele, mensagem do atendimento e campanha ' +
      'chegam na aba de notificações com o app fechado. `null` desliga.',
  })
  async registrarPush(@AtorAtual() ator: Ator, @Body(new PipeZod(registrarPush)) corpo: RegistrarPush): Promise<void> {
    await this.auth.registrarPush(ator, corpo.token);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Encerra todas as sessoes deste aparelho' })
  async sair(@AtorAtual() ator: Ator): Promise<void> {
    await this.auth.sair(ator.customerId!, ator.sessaoId!);
  }
}
