import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ATOR_SISTEMA, comContexto } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { opaLigado } from './espelho';
import { OpaService } from './opa.service';

const INTERVALO_MS = 60_000;
const CHAVE_DA_TRAVA = 'opa:vigia:trava';
/** Chamados conferidos por rodada: um GET por chamado na API do Opa. */
const LOTE = 100;

/** `status` do atendimento na API do Opa (GET /api/v1/atendimento/:id): F = finalizado. */
interface AtendimentoDoOpa {
  status?: string;
  id_atendente?: { nome?: string } | string | null;
}

/**
 * Descobre que o atendente encerrou o atendimento no Opa.
 *
 * A "API de envio de mensagens" só traz mensagens, não o encerramento. A API REST
 * documentada do Opa (api.opasuite.com.br) devolve o status do atendimento, e é ela
 * que este vigia lê, uma vez por minuto, para os chamados abertos que estão lá.
 *
 * Fora do ciclo de request (invariante 4), com trava no Redis para uma instância só
 * consultar por minuto. Precisa de OPA_TOKEN (usuário com perfil API no Opa).
 */
@Injectable()
export class VigiaDoOpa implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('opa');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly redis: RedisService,
    private readonly opa: OpaService,
  ) {}

  onModuleInit(): void {
    const c = config();
    if (!opaLigado() || !c.OPA_TOKEN || c.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.rodar(), INTERVALO_MS);
    this.timer.unref();
    this.logger.log('vigia do encerramento no Opa no ar');
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async rodar(): Promise<void> {
    // Fecha chamado e grava no audit_log: a auditoria exige um contexto, como no worker.
    await comContexto({ requestId: randomUUID(), ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null }, () =>
      this.rodarNoContexto(),
    );
  }

  private async rodarNoContexto(): Promise<void> {
    try {
      const pegou = await this.redis.cliente.set(CHAVE_DA_TRAVA, '1', 'EX', 50, 'NX');
      if (pegou !== 'OK') return;

      const abertos = await this.uow.executar(ATOR_SISTEMA, (tx) =>
        tx.ticket.findMany({
          where: { status: { not: 'fechado' }, opaAtendimentoId: { not: null } },
          select: { id: true, opaAtendimentoId: true },
          orderBy: { updatedAt: 'asc' },
          take: LOTE,
        }),
      );
      for (const chamado of abertos) {
        if (!chamado.opaAtendimentoId) continue;
        const atendimento = await this.ler(chamado.opaAtendimentoId);
        if (atendimento?.status !== 'F') continue;
        const nome = typeof atendimento.id_atendente === 'object' ? (atendimento.id_atendente?.nome ?? null) : null;
        if (await this.opa.encerradoNoOpa(chamado.id, chamado.opaAtendimentoId, nome)) {
          this.logger.log({ chamado: chamado.id }, 'chamado encerrado pelo Opa');
        }
      }
    } catch (erro) {
      this.logger.warn({ erro: erro instanceof Error ? erro.message : String(erro) }, 'vigia do Opa falhou');
    }
  }

  private async ler(atendimentoId: string): Promise<AtendimentoDoOpa | null> {
    const { OPA_URL, OPA_TOKEN, OPA_TIMEOUT_MS } = config();
    const resposta = await fetch(`${OPA_URL}/api/v1/atendimento/${encodeURIComponent(atendimentoId)}`, {
      headers: { authorization: `Bearer ${OPA_TOKEN}`, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(OPA_TIMEOUT_MS),
    }).catch(() => null);
    if (!resposta?.ok) return null;
    const corpo = (await resposta.json().catch(() => null)) as { data?: AtendimentoDoOpa } | null;
    return corpo?.data ?? null;
  }
}
