import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { config } from '../config/config';
import { RedisService } from '../comum/redis.service';

interface OtpGuardado {
  codigoHash: string;
  customerId: string;
  tentativas: number;
}

export type ResultadoConferencia =
  | { ok: true; customerId: string }
  | { ok: false; motivo: 'expirado' | 'incorreto' | 'tentativas_esgotadas' };

/**
 * OTP por e-mail (§6.1).
 *
 * O codigo fica no Redis com TTL, nunca no Postgres: e um segredo de vida curta, e
 * banco e para o que precisa sobreviver a um reinicio. Guardamos o sha256 do codigo —
 * quem ler o Redis nao entra na conta de ninguem.
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger('otp');
  private readonly transporte: Transporter;

  constructor(private readonly redis: RedisService) {
    this.transporte = createTransport({
      host: config().SMTP_HOST,
      port: config().SMTP_PORT,
      secure: false,
      // Mailpit nao pede autenticacao. Em producao, credencial do provedor.
      ignoreTLS: true,
    });
  }

  private chave(docHash: Buffer): string {
    return `otp:${docHash.toString('hex')}`;
  }

  private hash(codigo: string): string {
    return createHash('sha256').update(codigo).digest('hex');
  }

  /**
   * Em desenvolvimento o codigo e fixo para a demonstracao nao depender de abrir
   * o Mailpit a cada login. Em producao vem do gerador criptografico.
   */
  private gerar(): string {
    return config().NODE_ENV === 'development'
      ? config().OTP_DEV_FIXED_CODE
      : String(randomInt(0, 1_000_000)).padStart(6, '0');
  }

  async emitir(docHash: Buffer, customerId: string, email: string | null): Promise<void> {
    const codigo = this.gerar();
    const guardado: OtpGuardado = { codigoHash: this.hash(codigo), customerId, tentativas: 0 };

    await this.redis.cliente.set(
      this.chave(docHash),
      JSON.stringify(guardado),
      'EX',
      config().OTP_TTL_SEGUNDOS,
    );

    if (email) void this.enviar(email, codigo);
  }

  /** Disparo fora do ciclo da resposta: o cliente nao espera o SMTP. */
  private async enviar(email: string, codigo: string): Promise<void> {
    try {
      await this.transporte.sendMail({
        from: config().EMAIL_REMETENTE,
        to: email,
        subject: `${codigo} e seu codigo de acesso — UpDown Internet`,
        text:
          `Seu codigo de acesso e ${codigo}.\n\n` +
          `Ele vale por ${Math.round(config().OTP_TTL_SEGUNDOS / 60)} minutos e so pode ser usado uma vez.\n` +
          'Se nao foi voce que pediu, ignore esta mensagem e nada acontece.\n',
      });
    } catch (erro) {
      // Nao derruba o login: o codigo ja esta valido no Redis e o cliente pode
      // pedir de novo. Mas precisa aparecer no log de quem esta de plantao.
      this.logger.error(
        { erro: erro instanceof Error ? erro.message : String(erro) },
        'falha ao enviar o OTP por e-mail',
      );
    }
  }

  /**
   * Confere e QUEIMA o codigo. Um OTP conferido com sucesso nunca serve de novo —
   * senao quem capturasse o e-mail teria uma janela inteira de 10 minutos.
   */
  async conferir(docHash: Buffer, codigo: string): Promise<ResultadoConferencia> {
    const chave = this.chave(docHash);
    const bruto = await this.redis.cliente.get(chave);
    if (!bruto) return { ok: false, motivo: 'expirado' };

    const guardado = JSON.parse(bruto) as OtpGuardado;

    if (guardado.tentativas >= config().OTP_MAX_TENTATIVAS) {
      await this.redis.cliente.del(chave);
      return { ok: false, motivo: 'tentativas_esgotadas' };
    }

    const enviado = Buffer.from(this.hash(codigo), 'hex');
    const esperado = Buffer.from(guardado.codigoHash, 'hex');
    if (enviado.length !== esperado.length || !timingSafeEqual(enviado, esperado)) {
      guardado.tentativas += 1;
      const ttl = await this.redis.cliente.ttl(chave);
      await this.redis.cliente.set(chave, JSON.stringify(guardado), 'EX', Math.max(1, ttl));
      return { ok: false, motivo: 'incorreto' };
    }

    await this.redis.cliente.del(chave);
    return { ok: true, customerId: guardado.customerId };
  }
}
