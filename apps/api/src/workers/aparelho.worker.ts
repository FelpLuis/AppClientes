import { Inject, Injectable, Logger } from '@nestjs/common';
import { ATOR_SISTEMA, comContexto } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { EventosService } from '../eventos/eventos.service';
import { GENIE_ACS } from '../integracoes/integracoes.module';
import { FalhaDeIntegracao, type GenieAcsPort, type MudancaDeWifi } from '../integracoes/portas';
import { espelharNoNoc } from '../noc/espelho';

export interface TarefaDeAparelho {
  acaoId: string;
  contratoId: string;
  acao: 'reboot' | 'wifi_password' | 'wifi_ssid';
  chamadoId: string | null;
  chaveNoRedis: string | null;
}

const AVISO: Record<string, string> = {
  reboot:
    'Seu aparelho está reiniciando. A internet cai por cerca de dois minutos e volta sozinha.',
  wifi_password: 'O Wi-Fi foi alterado. Reconecte seus aparelhos com a senha nova.',
  wifi_ssid: 'O nome da rede foi trocado. Procure a rede nova na lista do celular e conecte.',
};

/**
 * Executa a ação no aparelho, fora do ciclo do request (invariante 4).
 *
 * O progresso vai para o app pelo WebSocket e o resultado vira **mensagem de sistema
 * dentro do chamado** — que é onde o cliente vai procurar depois, e onde o atendente
 * vê o que já foi tentado antes de sugerir a mesma coisa de novo.
 */
@Injectable()
export class AparelhoWorker {
  private readonly logger = new Logger('aparelho-worker');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly redis: RedisService,
    private readonly eventos: EventosService,
    @Inject(GENIE_ACS) private readonly genieacs: GenieAcsPort,
  ) {}

  async executar(tarefa: TarefaDeAparelho, requestId: string): Promise<void> {
    await comContexto(
      { requestId, ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null },
      async () => {
        const dono = await this.marcarComo(tarefa.acaoId, 'running');
        await this.avisarProgresso(tarefa, dono, 'running');

        try {
          const resultado =
            tarefa.acao === 'reboot'
              ? await this.genieacs.reiniciar(tarefa.contratoId)
              : await this.configurarWifi(tarefa);

          await this.concluir(tarefa, dono, resultado.detalhe);
        } catch (erro) {
          const motivo =
            erro instanceof FalhaDeIntegracao
              ? erro.mensagemParaOCliente
              : 'Não conseguimos falar com o seu aparelho agora.';

          this.logger.warn(
            { acao: tarefa.acaoId, erro: erro instanceof Error ? erro.message : String(erro) },
            'acao no aparelho falhou',
          );
          await this.falhar(tarefa, dono, motivo);
        } finally {
          // A senha sai do Redis aconteça o que acontecer: ela existe só pelo tempo
          // do salto entre o request e o worker.
          if (tarefa.chaveNoRedis) await this.redis.cliente.del(tarefa.chaveNoRedis);
        }
      },
    );
  }

  private async configurarWifi(tarefa: TarefaDeAparelho) {
    const guardado = tarefa.chaveNoRedis ? await this.redis.cliente.get(tarefa.chaveNoRedis) : null;

    if (!guardado) {
      // A mudança venceu no Redis antes de o worker pegar. Melhor falhar e pedir de
      // novo do que gravar uma senha antiga no aparelho.
      throw new FalhaDeIntegracao(
        'genieacs',
        'recusado',
        'a mudanca expirou antes de chegar ao aparelho',
      );
    }
    return this.genieacs.configurarWifi(tarefa.contratoId, lerMudanca(guardado));
  }

  private async marcarComo(acaoId: string, status: string): Promise<string | null> {
    return this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const acao = await tx.deviceAction.update({
        where: { id: acaoId },
        data: { status },
        select: { contract: { select: { customerId: true } } },
      });
      return acao.contract.customerId;
    });
  }

  private async concluir(tarefa: TarefaDeAparelho, dono: string | null, detalhe: string): Promise<void> {
    await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      await tx.deviceAction.update({
        where: { id: tarefa.acaoId },
        data: { status: 'done', finishedAt: new Date(), result: { detalhe } },
      });
      await auditar({
        action: 'device.finished',
        entity: 'device_action',
        entityId: tarefa.acaoId,
        after: { acao: tarefa.acao, detalhe },
      });
    });

    await this.avisarProgresso(tarefa, dono, 'done');
    await this.escreverNoChamado(tarefa, dono, AVISO[tarefa.acao] ?? detalhe);
  }

  private async falhar(tarefa: TarefaDeAparelho, dono: string | null, motivo: string): Promise<void> {
    await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      await tx.deviceAction.update({
        where: { id: tarefa.acaoId },
        data: { status: 'failed', finishedAt: new Date(), errorMessage: motivo },
      });
      await auditar({
        action: 'device.failed',
        entity: 'device_action',
        entityId: tarefa.acaoId,
        after: { acao: tarefa.acao, motivo },
      });
    });

    await this.avisarProgresso(tarefa, dono, 'failed');
    await this.escreverNoChamado(tarefa, dono, motivo);
  }

  private async avisarProgresso(
    tarefa: TarefaDeAparelho,
    dono: string | null,
    status: string,
  ): Promise<void> {
    if (!tarefa.chamadoId) return;
    await this.eventos.chamadoAtualizado(dono, tarefa.chamadoId, `aparelho:${status}`);
  }

  /** Mensagem de sistema no chamado — em estilo distinto do atendente, no app. */
  private async escreverNoChamado(
    tarefa: TarefaDeAparelho,
    dono: string | null,
    texto: string,
  ): Promise<void> {
    const chamadoId = tarefa.chamadoId;
    if (!chamadoId) return;

    const mensagem = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const chamado = await tx.ticket.findUnique({ where: { id: chamadoId }, select: { id: true } });
      if (!chamado) return null;
      const criada = await tx.message.create({
        data: {
          ticketId: chamadoId,
          senderKind: 'system',
          kind: 'sistema',
          body: texto,
          metadata: { acao: tarefa.acao, acao_id: tarefa.acaoId },
        },
      });
      await espelharNoNoc(tx, { ticketId: chamadoId, mensagemIds: [criada.id] });
      return criada;
    });

    if (!mensagem) return;
    await this.eventos.mensagemNova(dono, chamadoId, {
      id: mensagem.id,
      chamadoId,
      tipo: 'sistema',
      remetente: 'system',
      remetenteNome: null,
      texto,
      midias: [],
      idNoApp: null,
      criadaEm: mensagem.createdAt.toISOString(),
      lidaEm: null,
    });
  }
}

/**
 * A mudança como o serviço guardou: JSON. Pedido feito antes desta versão guardava a
 * senha crua — ele só vive 5 minutos no Redis, mas um deploy no meio não pode
 * transformar a senha de alguém em erro.
 */
function lerMudanca(guardado: string): MudancaDeWifi {
  try {
    const valor: unknown = JSON.parse(guardado);
    if (typeof valor === 'object' && valor !== null && !Array.isArray(valor)) {
      return valor as MudancaDeWifi;
    }
  } catch {
    // Não é JSON: é a senha crua do formato anterior.
  }
  return { senha: guardado };
}
