import { createHash, randomUUID } from 'node:crypto';
import { BadGatewayException, BadRequestException, Injectable } from '@nestjs/common';
import type { AnexoDoNoc, EventoDoNoc, Mensagem } from '@updown/contracts';
import { paraBytes } from '@updown/db';
import { ATOR_SISTEMA } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { EventosService } from '../eventos/eventos.service';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import { TAMANHO_PARA_SNIFF, detectarMime, mimeCompativel, mimeFinal } from '../midia/magic-bytes';
import { limiteDe } from '../midia/midia.service';
import { avisarNoCelular } from '../notificacoes/avisos';
import { enviarAoOpa } from '../opa/espelho';
import { assinar, CABECALHO_ASSINATURA, CABECALHO_TIMESTAMP } from './assinatura';

export type ResultadoDoNoc = 'aplicado' | 'repetido' | 'chamado_desconhecido' | 'chamado_fechado';

interface Aviso {
  customerId: string;
  canal: string;
  mensagem: Mensagem | null;
  status: string | null;
}

/** Anexo do NOC já baixado, conferido e gravado no bucket, esperando a mensagem. */
interface AnexoTrazido {
  midiaId: string;
  chave: string;
  mime: string;
  tamanho: number;
  sha256: Buffer;
}

const TEMPO_PARA_BAIXAR_MS = 20_000;

/**
 * O que o atendente fez no chat do NOC, aplicado ao chamado do app.
 *
 * Nada daqui volta para o NOC (`espelharNoNoc` fica de fora de propósito): a
 * mensagem já está lá, foi lá que ela nasceu.
 */
@Injectable()
export class NocService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly eventos: EventosService,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  async aplicar(evento: EventoDoNoc): Promise<ResultadoDoNoc> {
    let aviso: Aviso | null = null;

    // Anexo é baixado ANTES da transação: segurar uma transação aberta esperando 16 MB
    // atravessarem a rede prenderia a conexão do banco. Se a transação desistir
    // (repetido, chamado fechado), o que subiu para o bucket é removido no fim.
    const anexos =
      evento.evento === 'mensagem.nova' && evento.anexos.length > 0
        ? await this.trazerAnexosSeForPreciso(evento.chamadoId, `noc:${evento.mensagemId}`, evento.anexos)
        : [];

    const descartarAnexos = () => Promise.all(anexos.map((x) => this.armazenamento.remover(x.chave)));
    const resultado = await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const chamado = await tx.ticket.findUnique({
        where: { id: evento.chamadoId },
        select: { id: true, status: true, customerId: true, channel: true, firstResponseAt: true },
      });
      if (!chamado) return 'chamado_desconhecido' as const;
      const nome = evento.atendente || 'Atendente';

      switch (evento.evento) {
        case 'mensagem.nova': {
          // O id do NOC vira o `client_msg_id`: o NOC repete o envio quando perde a
          // resposta, e a segunda vez precisa achar a primeira.
          const idNoApp = `noc:${evento.mensagemId}`;
          const jaExiste = await tx.message.findFirst({
            where: { ticketId: chamado.id, clientMsgId: idNoApp },
            select: { id: true },
          });
          if (jaExiste) return 'repetido' as const;
          if (chamado.status === 'fechado') return 'chamado_fechado' as const;

          const criada = await tx.message.create({
            data: {
              ticketId: chamado.id,
              senderKind: 'staff',
              kind: anexos.length > 0 ? 'midia' : 'texto',
              body: evento.texto || null,
              clientMsgId: idNoApp,
              metadata: { origem: 'noc', atendente: nome },
            },
          });
          await this.registrarAnexos(tx, chamado.customerId, criada.id, anexos);
          await avisarNoCelular(tx, { ticketId: chamado.id, mensagemId: criada.id });
          const status = await this.marcarEmAtendimento(tx, chamado);
          await auditar({
            action: 'message.send',
            entity: 'ticket',
            entityId: chamado.id,
            after: {
              mensagem: criada.id,
              origem: 'noc',
              atendente: nome,
              tem_texto: Boolean(evento.texto),
              midias: anexos.length,
            },
          });
          aviso = {
            customerId: chamado.customerId,
            canal: chamado.channel,
            status,
            mensagem: {
              id: criada.id,
              chamadoId: chamado.id,
              tipo: criada.kind as Mensagem['tipo'],
              remetente: 'staff',
              remetenteNome: nome,
              texto: criada.body,
              // Sem URL ainda: o arquivo só fica visível depois do worker de mídia,
              // que então republica a mensagem com o link (MensagensService.republicar).
              midias: anexos.map((a) => ({
                id: a.midiaId,
                mime: a.mime,
                tamanhoBytes: a.tamanho,
                url: null,
                urlMiniatura: null,
                liberada: false,
              })),
              idNoApp,
              criadaEm: criada.createdAt.toISOString(),
              lidaEm: null,
            },
          };
          return 'aplicado' as const;
        }

        case 'conversa.assumida': {
          if (chamado.status === 'fechado') return 'chamado_fechado' as const;
          const criada = await this.escreverSistema(tx, chamado.id, `${nome} está cuidando do seu atendimento.`);
          const status = await this.marcarEmAtendimento(tx, chamado);
          await auditar({
            action: 'ticket.assign',
            entity: 'ticket',
            entityId: chamado.id,
            before: { status: chamado.status },
            after: { status: status ?? chamado.status, origem: 'noc', atendente: nome },
          });
          aviso = { customerId: chamado.customerId, canal: chamado.channel, status, mensagem: criada };
          return 'aplicado' as const;
        }

        case 'conversa.encerrada': {
          // Encerrar duas vezes não é erro: o NOC repete quando perde a resposta.
          if (chamado.status === 'fechado') return 'repetido' as const;
          const criada = await this.escreverSistema(tx, chamado.id, `Atendimento encerrado por ${nome}.`);
          await avisarNoCelular(tx, { ticketId: chamado.id, mensagemId: criada.id });
          await tx.ticket.update({
            where: { id: chamado.id },
            data: { status: 'fechado', closedAt: new Date() },
          });
          // Encerrado no NOC encerra também no Opa, para não ficar na fila de lá.
          await enviarAoOpa(tx, { ticketId: chamado.id, mensagemIds: [], encerrar: true });
          await auditar({
            action: 'ticket.close',
            entity: 'ticket',
            entityId: chamado.id,
            before: { status: chamado.status },
            after: { status: 'fechado', origem: 'noc', atendente: nome, conversa_por_email: false },
          });
          aviso = { customerId: chamado.customerId, canal: chamado.channel, status: 'fechado', mensagem: criada };
          return 'aplicado' as const;
        }
      }
    }).catch(async (erro: unknown) => {
      await descartarAnexos();
      throw erro;
    });
    if (resultado !== 'aplicado') await descartarAnexos();

    // Depois do commit, como no resto do atendimento (ver EventosService).
    const a = aviso as Aviso | null;
    if (a) {
      if (a.mensagem) await this.eventos.mensagemNova(a.customerId, evento.chamadoId, a.mensagem, a.canal);
      if (a.status) await this.eventos.chamadoAtualizado(a.customerId, evento.chamadoId, a.status, a.canal);
    }
    return resultado;
  }

  /**
   * O arquivo de uma mídia para o NOC baixar. Só a liberada pelo worker (varrida, foto
   * sem EXIF) e já presa a uma mensagem: nada de upload solto ou recusado.
   */
  async midiaParaONoc(id: string): Promise<{ mime: string; conteudo: Buffer } | null> {
    const midia = await this.uow.executar(ATOR_SISTEMA, (tx) =>
      tx.mediaObject.findFirst({
        where: { id, scanStatus: 'clean', messageId: { not: null } },
        select: { mime: true, bucketKey: true },
      }),
    );
    if (!midia) return null;
    return { mime: midia.mime, conteudo: await this.armazenamento.baixar(midia.bucketKey) };
  }

  /**
   * Baixa os anexos do NOC e grava no bucket do cliente — só se a mensagem ainda vai
   * ser criada. O NOC repete o envio quando perde a resposta; sem esta olhada, cada
   * repetição baixaria e gravaria o áudio de novo só para jogar fora.
   */
  private async trazerAnexosSeForPreciso(
    chamadoId: string,
    idNoApp: string,
    anexos: AnexoDoNoc[],
  ): Promise<AnexoTrazido[]> {
    const situacao = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const chamado = await tx.ticket.findUnique({
        where: { id: chamadoId },
        select: { status: true, customerId: true },
      });
      if (!chamado || chamado.status === 'fechado') return null;
      const jaExiste = await tx.message.findFirst({
        where: { ticketId: chamadoId, clientMsgId: idNoApp },
        select: { id: true },
      });
      return jaExiste ? null : chamado.customerId;
    });
    if (!situacao) return [];

    const trazidos: AnexoTrazido[] = [];
    try {
      for (const anexo of anexos) trazidos.push(await this.trazerAnexo(situacao, anexo));
    } catch (erro) {
      await Promise.all(trazidos.map((x) => this.armazenamento.remover(x.chave)));
      throw erro;
    }
    return trazidos;
  }

  /**
   * Mesma conferência de um upload do console (MidiaService.confirmar): o MIME que o
   * NOC declarou é pedido, não prova — vale o que os primeiros bytes dizem.
   */
  private async trazerAnexo(customerId: string, anexo: AnexoDoNoc): Promise<AnexoTrazido> {
    const conteudo = await this.baixarDoNoc(anexo.chave);
    const rotulo = anexo.nome || 'O anexo';
    if (conteudo.length === 0 || conteudo.length > limiteDe(anexo.mime)) {
      throw new BadRequestException({ mensagem: `${rotulo} passa do limite de tamanho do app.` });
    }
    const detectado = detectarMime(conteudo.subarray(0, TAMANHO_PARA_SNIFF));
    if (!detectado || !mimeCompativel(anexo.mime, detectado)) {
      throw new BadRequestException({ mensagem: `${rotulo} não é de um tipo que o app aceita.` });
    }
    const midiaId = randomUUID();
    const chave = `clientes/${customerId}/${midiaId}`;
    const mime = mimeFinal(anexo.mime, detectado);
    await this.armazenamento.enviar(chave, conteudo, mime);
    return { midiaId, chave, mime, tamanho: conteudo.length, sha256: createHash('sha256').update(conteudo).digest() };
  }

  /** O NOC só entrega o arquivo para quem assina a chave com o segredo compartilhado. */
  private async baixarDoNoc(chaveNoNoc: string): Promise<Buffer> {
    const { NOC_URL, NOC_SEGREDO } = config();
    if (!NOC_URL || !NOC_SEGREDO) {
      throw new BadGatewayException({ mensagem: 'Integração com o NOC desligada nesta instância.' });
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const resposta = await fetch(`${NOC_URL}/api/updown-app/midia?chave=${encodeURIComponent(chaveNoNoc)}`, {
      headers: {
        [CABECALHO_TIMESTAMP]: String(timestamp),
        [CABECALHO_ASSINATURA]: assinar(NOC_SEGREDO, timestamp, chaveNoNoc),
      },
      signal: AbortSignal.timeout(TEMPO_PARA_BAIXAR_MS),
    }).catch(() => null);
    if (!resposta?.ok) {
      throw new BadGatewayException({
        mensagem: `Não consegui baixar o anexo do NOC (${resposta ? resposta.status : 'sem resposta'}).`,
      });
    }
    return Buffer.from(await resposta.arrayBuffer());
  }

  /**
   * Liga os anexos à mensagem e manda para o mesmo pós-processamento de um upload
   * (varredura, EXIF, miniatura). Até o worker terminar, o arquivo fica `pending`.
   */
  private async registrarAnexos(tx: Tx, customerId: string, mensagemId: string, anexos: AnexoTrazido[]) {
    const retencao = new Date(Date.now() + config().CUSTOMER_HISTORY_DAYS * 86400000);
    for (const a of anexos) {
      await tx.mediaObject.create({
        data: {
          id: a.midiaId,
          messageId: mensagemId,
          customerId,
          bucketKey: a.chave,
          mime: a.mime,
          sizeBytes: BigInt(a.tamanho),
          sha256: paraBytes(a.sha256),
          scanStatus: 'pending',
          retentionUntil: retencao,
        },
      });
      await tx.outbox.create({
        data: {
          topic: 'midia.processar',
          payload: { midiaId: a.midiaId, mime: a.mime, chave: a.chave },
          idempotencyKey: `midia.processar:${a.midiaId}`,
        },
      });
    }
  }

  /** Primeira resposta carimba o SLA, como a do console (MensagensService.enviar). */
  private async marcarEmAtendimento(
    tx: Tx,
    chamado: { id: string; status: string; firstResponseAt: Date | null },
  ): Promise<string | null> {
    if (chamado.status === 'em_atendimento' && chamado.firstResponseAt) return null;
    await tx.ticket.update({
      where: { id: chamado.id },
      data: {
        status: 'em_atendimento',
        ...(chamado.firstResponseAt ? {} : { firstResponseAt: new Date() }),
      },
    });
    return chamado.status === 'em_atendimento' ? null : 'em_atendimento';
  }

  private async escreverSistema(tx: Tx, chamadoId: string, texto: string): Promise<Mensagem> {
    const m = await tx.message.create({
      data: {
        ticketId: chamadoId,
        senderKind: 'system',
        kind: 'sistema',
        body: texto,
        metadata: { origem: 'noc' },
      },
    });
    return {
      id: m.id,
      chamadoId,
      tipo: 'sistema',
      remetente: 'system',
      remetenteNome: null,
      texto,
      midias: [],
      idNoApp: null,
      criadaEm: m.createdAt.toISOString(),
      lidaEm: null,
    };
  }
}
