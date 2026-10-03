import { createHash, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { Mensagem } from '@updown/contracts';
import { paraBytes } from '@updown/db';
import { z } from 'zod';
import { ATOR_SISTEMA } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { EventosService } from '../eventos/eventos.service';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import { TAMANHO_PARA_SNIFF, detectarMime, mimeCompativel, mimeFinal } from '../midia/magic-bytes';
import { limiteDe } from '../midia/midia.service';
import { espelharNoNoc } from '../noc/espelho';
import { avisarNoCelular } from '../notificacoes/avisos';
import { textoDoOpa, urlDoArquivoDoOpa } from './texto';

/**
 * O que o Opa manda à "API de envio de mensagens" (Webchat → Integrar aplicativo
 * próprio). Formato conferido em 03/10/2026 com as chamadas reais e com o socket do
 * widget; o Opa manda bem mais campos (o contato inteiro), e só estes interessam.
 * `passthrough` para um campo novo do lado de lá não virar 400.
 */
const id = z.string().min(1).max(64);
const arquivoDoOpa = z
  .object({
    _id: id,
    signature: z.string().min(1).max(200),
    local: z.string().max(500).nullish(),
    nome: z.string().max(300).nullish(),
    tipo: z.string().max(100).nullish(),
  })
  .passthrough();
export const chamadaDoOpa = z
  .object({
    customerService: z
      .object({
        _id: id,
        protocolo: z.string().max(64).nullish(),
        id_user: z.object({ _id: id }).passthrough().nullish(),
      })
      .passthrough(),
    message: z
      .object({
        // Visto em 03/10 uma chamada sem `_id` (outro tipo de evento?): aceita e ignora.
        _id: id.optional(),
        mensagem: z.string().max(20_000).nullish(),
        tipo: z.string().max(40).nullish(),
        // Anexo vem como o documento do arquivo; numa listagem pode vir só o id.
        objeto: z.union([arquivoDoOpa, z.string(), z.null()]).optional(),
        id_atend: z.object({ nome: z.string().max(200).nullish() }).passthrough().nullish(),
        visivelParaContato: z.boolean().nullish(),
      })
      .passthrough(),
  })
  .passthrough();
export type ChamadaDoOpa = z.infer<typeof chamadaDoOpa>;
type ArquivoDoOpa = z.infer<typeof arquivoDoOpa>;

export type ResultadoDoOpa = 'aplicado' | 'repetido' | 'ignorado' | 'chamado_fechado';

interface Aviso {
  customerId: string;
  canal: string;
  mensagem: Mensagem;
  status: string | null;
}

/** Arquivo do Opa já baixado, conferido e gravado no bucket, esperando a mensagem. */
interface AnexoTrazido {
  midiaId: string;
  chave: string;
  mime: string;
  tamanho: number;
  sha256: Buffer;
}

const TEMPO_PARA_BAIXAR_MS = 30_000;

/**
 * Resposta do atendente do Opa, aplicada ao chamado do app.
 *
 * O canal do Webchat é o mesmo do site: chega aqui também o que os atendentes mandam
 * para quem não é do app. Isso é `ignorado` — não guardamos nada, nem em log.
 *
 * Vai também ao chat do NOC (decisão de 03/10: "Opa e NOC juntos"), para quem atende
 * por lá ver a conversa inteira. Não volta ao Opa: foi lá que nasceu.
 */
@Injectable()
export class OpaService {
  private readonly logger = new Logger('opa');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly eventos: EventosService,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  async aplicar(chamada: ChamadaDoOpa): Promise<ResultadoDoOpa> {
    const { customerService: atendimento, message: msg } = chamada;
    if (!msg._id) {
      // Só os nomes dos campos, para descobrir que evento é este sem guardar conversa.
      this.logger.warn(
        { campos: Object.keys(msg).slice(0, 40), atendimento: Object.keys(atendimento).slice(0, 40) },
        'chamada do Opa sem id de mensagem',
      );
      return 'ignorado';
    }
    // Só mensagem de atendente ou robô e visível ao cliente. Nota interna fica lá.
    if (!msg.id_atend || msg.visivelParaContato === false) return 'ignorado';
    const contatoId = atendimento.id_user?._id ?? null;
    const idNoApp = `opa:${msg._id}`;
    const arquivo = typeof msg.objeto === 'object' && msg.objeto ? msg.objeto : null;

    // O arquivo é baixado ANTES da transação, e só se a mensagem vai mesmo ser criada:
    // segurar a transação esperando o download prenderia a conexão do banco.
    const alvo = await this.uow.executar(ATOR_SISTEMA, (tx) => this.acharChamado(tx, atendimento._id, contatoId));
    if (!alvo) return 'ignorado';
    const anexo = arquivo ? await this.trazerSeForPreciso(alvo.id, alvo.customerId, idNoApp, arquivo) : null;
    const descartar = async () => {
      if (anexo) await this.armazenamento.remover(anexo.chave).catch(() => undefined);
    };

    let aviso: Aviso | null = null;
    const resultado = await this.uow
      .executar(ATOR_SISTEMA, async (tx, auditar) => {
        const chamado = await this.acharChamado(tx, atendimento._id, contatoId);
        if (!chamado) return 'ignorado' as const;
        const jaExiste = await tx.message.findFirst({
          where: { ticketId: chamado.id, clientMsgId: idNoApp },
          select: { id: true },
        });
        if (jaExiste) return 'repetido' as const;
        if (chamado.status === 'fechado') return 'chamado_fechado' as const;

        const nome = msg.id_atend?.nome?.trim() || 'Atendente';
        let texto = textoDoOpa(msg.mensagem);
        // Num anexo, o Opa põe o nome do arquivo em `mensagem`: não é legenda.
        if (arquivo && texto === (arquivo.nome ?? '').trim()) texto = '';
        if (arquivo && !anexo) {
          texto = [texto, `📎 O atendente enviou ${arquivo.nome ? `"${arquivo.nome}"` : 'um arquivo'}, que o app não consegue abrir. Peça para mandar em foto ou PDF.`]
            .filter(Boolean)
            .join('\n\n');
        }
        if (!texto && !anexo) {
          if (msg.tipo && msg.tipo !== 'texto') {
            texto = 'O atendente enviou um conteúdo que o app ainda não mostra. Peça para ele escrever aqui.';
          } else {
            return 'ignorado' as const;
          }
        }

        const criada = await tx.message.create({
          data: {
            ticketId: chamado.id,
            senderKind: 'staff',
            kind: anexo ? 'midia' : 'texto',
            body: texto || null,
            clientMsgId: idNoApp,
            metadata: { origem: 'opa', atendente: nome, protocolo_opa: atendimento.protocolo ?? null },
          },
        });
        if (anexo) await this.registrarAnexo(tx, chamado.customerId, criada.id, anexo);
        await avisarNoCelular(tx, { ticketId: chamado.id, mensagemId: criada.id });
        await espelharNoNoc(tx, { ticketId: chamado.id, mensagemIds: [criada.id] });

        let status: string | null = null;
        if (chamado.status !== 'em_atendimento' || !chamado.firstResponseAt) {
          await tx.ticket.update({
            where: { id: chamado.id },
            data: {
              status: 'em_atendimento',
              ...(chamado.firstResponseAt ? {} : { firstResponseAt: new Date() }),
            },
          });
          status = chamado.status === 'em_atendimento' ? null : 'em_atendimento';
        }
        // O Opa abre atendimento novo quando o anterior foi encerrado lá.
        if (chamado.opaAtendimentoId !== atendimento._id) {
          await tx.ticket.update({ where: { id: chamado.id }, data: { opaAtendimentoId: atendimento._id } });
        }

        await auditar({
          action: 'message.send',
          entity: 'ticket',
          entityId: chamado.id,
          after: { mensagem: criada.id, origem: 'opa', atendente: nome, tem_texto: Boolean(texto), midias: anexo ? 1 : 0 },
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
            midias: anexo
              ? [{ id: anexo.midiaId, mime: anexo.mime, tamanhoBytes: anexo.tamanho, url: null, urlMiniatura: null, liberada: false }]
              : [],
            idNoApp,
            criadaEm: criada.createdAt.toISOString(),
            lidaEm: null,
          },
        };
        return 'aplicado' as const;
      })
      .catch(async (erro: unknown) => {
        await descartar();
        throw erro;
      });
    if (resultado !== 'aplicado') await descartar();

    // Depois do commit, como no resto do atendimento (ver EventosService).
    const a = aviso as Aviso | null;
    if (a) {
      await this.eventos.mensagemNova(a.customerId, a.mensagem.chamadoId, a.mensagem, a.canal);
      if (a.status) await this.eventos.chamadoAtualizado(a.customerId, a.mensagem.chamadoId, a.status, a.canal);
    }
    return resultado;
  }

  /**
   * O atendimento foi encerrado no Opa (o VigiaDoOpa viu `status: F`): fecha o
   * chamado do app e o espelho no NOC. Não volta ao Opa — já está encerrado lá.
   */
  async encerradoNoOpa(ticketId: string, atendimentoId: string, atendente: string | null): Promise<boolean> {
    let aviso: Aviso | null = null;
    await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
      const chamado = await tx.ticket.findUnique({
        where: { id: ticketId },
        select: { id: true, status: true, customerId: true, channel: true, opaAtendimentoId: true },
      });
      // O cliente pode ter escrito de novo e aberto outro atendimento lá: aí não fecha.
      if (!chamado || chamado.status === 'fechado' || chamado.opaAtendimentoId !== atendimentoId) return;
      const nome = atendente?.trim() || 'a equipe UpDown';
      const texto = `Atendimento encerrado por ${nome}.`;
      const criada = await tx.message.create({
        data: { ticketId, senderKind: 'system', kind: 'sistema', body: texto, metadata: { origem: 'opa' } },
      });
      await tx.ticket.update({ where: { id: ticketId }, data: { status: 'fechado', closedAt: new Date() } });
      await avisarNoCelular(tx, { ticketId, mensagemId: criada.id });
      await espelharNoNoc(tx, { ticketId, mensagemIds: [criada.id] });
      await auditar({
        action: 'ticket.close',
        entity: 'ticket',
        entityId: ticketId,
        before: { status: chamado.status },
        after: { status: 'fechado', origem: 'opa', atendente: nome, conversa_por_email: false },
      });
      aviso = {
        customerId: chamado.customerId,
        canal: chamado.channel,
        status: 'fechado',
        mensagem: {
          id: criada.id,
          chamadoId: ticketId,
          tipo: 'sistema',
          remetente: 'system',
          remetenteNome: null,
          texto,
          midias: [],
          idNoApp: null,
          criadaEm: criada.createdAt.toISOString(),
          lidaEm: null,
        },
      };
    });
    const a = aviso as Aviso | null;
    if (!a) return false;
    await this.eventos.mensagemNova(a.customerId, ticketId, a.mensagem, a.canal);
    await this.eventos.chamadoAtualizado(a.customerId, ticketId, 'fechado', a.canal);
    return true;
  }

  private acharChamado(tx: Tx, atendimentoId: string, contatoId: string | null) {
    return tx.ticket.findFirst({
      where: {
        OR: [...(contatoId ? [{ opaContatoId: contatoId }] : []), { opaAtendimentoId: atendimentoId }],
      },
      orderBy: { openedAt: 'desc' },
      select: {
        id: true,
        status: true,
        customerId: true,
        channel: true,
        firstResponseAt: true,
        opaAtendimentoId: true,
      },
    });
  }

  /**
   * Baixa o arquivo do Opa e grava no bucket do cliente — só se a mensagem ainda vai
   * ser criada. Mesma conferência de um upload do console: o tipo que o Opa declara é
   * pedido, não prova; vale o que os primeiros bytes dizem. Assinatura errada lá
   * responde 200 com um JSON, e é esta conferência que pega.
   *
   * Arquivo que não passa vira `null`: a mensagem sai com um aviso no lugar.
   */
  private async trazerSeForPreciso(
    ticketId: string,
    customerId: string,
    idNoApp: string,
    arquivo: ArquivoDoOpa,
  ): Promise<AnexoTrazido | null> {
    const jaExiste = await this.uow.executar(ATOR_SISTEMA, (tx) =>
      tx.message.findFirst({ where: { ticketId, clientMsgId: idNoApp }, select: { id: true } }),
    );
    if (jaExiste) return null;

    const url = urlDoArquivoDoOpa(config().OPA_URL, arquivo);
    const resposta = await fetch(url, { signal: AbortSignal.timeout(TEMPO_PARA_BAIXAR_MS) }).catch(() => null);
    if (!resposta?.ok) {
      this.logger.warn({ status: resposta?.status ?? 'sem resposta' }, 'não deu para baixar o anexo do Opa');
      return null;
    }
    const conteudo = Buffer.from(await resposta.arrayBuffer());
    const declarado = (arquivo.tipo ?? '').toLowerCase();
    const detectado = detectarMime(conteudo.subarray(0, TAMANHO_PARA_SNIFF));
    if (!detectado || (declarado && !mimeCompativel(declarado, detectado))) {
      this.logger.warn({ declarado, detectado }, 'anexo do Opa não é de um tipo que o app aceita');
      return null;
    }
    const mime = declarado ? mimeFinal(declarado, detectado) : detectado;
    if (conteudo.length === 0 || conteudo.length > limiteDe(mime)) {
      this.logger.warn({ bytes: conteudo.length }, 'anexo do Opa passa do limite do app');
      return null;
    }
    const midiaId = randomUUID();
    const chave = `clientes/${customerId}/${midiaId}`;
    await this.armazenamento.enviar(chave, conteudo, mime);
    return { midiaId, chave, mime, tamanho: conteudo.length, sha256: createHash('sha256').update(conteudo).digest() };
  }

  /**
   * Liga o arquivo à mensagem e manda para o mesmo pós-processamento de um upload
   * (varredura, EXIF, miniatura). Até o worker terminar, ele fica `pending`.
   */
  private async registrarAnexo(tx: Tx, customerId: string, mensagemId: string, a: AnexoTrazido) {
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
        retentionUntil: new Date(Date.now() + config().CUSTOMER_HISTORY_DAYS * 86400000),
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
