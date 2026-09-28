import { Injectable } from '@nestjs/common';
import { config } from '../config/config';
import { RedisService } from './redis.service';

const PREFIXO = 'staff:revogado:';

/**
 * Corte de sessão do atendente.
 *
 * O token do console é stateless, dura 8 h (`JWT_STAFF_TTL`) e **carrega as
 * permissões dentro dele**. Sem um corte, suspender uma conta no banco só teria
 * efeito no próximo login: a pessoa suspensa continuaria lendo a fila inteira por
 * até oito horas, e rebaixar de `admin` para `suporte` não tiraria o `*` de quem
 * já estava com a aba aberta. Uma tela de administração que não interrompe acesso
 * não administra nada.
 *
 * O corte é um carimbo por atendente no Redis: todo token emitido ANTES dele deixa
 * de valer. Uma leitura por requisição — mais barato que consultar o banco, e o
 * Redis já é dependência dura da API (OTP, idempotência, limite de taxa).
 *
 * O carimbo expira junto com o TTL do token: passado esse prazo não existe mais
 * token antigo para recusar, e guardar para sempre só acumularia chave morta.
 */
@Injectable()
export class SessoesDeAtendente {
  constructor(private readonly redis: RedisService) {}

  /** Invalida agora todo token já emitido para este atendente. */
  async revogar(atendenteId: string): Promise<void> {
    const agora = Math.floor(Date.now() / 1000);
    await this.redis.cliente.set(`${PREFIXO}${atendenteId}`, String(agora), 'EX', config().JWT_STAFF_TTL);
  }

  /**
   * `true` quando o token foi emitido antes do corte.
   *
   * A comparação é `<=`, e não `<`, porque `iat` tem resolução de segundo: um token
   * emitido no mesmo segundo da revogação cairia na dúvida. Errar para o lado de
   * recusar custa um login a mais; errar para o outro é deixar entrar quem acabou
   * de ser suspenso.
   */
  async foiRevogado(atendenteId: string, emitidoEm: number | undefined): Promise<boolean> {
    const carimbo = await this.redis.cliente.get(`${PREFIXO}${atendenteId}`);
    if (!carimbo) return false;
    if (emitidoEm === undefined) return true;
    return emitidoEm <= Number(carimbo);
  }
}
