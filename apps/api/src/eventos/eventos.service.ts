import { Injectable } from '@nestjs/common';
import { CANAL_EVENTOS } from '@updown/contracts';
import type { EnvelopeDeEvento, EventoWs, Mensagem } from '@updown/contracts';
import { RedisService } from '../comum/redis.service';

/**
 * Publica no Redis para o ws-gw entregar.
 *
 * A API nao fala com socket: ela publica. E isso que permite rodar varias instancias
 * da API e varios ws-gw sem que uma precise saber onde o cliente esta conectado.
 *
 * Todo evento leva o destinatario no envelope (ver `envelopeDeEvento`), para o
 * gateway autorizar a entrega sem consultar o banco.
 */
@Injectable()
export class EventosService {
  constructor(private readonly redis: RedisService) {}

  private async publicar(customerId: string | null, evento: EventoWs): Promise<void> {
    // Atendente sempre recebe: a fila e o chat do console usam o mesmo evento.
    await this.redis.publicar(CANAL_EVENTOS, {
      para: { customerId, atendentes: true },
      evento,
    } satisfies EnvelopeDeEvento);
  }

  async mensagemNova(customerId: string | null, chamadoId: string, mensagem: Mensagem): Promise<void> {
    await this.publicar(customerId, { tipo: 'mensagem.nova', chamadoId, mensagem });
  }

  async mensagensLidas(
    customerId: string | null,
    chamadoId: string,
    mensagemIds: string[],
    lidaEm: Date,
  ): Promise<void> {
    await this.publicar(customerId, {
      tipo: 'mensagem.lida',
      chamadoId,
      mensagemIds,
      lidaEm: lidaEm.toISOString(),
    });
  }

  // digitando e presenca sao publicados pelo proprio ws-gw, que e quem sabe quem
  // esta com a conversa aberta. A API nao tem essa informacao e nao deve fingir ter.

  async chamadoAtualizado(
    customerId: string | null,
    chamadoId: string,
    status: string,
  ): Promise<void> {
    await this.publicar(customerId, { tipo: 'chamado.atualizado', chamadoId, status });
  }
}
