import { Injectable, Logger } from '@nestjs/common';
import { ATOR_SISTEMA, comContexto } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import { opaLigado, type TarefaDoOpa } from './espelho';
import {
  avisoDeArquivoGrande,
  LIMITE_DO_WEBCHAT_BYTES,
  nomeDoArquivoParaOpa,
  nomeNoOpa,
} from './texto';
import { ConexoesDoOpa } from './conexoes';
import type { DadosLogin } from './webchat';

/**
 * O que o Opa já confirmou, por chamado: `<mensagem>` para o texto e `midia:<id>` para
 * cada anexo. A repetição da fila não manda de novo.
 */
const chaveEnviadas = (ticketId: string) => `opa:enviadas:${ticketId}`;
const VALIDADE_ENVIADAS_S = 90 * 24 * 3600;

type Envio =
  | { chave: string; tipo: 'texto'; texto: string }
  | {
      chave: string;
      tipo: 'arquivo';
      bucketKey: string;
      mime: string;
      bytes: number;
      nome: string;
    };

/**
 * Leva o que o cliente escreve e anexa ao Webchat do Opa, entrando como o visitante
 * daquele chamado. Um chamado = um visitante (`idWebPage`), para dois chamados do mesmo
 * cliente não caírem no mesmo atendimento lá.
 *
 * Anexo só vai depois de liberado pelo worker de mídia (varrido, foto sem EXIF): até
 * lá ele é pulado, e o worker de mídia enfileira a mensagem de novo quando liberar.
 *
 * Manda pelo socket do chamado (`ConexoesDoOpa`), que fica aberto ouvindo a resposta do
 * atendente; a rota `integracoes/opa/mensagens` continua valendo se o Opa voltar a chamá-la.
 *
 * Falha lança: a fila tenta de novo com recuo (ver `OPCOES_OPA` no relay).
 */
@Injectable()
export class OpaWorker {
  private readonly logger = new Logger('opa');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly redis: RedisService,
    private readonly armazenamento: ArmazenamentoService,
    private readonly conexoes: ConexoesDoOpa,
  ) {}

  async enviar(tarefa: TarefaDoOpa, requestId: string): Promise<void> {
    // A fila é de todas as instâncias: sem o Opa aqui, falhar faz outra tentar.
    if (!opaLigado()) throw new Error('Opa desligado nesta instância (OPA_* vazios)');
    await comContexto({ requestId, ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null }, () =>
      this.executar(tarefa),
    );
  }

  private async executar(tarefa: TarefaDoOpa): Promise<void> {
    const dados = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const chamado = await tx.ticket.findUnique({
        where: { id: tarefa.ticketId },
        select: { id: true, protocol: true, opaUser: true, customer: { select: { name: true } } },
      });
      if (!chamado) return null;
      const mensagens = tarefa.mensagemIds.length
        ? await tx.message.findMany({
            where: { ticketId: chamado.id, id: { in: tarefa.mensagemIds }, senderKind: 'customer' },
            select: { id: true, body: true },
            orderBy: { createdAt: 'asc' },
          })
        : [];
      const anexos = mensagens.length
        ? await tx.mediaObject.findMany({
            where: { messageId: { in: mensagens.map((m) => m.id) }, scanStatus: 'clean' },
            select: { id: true, messageId: true, bucketKey: true, mime: true, sizeBytes: true },
            orderBy: { createdAt: 'asc' },
          })
        : [];
      return { chamado, mensagens, anexos };
    });
    if (!dados) {
      this.logger.warn({ chamado: tarefa.ticketId }, 'chamado sumiu antes do envio ao Opa');
      return;
    }
    const { chamado } = dados;

    const jaEnviadas = new Set(await this.redis.cliente.smembers(chaveEnviadas(chamado.id)));
    const envios: Envio[] = [];
    let ordem = 0;
    for (const m of dados.mensagens) {
      const texto = m.body?.trim();
      if (texto) envios.push({ chave: m.id, tipo: 'texto', texto });
      for (const a of dados.anexos.filter((x) => x.messageId === m.id)) {
        ordem += 1;
        envios.push({
          chave: `midia:${a.id}`,
          tipo: 'arquivo',
          bucketKey: a.bucketKey,
          mime: a.mime,
          bytes: Number(a.sizeBytes),
          nome: nomeDoArquivoParaOpa(chamado.protocol, ordem, a.mime),
        });
      }
    }
    const pendentes = envios.filter((e) => !jaEnviadas.has(e.chave));
    // Encerrar um chamado que nunca chegou ao Opa: não há o que encerrar lá.
    if (pendentes.length === 0 && !(tarefa.encerrar && chamado.opaUser)) return;

    const { OPA_TIMEOUT_MS } = config();
    const login: DadosLogin = {
      idWebPage: `updown-app-${chamado.id}`,
      nomeUsuario: nomeNoOpa(chamado.customer.name, chamado.protocol),
    };
    // O socket fica aberto depois do envio: é por ele que a resposta do atendente volta.
    const sessao = await this.conexoes.obter(chamado.id, chamado.opaUser);
    try {
      for (const e of pendentes) {
        const ok =
          e.tipo === 'texto'
            ? await sessao.enviarTexto(e.texto, login, OPA_TIMEOUT_MS)
            : e.bytes > LIMITE_DO_WEBCHAT_BYTES
              ? await sessao.enviarTexto(
                  avisoDeArquivoGrande(e.mime, e.bytes),
                  login,
                  OPA_TIMEOUT_MS,
                )
              : await sessao.enviarArquivo(
                  e.nome,
                  e.mime,
                  await this.armazenamento.baixar(e.bucketKey),
                  login,
                  // Arquivo leva mais que texto para subir.
                  OPA_TIMEOUT_MS * 3,
                );
        // Grava a cada um: se o terceiro falhar, a nova tentativa não repete os dois.
        await this.redis.cliente
          .multi()
          .sadd(chaveEnviadas(chamado.id), e.chave)
          .expire(chaveEnviadas(chamado.id), VALIDADE_ENVIADAS_S)
          .exec();
        await this.gravar(chamado.id, {
          opaAtendimentoId: ok.atendimentoId,
          ...(ok.contatoId ? { opaContatoId: ok.contatoId } : {}),
        });
      }

      if (tarefa.encerrar) {
        const encerrou = await sessao.encerrar(5000);
        this.logger.log({ chamado: chamado.id, encerrou }, 'encerramento enviado ao Opa');
        this.conexoes.fechar(chamado.id);
      }
    } catch (e) {
      // Socket ruim: a próxima tentativa da fila abre outro.
      this.conexoes.fechar(chamado.id);
      throw e;
    }
    if (pendentes.length) {
      this.logger.log(
        { chamado: chamado.id, envios: pendentes.length },
        'mensagens entregues ao Opa',
      );
    }
  }

  private async gravar(
    ticketId: string,
    dados: { opaContatoId?: string; opaAtendimentoId?: string },
  ): Promise<void> {
    await this.uow.executar(ATOR_SISTEMA, (tx) =>
      tx.ticket.update({ where: { id: ticketId }, data: dados }),
    );
  }
}
