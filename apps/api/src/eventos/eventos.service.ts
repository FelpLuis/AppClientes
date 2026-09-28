import { Injectable } from '@nestjs/common';
import { CANAL_EVENTOS } from '@updown/contracts';
import type { EnvelopeDeEvento, EventoWs, Mensagem } from '@updown/contracts';
import { ATOR_SISTEMA } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';

/**
 * Publica no Redis para o ws-gw entregar.
 *
 * A API nao fala com socket: ela publica. E isso que permite rodar varias instancias
 * da API e varios ws-gw sem que uma precise saber onde o cliente esta conectado.
 *
 * Todo evento leva o destinatario no envelope (ver `envelopeDeEvento`), para o
 * gateway autorizar a entrega sem consultar o banco — inclusive o departamento do
 * chamado, que decide qual atendente recebe.
 *
 * Chame SEMPRE depois do commit. Publicado dentro da transacao, o evento chega ao
 * console antes de o chamado existir para quem vai busca-lo, e num rollback anuncia
 * algo que nunca existiu.
 */
@Injectable()
export class EventosService {
  constructor(
    private readonly redis: RedisService,
    private readonly uow: UnidadeDeTrabalho,
  ) {}

  private async publicar(
    customerId: string | null,
    evento: EventoWs,
    canal: string | undefined,
  ): Promise<void> {
    const departamento = canal ?? (await this.canalDo(evento.chamadoId));
    await this.redis.publicar(CANAL_EVENTOS, {
      para: { customerId, atendentes: true, canal: departamento },
      evento,
    } satisfies EnvelopeDeEvento);
  }

  /**
   * Quem ja tem o canal na mao (abrir, enviar) passa adiante; o worker e a liberacao
   * nao tem, e pagam uma leitura por chave primaria. Chamado que sumiu vira `null`,
   * e `null` o gateway so entrega a quem abriu a conversa — nunca a fila inteira.
   */
  private async canalDo(chamadoId: string): Promise<string | null> {
    const chamado = await this.uow.executar(ATOR_SISTEMA, (tx) =>
      tx.ticket.findUnique({ where: { id: chamadoId }, select: { channel: true } }),
    );
    return chamado?.channel ?? null;
  }

  async mensagemNova(
    customerId: string | null,
    chamadoId: string,
    mensagem: Mensagem,
    canal?: string,
  ): Promise<void> {
    await this.publicar(customerId, { tipo: 'mensagem.nova', chamadoId, mensagem }, canal);
  }

  async mensagensLidas(
    customerId: string | null,
    chamadoId: string,
    mensagemIds: string[],
    lidaEm: Date,
    canal?: string,
  ): Promise<void> {
    await this.publicar(
      customerId,
      { tipo: 'mensagem.lida', chamadoId, mensagemIds, lidaEm: lidaEm.toISOString() },
      canal,
    );
  }

  // digitando e presenca do cliente sao publicados pelo proprio ws-gw, que e quem sabe
  // quem esta com a conversa aberta. A API nao tem essa informacao e nao deve fingir ter.

  /**
   * `status: 'aberto'` e o que faz o chamado novo aparecer na fila do console sem
   * ninguem recarregar a pagina.
   */
  async chamadoAtualizado(
    customerId: string | null,
    chamadoId: string,
    status: string,
    canal?: string,
  ): Promise<void> {
    await this.publicar(customerId, { tipo: 'chamado.atualizado', chamadoId, status }, canal);
  }
}
