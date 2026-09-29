import { createHash, randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ConfirmarUpload,
  MidiaConfirmada,
  MidiaDaMensagem,
  PedirUpload,
  UploadAutorizado,
} from '@updown/contracts';
import { LIMITES } from '@updown/contracts';
import { paraBytes } from '@updown/db';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { ArmazenamentoService } from './armazenamento.service';
import { filtroDeCanal } from '../comum/escopo-de-canal';
import { TAMANHO_PARA_SNIFF, detectarMime, mimeCompativel, mimeFinal } from './magic-bytes';

type LinhaDeMidia = {
  id: string;
  mime: string;
  sizeBytes: bigint;
  bucketKey: string;
  thumbKey: string | null;
  scanStatus: string;
  messageId: string | null;
};

export function limiteDe(mime: string): number {
  if (mime.startsWith('image/')) return LIMITES.imagem.bytes;
  if (mime.startsWith('video/')) return LIMITES.video.bytes;
  if (mime.startsWith('audio/')) return LIMITES.audio.bytes;
  return LIMITES.documento.bytes;
}

@Injectable()
export class MidiaService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  /**
   * Reserva o lugar e devolve a URL de envio. A linha em `media_objects` nasce
   * `pending` — so vira visivel depois do confirm e do pos-processamento.
   */
  async autorizar(ator: Ator, dados: PedirUpload): Promise<UploadAutorizado> {
    if (dados.tamanhoBytes > limiteDe(dados.mime)) {
      throw new BadRequestException({
        mensagem: `Arquivo maior que o limite de ${Math.round(limiteDe(dados.mime) / 1024 / 1024)} MB.`,
      });
    }

    const dono = await this.donoDoArquivo(ator, dados.chamadoId);
    const midiaId = randomUUID();
    // A chave inclui o cliente: se um dia alguem listar o bucket por engano, o
    // caminho ja diz de quem e cada arquivo, e a politica do bucket pode ser por prefixo.
    const chave = `clientes/${dono}/${midiaId}`;
    const { url, expiraEmSegundos } = await this.armazenamento.urlParaEnviar(chave);

    await this.uow.executar(ator, async (tx) => {
      await tx.mediaObject.create({
        data: {
          id: midiaId,
          customerId: dono,
          bucketKey: chave,
          mime: dados.mime,
          sizeBytes: BigInt(dados.tamanhoBytes),
          // sha256 real so no confirm; ate la, um valor unico para nao colidir no indice.
          sha256: paraBytes(createHash('sha256').update(`reserva:${midiaId}`).digest()),
          scanStatus: 'pending',
          retentionUntil: new Date(Date.now() + config().CUSTOMER_HISTORY_DAYS * 86400000),
        },
      });
    });

    return { midiaId, url, chave, expiraEmSegundos };
  }

  /**
   * De quem é o arquivo. O cliente sobe para si mesmo. O atendente sobe para a
   * conversa de um cliente, e só de chamado do departamento dele: sem essa amarra, o
   * arquivo nasceria sem dono (`clientes/null/...`), fora da retenção do cliente e
   * anexável em qualquer conversa.
   */
  private async donoDoArquivo(ator: Ator, chamadoId: string | undefined): Promise<string> {
    if (ator.kind === 'customer' && ator.customerId) return ator.customerId;
    if (ator.kind !== 'staff' || !chamadoId) {
      throw new BadRequestException({ mensagem: 'Informe a conversa do anexo.' });
    }
    const chamado = await this.uow.executar(ator, (tx) =>
      tx.ticket.findFirst({
        where: { id: chamadoId, ...filtroDeCanal(ator) },
        select: { customerId: true, status: true },
      }),
    );
    if (!chamado) throw new NotFoundException({ mensagem: 'Chamado nao encontrado.' });
    if (chamado.status === 'fechado') {
      throw new BadRequestException({ mensagem: 'Este atendimento ja foi encerrado.' });
    }
    return chamado.customerId;
  }

  /**
   * Confere o que realmente subiu.
   *
   * Tudo o que o app disse no presign era promessa. Aqui olhamos o arquivo: tamanho
   * real no bucket, assinatura de verdade nos primeiros bytes e sha256 do conteudo.
   * Se o tipo nao bater, o objeto e apagado na hora — nao fica lixo executavel
   * guardado esperando alguem clicar.
   */
  async confirmar(ator: Ator, dados: ConfirmarUpload): Promise<MidiaConfirmada> {
    const midia = await this.uow.executar(ator, async (tx) =>
      tx.mediaObject.findFirst({ where: { id: dados.midiaId } }),
    );
    if (!midia) throw new NotFoundException({ mensagem: 'Arquivo nao encontrado.' });

    const stat = await this.armazenamento.estatisticas(midia.bucketKey);
    if (!stat) {
      throw new BadRequestException({ mensagem: 'O envio nao chegou. Tente de novo.' });
    }
    if (stat.tamanho > limiteDe(midia.mime)) {
      await this.armazenamento.remover(midia.bucketKey);
      throw new BadRequestException({ mensagem: 'Arquivo maior que o limite permitido.' });
    }

    const inicio = await this.armazenamento.lerInicio(midia.bucketKey, TAMANHO_PARA_SNIFF);
    const detectado = inicio ? detectarMime(inicio) : null;
    if (!detectado || !mimeCompativel(midia.mime, detectado)) {
      await this.armazenamento.remover(midia.bucketKey);
      await this.uow.executar(ator, async (tx, auditar) => {
        // Marca como recusada em vez de apagar: a linha e a prova de que alguem
        // tentou subir um arquivo de outro tipo, e a aplicacao nem tem permissao de
        // DELETE (§4 do plano: exclusao logica, nada some fisicamente).
        await tx.mediaObject.update({
          where: { id: midia.id },
          data: {
            scanStatus: 'rejected',
            rejectionReason: 'declarado ' + midia.mime + ', detectado ' + (detectado ?? 'desconhecido'),
          },
        });
        await auditar({
          action: 'media.rejected',
          entity: 'media_object',
          entityId: midia.id,
          after: { declarado: midia.mime, detectado: detectado ?? 'desconhecido' },
        });
      });
      throw new BadRequestException({
        mensagem: 'Este arquivo nao e de um tipo que aceitamos. Envie uma foto, um video ou um PDF.',
      });
    }

    const conteudo = await this.armazenamento.baixar(midia.bucketKey);
    const sha256 = createHash('sha256').update(conteudo).digest();
    const tipo = mimeFinal(midia.mime, detectado);

    return this.uow.executar(ator, async (tx, auditar) => {
      // Deduplicacao: o mesmo print do roteador enviado por 200 clientes ocupa
      // espaco uma vez so.
      const gemeo = await tx.mediaObject.findFirst({
        where: { sha256: paraBytes(sha256), id: { not: midia.id }, scanStatus: 'clean' },
      });

      if (gemeo) {
        await this.armazenamento.remover(midia.bucketKey);
        await tx.mediaObject.update({
          where: { id: midia.id },
          data: {
            bucketKey: gemeo.bucketKey,
            thumbKey: gemeo.thumbKey,
            sha256: paraBytes(sha256),
            sizeBytes: BigInt(stat.tamanho),
            mime: tipo,
            scanStatus: 'clean',
            exifStrippedAt: gemeo.exifStrippedAt,
          },
        });
        await auditar({
          action: 'media.deduplicated',
          entity: 'media_object',
          entityId: midia.id,
          after: { reaproveitou: gemeo.id },
        });
        return {
          id: midia.id,
          mime: tipo,
          tamanhoBytes: stat.tamanho,
          sha256: sha256.toString('hex'),
          jaExistia: true,
          liberada: true,
        } satisfies MidiaConfirmada;
      }

      await tx.mediaObject.update({
        where: { id: midia.id },
        data: { sha256: paraBytes(sha256), sizeBytes: BigInt(stat.tamanho), mime: tipo },
      });

      // Pos-processamento fora do request (invariante 4): EXIF, miniatura e varredura
      // sao trabalho de worker. O arquivo so fica visivel quando ele terminar.
      await tx.outbox.create({
        data: {
          topic: 'midia.processar',
          payload: { midiaId: midia.id, mime: tipo, chave: midia.bucketKey },
          idempotencyKey: `midia.processar:${midia.id}`,
        },
      });

      await auditar({
        action: 'media.confirmed',
        entity: 'media_object',
        entityId: midia.id,
        after: { mime: tipo, bytes: stat.tamanho, sha256: sha256.toString('hex') },
      });

      return {
        id: midia.id,
        mime: tipo,
        tamanhoBytes: stat.tamanho,
        sha256: sha256.toString('hex'),
        jaExistia: false,
        liberada: false,
      } satisfies MidiaConfirmada;
    });
  }

  /**
   * Confere que as midias sao da conversa e ainda nao foram usadas em outra mensagem.
   *
   * Compara com o DONO DO CHAMADO, e nao com o `customerId` do ator: o atendente nao
   * tem `customerId`, e o arquivo que ele sobe ja nasce do cliente da conversa (ver
   * `donoDoArquivo`). Para o cliente da no mesmo — o chamado dele e dele.
   */
  async reservarParaMensagem(tx: Tx, donoDoChamado: string, ids: string[]): Promise<LinhaDeMidia[]> {
    if (ids.length === 0) return [];

    const midias = await tx.mediaObject.findMany({
      where: { id: { in: ids }, customerId: donoDoChamado, messageId: null },
    });

    if (midias.length !== ids.length) {
      // Pode ser id de outro cliente, midia ja anexada ou id inventado. A mensagem e
      // a mesma nos tres casos: dizer qual foi entregaria a existencia do arquivo alheio.
      throw new BadRequestException({
        mensagem: 'Algum anexo nao esta mais disponivel. Tente enviar de novo.',
      });
    }
    return midias as LinhaDeMidia[];
  }

  /** URL de leitura de 60 s. So para midia liberada pelo pos-processamento. */
  async paraResposta(midias: LinhaDeMidia[]): Promise<MidiaDaMensagem[]> {
    return Promise.all(
      midias.map(async (m) => {
        const liberada = m.scanStatus === 'clean';
        return {
          id: m.id,
          mime: m.mime,
          tamanhoBytes: Number(m.sizeBytes),
          url: liberada ? await this.armazenamento.urlParaLer(m.bucketKey) : null,
          urlMiniatura:
            liberada && m.thumbKey ? await this.armazenamento.urlParaLer(m.thumbKey) : null,
          liberada,
        } satisfies MidiaDaMensagem;
      }),
    );
  }

  async porMensagem(tx: Tx, mensagemIds: string[]): Promise<Map<string, MidiaDaMensagem[]>> {
    const mapa = new Map<string, MidiaDaMensagem[]>();
    if (mensagemIds.length === 0) return mapa;

    const midias = (await tx.mediaObject.findMany({
      where: { messageId: { in: mensagemIds } },
    })) as LinhaDeMidia[];

    for (const m of midias) {
      const [pronta] = await this.paraResposta([m]);
      const atual = mapa.get(m.messageId!) ?? [];
      atual.push(pronta!);
      mapa.set(m.messageId!, atual);
    }
    return mapa;
  }
}
