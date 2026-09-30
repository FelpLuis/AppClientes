import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CampanhaDoApp,
  CampanhaNoPainel,
  CriarCampanha,
  EditarCampanha,
  EnvioDeArquivo,
  PedirEnvioDeImagem,
  SituacaoDaCampanha,
} from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import { detectarMime } from '../midia/magic-bytes';
import { agendarAvisoDeCampanha } from '../notificacoes/avisos';

/** Dez minutos para o PUT: imagem de 5 MB sobe em segundos até em conexão ruim. */
const SEGUNDOS_PARA_ENVIAR = 600;
/**
 * Leitura por uma hora: a home fica aberta, o cliente rola o carrossel minutos depois
 * de carregar, e uma URL de 60 s mostraria imagem quebrada no segundo cartão.
 */
const SEGUNDOS_PARA_LER = 3600;

const EXTENSAO: Record<PedirEnvioDeImagem['contentType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const chaveDaImagem = (id: string, tipo: PedirEnvioDeImagem['contentType']) =>
  `campanhas/${id}/imagem.${EXTENSAO[tipo]}`;

interface LinhaDeCampanha {
  id: string;
  kind: string;
  title: string;
  subtitle: string | null;
  imageKey: string | null;
  action: string;
  linkUrl: string | null;
  startsAt: Date;
  endsAt: Date | null;
  ordem: number;
  publishedAt: Date | null;
  notifiedAt: Date | null;
  createdAt: Date;
}

/**
 * Em que pé a campanha está, calculado — ninguém grava isso.
 *
 * Gravar "no ar" numa coluna criaria o problema de quem desliga à meia-noite: a
 * campanha que termina às 23:59 continuaria "no ar" até alguém rodar um job.
 */
export function situacaoDaCampanha(
  c: Pick<LinhaDeCampanha, 'publishedAt' | 'startsAt' | 'endsAt'>,
  agora = new Date(),
): SituacaoDaCampanha {
  if (!c.publishedAt) return 'rascunho';
  if (c.endsAt && c.endsAt <= agora) return 'encerrada';
  if (c.startsAt > agora) return 'agendada';
  return 'no_ar';
}

/**
 * Campanhas da home do app: sorteio em andamento, marketing e aviso de manutenção.
 *
 * A imagem vai do navegador direto para o armazenamento por URL assinada, como a capa
 * do vídeo. Publicar confere que ela chegou **e que é imagem de verdade** pelos
 * primeiros bytes — o Content-Type do PUT é o navegador quem diz.
 *
 * Excluir é lógico, como todo o painel (migration 017).
 */
@Injectable()
export class CampanhasService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  // ----------------------------------------------------------------- painel

  async listar(ator: Ator): Promise<CampanhaNoPainel[]> {
    const linhas = await this.uow.executar(ator, (tx) =>
      tx.campaign.findMany({
        where: { deletedAt: null },
        orderBy: [{ ordem: 'asc' }, { startsAt: 'desc' }],
      }),
    );
    return Promise.all(linhas.map((c) => this.paraPainel(c)));
  }

  async criar(ator: Ator, dados: CriarCampanha): Promise<CampanhaNoPainel> {
    const criada = await this.uow.executar(ator, async (tx, auditar) => {
      const c = await tx.campaign.create({
        data: {
          kind: dados.tipo,
          title: dados.titulo,
          subtitle: dados.subtitulo ?? null,
          action: dados.acao ?? 'nenhuma',
          linkUrl: dados.acao === 'link' ? (dados.link ?? null) : null,
          startsAt: dados.comecaEm ? new Date(dados.comecaEm) : new Date(),
          endsAt: dados.terminaEm ? new Date(dados.terminaEm) : null,
          ordem: dados.ordem ?? 1,
        },
      });
      await auditar({
        action: 'campaign.create',
        entity: 'campaign',
        entityId: c.id,
        after: { tipo: dados.tipo, titulo: dados.titulo },
      });
      return c;
    });
    return this.paraPainel(criada);
  }

  async editar(ator: Ator, id: string, dados: EditarCampanha): Promise<CampanhaNoPainel> {
    if (dados.publicada === true) {
      const atual = await this.uow.executar(ator, (tx) =>
        tx.campaign.findFirst({ where: { id, deletedAt: null } }),
      );
      if (!atual) throw new NotFoundException({ mensagem: 'Campanha não encontrada.' });
      await this.conferirImagem(atual.imageKey);
    }

    const editada = await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.campaign.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Campanha não encontrada.' });

      const acao = dados.acao ?? atual.action;
      const link = dados.link !== undefined ? dados.link : atual.linkUrl;
      if (acao === 'link' && !link) {
        throw new BadRequestException({ mensagem: 'Informe o link que a imagem abre.' });
      }
      const comeca = dados.comecaEm ? new Date(dados.comecaEm) : atual.startsAt;
      const termina = dados.terminaEm !== undefined ? (dados.terminaEm ? new Date(dados.terminaEm) : null) : atual.endsAt;
      if (termina && termina <= comeca) {
        throw new BadRequestException({ mensagem: 'O fim precisa ser depois do começo.' });
      }

      const c = await tx.campaign.update({
        where: { id },
        data: {
          ...(dados.tipo !== undefined ? { kind: dados.tipo } : {}),
          ...(dados.titulo !== undefined ? { title: dados.titulo } : {}),
          ...(dados.subtitulo !== undefined ? { subtitle: dados.subtitulo } : {}),
          ...(dados.ordem !== undefined ? { ordem: dados.ordem } : {}),
          action: acao,
          linkUrl: acao === 'link' ? link : null,
          startsAt: comeca,
          endsAt: termina,
          ...(dados.publicada !== undefined
            ? { publishedAt: dados.publicada ? (atual.publishedAt ?? new Date()) : null }
            : {}),
          updatedAt: new Date(),
        },
      });
      // Publicada (ou com o começo mudado): o aviso no celular sai quando ela entrar no ar.
      await agendarAvisoDeCampanha(tx, c);
      await auditar({
        action:
          dados.publicada === undefined
            ? 'campaign.update'
            : dados.publicada
              ? 'campaign.publish'
              : 'campaign.unpublish',
        entity: 'campaign',
        entityId: id,
        after: { ...dados },
      });
      return c;
    });
    return this.paraPainel(editada);
  }

  async excluir(ator: Ator, id: string): Promise<void> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const atual = await tx.campaign.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundException({ mensagem: 'Campanha não encontrada.' });
      await tx.campaign.update({
        where: { id },
        data: { deletedAt: new Date(), publishedAt: null, updatedAt: new Date() },
      });
      await auditar({
        action: 'campaign.delete',
        entity: 'campaign',
        entityId: id,
        before: { titulo: atual.title, publicada: atual.publishedAt !== null },
        after: { removida: true },
      });
    });
  }

  /** URL assinada para o navegador subir a imagem direto no armazenamento. */
  async pedirEnvio(ator: Ator, id: string, pedido: PedirEnvioDeImagem): Promise<EnvioDeArquivo> {
    const chave = await this.uow.executar(ator, async (tx, auditar) => {
      const c = await tx.campaign.findFirst({ where: { id, deletedAt: null } });
      if (!c) throw new NotFoundException({ mensagem: 'Campanha não encontrada.' });
      const chave = chaveDaImagem(id, pedido.contentType);
      if (c.imageKey !== chave) {
        await tx.campaign.update({ where: { id }, data: { imageKey: chave, updatedAt: new Date() } });
      }
      await auditar({
        action: 'campaign.upload',
        entity: 'campaign',
        entityId: id,
        after: { tipo: pedido.contentType, bytes: pedido.tamanhoBytes },
      });
      return chave;
    });
    const url = await this.armazenamento.urlParaEnviarPor(chave, SEGUNDOS_PARA_ENVIAR);
    return { url, expiraEmSegundos: SEGUNDOS_PARA_ENVIAR };
  }

  // -------------------------------------------------------------------- app

  /**
   * O que a home mostra: publicadas, dentro do período, na ordem do painel.
   *
   * Campanha sem imagem legível fica de fora em vez de virar cartão quebrado — o
   * armazenamento fora do ar não pode derrubar a home inteira.
   */
  async doApp(ator: Ator): Promise<CampanhaDoApp[]> {
    const agora = new Date();
    const linhas = await this.uow.executar(ator, (tx) =>
      tx.campaign.findMany({
        where: {
          deletedAt: null,
          publishedAt: { not: null },
          imageKey: { not: null },
          startsAt: { lte: agora },
          OR: [{ endsAt: null }, { endsAt: { gt: agora } }],
        },
        orderBy: [{ ordem: 'asc' }, { startsAt: 'desc' }],
        take: 10,
      }),
    );

    const itens = await Promise.all(
      linhas.map(async (c) => {
        const imagemUrl = await this.armazenamento
          .urlParaLerPor(c.imageKey!, SEGUNDOS_PARA_LER)
          .catch(() => null);
        if (!imagemUrl) return null;
        return {
          id: c.id,
          tipo: c.kind as CampanhaDoApp['tipo'],
          titulo: c.title,
          subtitulo: c.subtitle,
          imagemUrl,
          acao: c.action as CampanhaDoApp['acao'],
          link: c.linkUrl,
          terminaEm: c.endsAt?.toISOString() ?? null,
        } satisfies CampanhaDoApp;
      }),
    );
    return itens.filter((c): c is CampanhaDoApp => c !== null);
  }

  // ---------------------------------------------------------------- apoio

  private async conferirImagem(chave: string | null): Promise<void> {
    const inicio = chave ? await this.armazenamento.lerInicio(chave, 64) : null;
    if (!inicio || inicio.length === 0) {
      throw new BadRequestException({
        mensagem: 'Envie a imagem antes de publicar — sem ela o cartão da home fica vazio.',
      });
    }
    const mime = detectarMime(inicio);
    if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
      throw new BadRequestException({
        mensagem: 'O arquivo enviado não é uma imagem JPG, PNG ou WebP. Envie a arte de novo.',
      });
    }
  }

  private async paraPainel(c: LinhaDeCampanha): Promise<CampanhaNoPainel> {
    const imagemUrl = c.imageKey
      ? (await this.armazenamento.estatisticas(c.imageKey))
        ? await this.armazenamento.urlParaLerPor(c.imageKey, SEGUNDOS_PARA_LER).catch(() => null)
        : null
      : null;
    return {
      id: c.id,
      tipo: c.kind as CampanhaNoPainel['tipo'],
      titulo: c.title,
      subtitulo: c.subtitle,
      imagemUrl,
      acao: c.action as CampanhaNoPainel['acao'],
      link: c.linkUrl,
      comecaEm: c.startsAt.toISOString(),
      terminaEm: c.endsAt?.toISOString() ?? null,
      ordem: c.ordem,
      publicada: c.publishedAt !== null,
      situacao: situacaoDaCampanha(c),
      avisadaEm: c.notifiedAt?.toISOString() ?? null,
      criadaEm: c.createdAt.toISOString(),
    };
  }
}
