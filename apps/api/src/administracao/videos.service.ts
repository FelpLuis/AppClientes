import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CriarVideo,
  EditarVideo,
  EnvioDeArquivo,
  PedirEnvioDeArquivo,
  VideoNoPainel,
} from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { ArmazenamentoService } from '../midia/armazenamento.service';

/** Uma hora para começar o envio: vídeo grande em conexão doméstica demora. */
const SEGUNDOS_PARA_ENVIAR = 3600;

const chaveDoVideo = (id: string) => `videos/${id}/video.mp4`;
const chaveDaCapa = (id: string, tipo: string) =>
  `videos/${id}/capa.${tipo === 'image/png' ? 'png' : 'jpg'}`;

/**
 * Vídeos do app, pelo painel.
 *
 * MP4 direto, decisão de 23/09/2026: o navegador do administrador sobe o arquivo
 * para o armazenamento por URL assinada — o vídeo não passa pela API, que não
 * aguentaria segurar 1 GB em memória — e o app toca com o player nativo. A coluna
 * `hls_key` guarda o caminho do arquivo; o nome é da época em que o plano era HLS.
 *
 * Publicar exige o arquivo lá: vídeo publicado sem arquivo é botão que não toca.
 *
 * Excluir é lógico (`deleted_at`): some do painel e do app, e a linha fica — as
 * visualizações apontam para ela. O arquivo continua no armazenamento.
 */
@Injectable()
export class VideosDoPainelService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  async listar(ator: Ator): Promise<VideoNoPainel[]> {
    const videos = await this.uow.executar(ator, (tx) =>
      tx.video.findMany({
        where: { deletedAt: null },
        orderBy: [{ category: 'asc' }, { ordem: 'asc' }, { createdAt: 'desc' }],
        include: { _count: { select: { views: true } } },
      }),
    );
    return Promise.all(videos.map((v) => this.paraPainel(v)));
  }

  async criar(ator: Ator, dados: CriarVideo): Promise<VideoNoPainel> {
    const video = await this.uow.executar(ator, async (tx, auditar) => {
      const criado = await tx.video.create({
        data: {
          title: dados.titulo,
          description: dados.descricao ?? null,
          category: dados.categoria,
          ordem: dados.ordem ?? 1,
          // O banco exige duração > 0 e ela só é conhecida depois do envio: nasce com 1 s
          // provisório, e o painel grava a real, lida do próprio MP4, ao terminar o envio.
          durationS: dados.duracaoSegundos || 1,
          // Preenchido de verdade logo abaixo: a chave usa o id, que só existe agora.
          hlsKey: 'pendente',
        },
      });
      const comChave = await tx.video.update({
        where: { id: criado.id },
        data: { hlsKey: chaveDoVideo(criado.id) },
        include: { _count: { select: { views: true } } },
      });
      await auditar({
        action: 'video.create',
        entity: 'video',
        entityId: criado.id,
        after: { titulo: dados.titulo, categoria: dados.categoria },
      });
      return comChave;
    });
    return this.paraPainel(video);
  }

  async editar(ator: Ator, id: string, dados: EditarVideo): Promise<VideoNoPainel> {
    if (dados.publicado === true) {
      const atual = await this.uow.executar(ator, (tx) => tx.video.findFirst({ where: { id, deletedAt: null } }));
      if (!atual) throw new NotFoundException({ mensagem: 'Vídeo não encontrado.' });
      if (!(await this.existe(atual.hlsKey))) {
        throw new BadRequestException({
          mensagem: 'Envie o arquivo do vídeo antes de publicar — sem ele o app não tem o que tocar.',
        });
      }
    }

    const video = await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.video.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Vídeo não encontrado.' });
      const atualizado = await tx.video.update({
        where: { id },
        data: {
          ...(dados.titulo !== undefined ? { title: dados.titulo } : {}),
          ...(dados.descricao !== undefined ? { description: dados.descricao } : {}),
          ...(dados.categoria !== undefined ? { category: dados.categoria } : {}),
          ...(dados.ordem !== undefined ? { ordem: dados.ordem } : {}),
          ...(dados.duracaoSegundos !== undefined ? { durationS: dados.duracaoSegundos } : {}),
          ...(dados.publicado !== undefined
            ? { publishedAt: dados.publicado ? (atual.publishedAt ?? new Date()) : null }
            : {}),
          updatedAt: new Date(),
        },
        include: { _count: { select: { views: true } } },
      });
      await auditar({
        action: dados.publicado === undefined ? 'video.update' : dados.publicado ? 'video.publish' : 'video.unpublish',
        entity: 'video',
        entityId: id,
        after: { ...dados },
      });
      return atualizado;
    });
    return this.paraPainel(video);
  }

  async excluir(ator: Ator, id: string): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.video.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Vídeo não encontrado.' });
      await tx.video.update({
        where: { id },
        data: { deletedAt: new Date(), publishedAt: null, updatedAt: new Date() },
      });
      await auditar({
        action: 'video.delete',
        entity: 'video',
        entityId: id,
        before: { titulo: atual.title, publicado: atual.publishedAt !== null },
        after: { removido: true },
      });
    });
  }

  /** URL assinada para o navegador subir o vídeo ou a capa direto no armazenamento. */
  async pedirEnvio(ator: Ator, id: string, pedido: PedirEnvioDeArquivo): Promise<EnvioDeArquivo> {
    if ((pedido.tipo === 'video') !== (pedido.contentType === 'video/mp4')) {
      throw new BadRequestException({
        mensagem: 'O vídeo tem de ser MP4, e a capa, JPG ou PNG.',
      });
    }
    const chave = await this.uow.executar(ator, async (tx, auditar) => {
      const video = await tx.video.findFirst({ where: { id, deletedAt: null } });
      if (!video) throw new NotFoundException({ mensagem: 'Vídeo não encontrado.' });
      const chave =
        pedido.tipo === 'video' ? chaveDoVideo(id) : chaveDaCapa(id, pedido.contentType);
      if (pedido.tipo === 'capa' && video.thumbKey !== chave) {
        await tx.video.update({ where: { id }, data: { thumbKey: chave } });
      }
      await auditar({
        action: 'video.upload',
        entity: 'video',
        entityId: id,
        after: { tipo: pedido.tipo, bytes: pedido.tamanhoBytes },
      });
      return chave;
    });
    const url = await this.armazenamento.urlParaEnviarPor(chave, SEGUNDOS_PARA_ENVIAR);
    return { url, expiraEmSegundos: SEGUNDOS_PARA_ENVIAR };
  }

  private async existe(chave: string | null): Promise<boolean> {
    if (!chave) return false;
    return (await this.armazenamento.estatisticas(chave)) !== null;
  }

  private async paraPainel(v: {
    id: string;
    title: string;
    description: string | null;
    category: string;
    ordem: number;
    durationS: number;
    hlsKey: string;
    thumbKey: string | null;
    publishedAt: Date | null;
    createdAt: Date;
    _count: { views: number };
  }): Promise<VideoNoPainel> {
    const [temArquivo, temCapa] = await Promise.all([this.existe(v.hlsKey), this.existe(v.thumbKey)]);
    return {
      id: v.id,
      titulo: v.title,
      descricao: v.description,
      categoria: v.category as VideoNoPainel['categoria'],
      ordem: v.ordem,
      duracaoSegundos: v.durationS,
      temArquivo,
      temCapa,
      publicado: v.publishedAt !== null,
      visualizacoes: v._count.views,
      criadoEm: v.createdAt.toISOString(),
    };
  }
}
