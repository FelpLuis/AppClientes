import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ATOR_SISTEMA, comContexto } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { opaLigado } from './espelho';
import { chamadaDoOpa, OpaService } from './opa.service';
import { SessaoDoWebchat } from './webchat';

const INTERVALO_MS = 30_000;
/** Sockets abertos ao mesmo tempo, no máximo: um por chamado em andamento no Opa. */
const LOTE = 200;

/**
 * Um socket do Webchat por chamado aberto, que fica ouvindo: é por ele que a resposta
 * do atendente (e do robô) chega desde dez/2026, quando o Opa deixou de chamar a "API de
 * envio de mensagens". O worker manda pelo mesmo socket, para não haver duas conexões
 * do mesmo visitante girando o `opa_session` uma da outra.
 *
 * A cada 30 s reabre o que caiu (e pede o histórico, para trazer o que chegou nesse
 * meio-tempo; a repetição é descartada por `OpaService.aplicar`) e fecha o que acabou.
 *
 * shortcut: o mapa é da instância; com mais de uma API no ar cada uma abriria o seu
 * socket (a mensagem não duplica, mas o Opa veria dois). Trava no Redis quando escalar.
 */
@Injectable()
export class ConexoesDoOpa implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('opa');
  private readonly abertas = new Map<string, Promise<SessaoDoWebchat>>();
  /** Eventos de um chamado em fila: o Opa repete mensagem, e duas ao mesmo tempo duplicariam. */
  private readonly filas = new Map<string, Promise<void>>();
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly opa: OpaService,
  ) {}

  onModuleInit(): void {
    if (!opaLigado() || config().NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.vigiar(), INTERVALO_MS);
    this.timer.unref();
    void this.vigiar();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    for (const id of [...this.abertas.keys()]) this.fechar(id);
  }

  /** O socket do chamado, aberto e ouvindo; abre se ainda não houver. */
  obter(ticketId: string, opaSession: string | null): Promise<SessaoDoWebchat> {
    const aberta = this.abertas.get(ticketId);
    if (aberta) return aberta;
    const nova = this.abrir(ticketId, opaSession);
    this.abertas.set(ticketId, nova);
    nova.catch(() => {
      if (this.abertas.get(ticketId) === nova) this.abertas.delete(ticketId);
    });
    return nova;
  }

  fechar(ticketId: string): void {
    const aberta = this.abertas.get(ticketId);
    this.abertas.delete(ticketId);
    void aberta?.then((s) => s.fechar()).catch(() => undefined);
  }

  /** Abre o que falta e fecha o que acabou. Público para o teste não esperar o relógio. */
  async vigiar(): Promise<void> {
    try {
      const abertos = await this.noContexto(() =>
        this.uow.executar(ATOR_SISTEMA, (tx) =>
          tx.ticket.findMany({
            where: {
              status: { not: 'fechado' },
              opaUser: { not: null },
              opaAtendimentoId: { not: null },
            },
            select: { id: true, opaUser: true },
            orderBy: { updatedAt: 'desc' },
            take: LOTE,
          }),
        ),
      );
      const ids = new Set(abertos.map((c) => c.id));
      for (const id of this.abertas.keys()) if (!ids.has(id)) this.fechar(id);
      for (const c of abertos) {
        if (this.abertas.has(c.id)) continue;
        this.obter(c.id, c.opaUser).catch((e: unknown) =>
          this.logger.warn(
            { chamado: c.id, erro: e instanceof Error ? e.message : String(e) },
            'socket do Opa não abriu',
          ),
        );
      }
    } catch (e) {
      this.logger.warn(
        { erro: e instanceof Error ? e.message : String(e) },
        'vigia dos sockets do Opa falhou',
      );
    }
  }

  private async abrir(ticketId: string, opaSession: string | null): Promise<SessaoDoWebchat> {
    const { OPA_URL, OPA_WEBCHAT_CANAL, OPA_TIMEOUT_MS } = config();
    const sessao = await SessaoDoWebchat.abrir(
      OPA_URL,
      OPA_WEBCHAT_CANAL,
      opaSession,
      OPA_TIMEOUT_MS,
      {
        // O Opa gira o opa_session a cada conexão: guardar o último é o que reabre a conversa.
        sessao: (s) =>
          void this.tentar(ticketId, () =>
            this.uow.executar(ATOR_SISTEMA, (tx) =>
              tx.ticket.update({ where: { id: ticketId }, data: { opaUser: s } }),
            ),
          ),
        recebida: (atendimentoId, mensagem) =>
          void this.tentar(ticketId, () => this.receber(ticketId, atendimentoId, mensagem)),
        encerrado: (atendimentoId) =>
          void this.tentar(ticketId, async () => {
            if (await this.opa.encerradoNoOpa(ticketId, atendimentoId, null)) {
              this.logger.log({ chamado: ticketId }, 'chamado encerrado pelo Opa');
              this.fechar(ticketId);
            }
          }),
        caiu: () => {
          if (this.abertas.get(ticketId)) this.abertas.delete(ticketId);
        },
      },
    );
    sessao.pedirHistorico();
    return sessao;
  }

  private async receber(
    ticketId: string,
    atendimentoId: string,
    mensagem: Record<string, unknown>,
  ): Promise<void> {
    const destinatario = typeof mensagem.destinatario === 'string' ? mensagem.destinatario : null;
    // O socket é deste chamado: o robô responde antes de o worker gravar o atendimento.
    await this.uow.executar(ATOR_SISTEMA, (tx) =>
      tx.ticket.update({
        where: { id: ticketId },
        data: {
          opaAtendimentoId: atendimentoId,
          ...(destinatario ? { opaContatoId: destinatario } : {}),
        },
      }),
    );
    const chamada = chamadaDoOpa.safeParse({
      customerService: { _id: atendimentoId, id_user: destinatario ? { _id: destinatario } : null },
      message: mensagem,
    });
    if (!chamada.success) {
      this.logger.warn(
        { campos: Object.keys(mensagem).slice(0, 40) },
        'mensagem do Opa pelo socket fora do formato',
      );
      return;
    }
    const resultado = await this.opa.aplicar(chamada.data);
    if (resultado === 'aplicado')
      this.logger.log({ atendimento: atendimentoId }, 'resposta do Opa entregue ao app');
  }

  /** Em fila por chamado e com contexto (escrita auditável); erro vira log, não derruba o socket. */
  private tentar(ticketId: string, fn: () => Promise<unknown>): Promise<void> {
    const anterior = this.filas.get(ticketId) ?? Promise.resolve();
    const esta = anterior.then(async () => {
      try {
        await this.noContexto(fn);
      } catch (e) {
        this.logger.warn(
          { chamado: ticketId, erro: e instanceof Error ? e.message : String(e) },
          'evento do Opa falhou',
        );
      }
    });
    this.filas.set(ticketId, esta);
    void esta.then(() => {
      if (this.filas.get(ticketId) === esta) this.filas.delete(ticketId);
    });
    return esta;
  }

  private noContexto<T>(fn: () => Promise<T>): Promise<T> {
    return comContexto(
      { requestId: randomUUID(), ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null },
      fn,
    );
  }
}
