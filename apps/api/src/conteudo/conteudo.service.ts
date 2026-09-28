import { timingSafeEqual } from 'node:crypto';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AcessoAoVideo,
  ArtigoDoManual,
  CategoriaManual,
  CategoriaVideo,
  Chamado,
  ConsultaDoManual,
  LinksDoApp,
  PedirContatoDeVendas,
  PlanoDaVitrine,
  VideoDoApp,
  VitrineDePlanos,
  VotarNoArtigo,
} from '@updown/contracts';
import { hmacComPepper } from '@updown/db';
import { ATOR_SISTEMA, type Ator } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import { TicketsService } from '../tickets/tickets.service';

/**
 * Conteúdo do app (§11): planos, vídeos privados, manual e links externos.
 *
 * O vídeo é o que tem regra de verdade aqui. Ele é **privado**: só abre para contrato
 * ativo, com token assinado de curta duração que carrega o cliente e a instalação.
 * Um link de HLS que valesse uma hora e não identificasse ninguém é um link que sai
 * do app e vira grupo de WhatsApp — e nesse caso o "vídeo privado" seria só um vídeo
 * com URL feia.
 */
@Injectable()
export class ConteudoService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly armazenamento: ArmazenamentoService,
    private readonly tickets: TicketsService,
  ) {}

  // ------------------------------------------------------------------ planos

  async planos(ator: Ator): Promise<VitrineDePlanos> {
    return this.uow.executar(ator, async (tx) => {
      const planos = await tx.plan.findMany({
        where: { status: 'ativo', deletedAt: null },
        orderBy: [{ ordem: 'asc' }, { speedDownMbps: 'asc' }],
      });

      const meu = await tx.contract.findFirst({
        where: { customerId: ator.customerId!, deletedAt: null },
        include: { plan: true },
        orderBy: { activatedAt: 'desc' },
      });

      const minhaVelocidade = meu?.plan?.speedDownMbps ?? 0;

      return {
        planos: planos.map(
          (p) =>
            ({
              id: p.id,
              nome: p.name,
              subtitulo: p.subtitle,
              descidaMbps: p.speedDownMbps,
              subidaMbps: p.speedUpMbps,
              mensalidadeCentavos: p.monthlyPriceCents,
              // Escritos pelo Comercial no console (migration 019).
              destaques: p.highlights,
              ehOMeu: p.id === meu?.planId,
              ehUpgrade: p.speedDownMbps > minhaVelocidade,
            }) satisfies PlanoDaVitrine,
        ),
        meuPlano: meu?.plan?.name ?? null,
        canalDoBotao: 'vendas',
        urlDoSite: `${config().URL_SITE.replace(/\/+$/, '')}/planos`,
      } satisfies VitrineDePlanos;
    });
  }

  /**
   * "Quero este plano" abre chamado em `vendas`.
   *
   * Abrir chamado e não mandar e-mail: o cliente acompanha pelo protocolo, o vendedor
   * pega na fila e a conversa fica no mesmo lugar de todas as outras. Um formulário
   * que some numa caixa de entrada é como pedido de upgrade se perde.
   */
  async pedirVenda(ator: Ator, dados: PedirContatoDeVendas): Promise<Chamado> {
    const plano = await this.uow.executar(ator, (tx) =>
      tx.plan.findFirst({ where: { id: dados.planoId, status: 'ativo' } }),
    );
    if (!plano) throw new NotFoundException({ mensagem: 'Este plano não está disponível.' });

    return this.tickets.abrir(ator, {
      canal: 'vendas',
      assunto: `Interesse no plano ${plano.name}`,
      primeiraMensagem:
        `Quero saber mais sobre o plano ${plano.name} (${plano.speedDownMbps} Mega).` +
        (dados.observacao ? `\n\n${dados.observacao}` : ''),
    });
  }

  // ------------------------------------------------------------------ vídeos

  async videos(ator: Ator): Promise<VideoDoApp[]> {
    return this.uow.executar(ator, async (tx) => {
      const videos = await tx.video.findMany({
        where: { publishedAt: { not: null }, deletedAt: null },
        orderBy: [{ category: 'asc' }, { ordem: 'asc' }],
      });

      const contrato = await this.contratoAtivo(tx, ator.customerId!);

      return Promise.all(
        videos.map(async (v) => ({
          id: v.id,
          titulo: v.title,
          descricao: v.description,
          categoria: v.category as CategoriaVideo,
          duracaoSegundos: v.durationS,
          capaUrl: v.thumbKey
            ? await this.armazenamento.urlParaLer(v.thumbKey).catch(() => null)
            : null,
          liberado: contrato !== null,
          motivoDoBloqueio: contrato
            ? null
            : 'Os vídeos são para contratos ativos. Fale com a gente para reativar o seu.',
        })),
      );
    });
  }

  /**
   * Acesso ao vídeo.
   *
   * O token é HMAC de `(videoId, customerId, appInstallId, expiração)`. Ele carrega
   * quem está assistindo porque a marca d'água dinâmica do §11 depende disso — e
   * porque um vazamento vira um id de instalação rastreável, não um link anônimo.
   *
   * A checagem de contrato ativo acontece **na emissão**, e o token dura minutos.
   * Cancelou o contrato: o token corrente ainda vale por alguns minutos e o próximo
   * não é emitido. Revogar a cada segmento do HLS custaria uma consulta ao banco a
   * cada seis segundos de vídeo, por espectador.
   */
  async acessoAoVideo(ator: Ator, videoId: string): Promise<AcessoAoVideo> {
    return this.uow.executar(ator, async (tx, auditar) => {
      const video = await tx.video.findFirst({ where: { id: videoId, publishedAt: { not: null }, deletedAt: null } });
      if (!video) throw new NotFoundException({ mensagem: 'Vídeo não encontrado.' });

      const contrato = await this.contratoAtivo(tx, ator.customerId!);
      if (!contrato) {
        throw new ForbiddenException({
          mensagem: 'Os vídeos são para contratos ativos. Fale com a gente para reativar o seu.',
        });
      }

      const ttl = config().VIDEO_TOKEN_TTL_SEGUNDOS;
      const expiraEm = Math.floor(Date.now() / 1000) + ttl;
      const instalacao = ator.appInstallId ?? 'web';
      const token = assinarTokenDeVideo({
        v: videoId,
        c: ator.customerId!,
        i: instalacao,
        e: expiraEm,
      });

      await tx.videoView.create({
        data: {
          videoId,
          customerId: ator.customerId!,
          appInstallId: ator.appInstallId ?? null,
          watchedS: 0,
        },
      });

      await auditar({
        action: 'video.access',
        entity: 'video',
        entityId: videoId,
        after: { instalacao, expira_em: expiraEm },
      });

      // MP4 (enviado pelo painel, decisão de 23/09/2026): link assinado direto no
      // armazenamento. Vale pela duração do vídeo mais uma folga, porque o player
      // pede pedaços do arquivo durante o filme todo — um link de minutos cortaria o
      // vídeo no meio. O acesso continua individual: é emitido só para contrato
      // ativo, registrado em `video_views` e auditado logo acima.
      if (video.hlsKey.endsWith('.mp4')) {
        const validade = Math.max(ttl, video.durationS + 2 * 3600);
        return {
          videoId,
          url: await this.armazenamento.urlParaLerPor(video.hlsKey, validade),
          expiraEmSegundos: validade,
          marcaDagua: instalacao.slice(0, 8).toUpperCase(),
        } satisfies AcessoAoVideo;
      }

      return {
        videoId,
        // O token carrega tudo que a conferência precisa. Nenhum id de cliente solto
        // na query string: o que viaja é um envelope assinado, e adulterar qualquer
        // campo dele quebra o HMAC.
        url: `${config().APP_URL}/content/videos/${videoId}/master.m3u8?t=${token}`,
        expiraEmSegundos: ttl,
        // O que a marca d'água escreve por cima do vídeo. Curto o suficiente para
        // não atrapalhar e longo o suficiente para identificar a instalação.
        marcaDagua: instalacao.slice(0, 8).toUpperCase(),
      } satisfies AcessoAoVideo;
    });
  }

  /**
   * A playlist HLS, servida só com token válido.
   *
   * Rota pública no sentido de "sem JWT" — o player de HLS não manda header de
   * autorização nos segmentos. Quem autentica é o token assinado na query. Este é o
   * único lugar do sistema em que credencial viaja em query string, e ela dura
   * minutos e não dá acesso a mais nada.
   */
  async playlist(videoId: string, token: string): Promise<string> {
    const dados = abrirTokenDeVideo(token);
    if (!dados || dados.v !== videoId) {
      throw new ForbiddenException({ mensagem: 'Este link de vídeo não é válido.' });
    }
    if (dados.e * 1000 < Date.now()) {
      throw new ForbiddenException({
        mensagem: 'Este link de vídeo expirou. Abra o vídeo de novo.',
      });
    }

    return this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const video = await tx.video.findFirst({ where: { id: videoId, deletedAt: null } });
      if (!video) throw new NotFoundException({ mensagem: 'Vídeo não encontrado.' });

      return this.armazenamento
        .baixar(video.hlsKey)
        .then((b) => b.toString('utf8'))
        .catch(() => {
          throw new NotFoundException({
            mensagem: 'O vídeo está sendo preparado. Tente de novo em instantes.',
          });
        });
    });
  }

  // ------------------------------------------------------------------ manual

  async manual(ator: Ator, consulta: ConsultaDoManual): Promise<ArtigoDoManual[]> {
    return this.uow.executar(ator, async (tx) => {
      // A consulta é OU, não E.
      //
      // `plainto_tsquery` liga os termos com `&`: quem digita "senha do wifi" só
      // acha artigo que tenha os dois. Pior: "Wi-Fi" no texto vira os lexemas `wi` e
      // `fi`, e "wifi" digitado vira `wif` — que não casa com nenhum dos dois. Numa
      // busca de central de ajuda, com dezenas de artigos, o E não filtra: ele
      // devolve vazio e o cliente conclui que o assunto não está documentado.
      // Trocando por `|`, o `ts_rank` é quem ordena, e quem casa mais sobe.
      const artigos = consulta.busca
        ? await tx.$queryRaw<
            { id: string; slug: string; title: string; summary: string; category: string }[]
          >`
            SELECT id, slug, title, summary, category
              FROM manual_articles
             WHERE published_at IS NOT NULL
               AND to_tsvector('portuguese', title || ' ' || summary || ' ' || body_md)
                   @@ replace(plainto_tsquery('portuguese', ${consulta.busca})::text, '&', '|')::tsquery
             ORDER BY ts_rank(
                        to_tsvector('portuguese', title || ' ' || summary || ' ' || body_md),
                        replace(plainto_tsquery('portuguese', ${consulta.busca})::text, '&', '|')::tsquery
                      ) DESC
             LIMIT 30`
        : (
            await tx.manualArticle.findMany({
              where: {
                publishedAt: { not: null },
                ...(consulta.categoria ? { category: consulta.categoria } : {}),
              },
              orderBy: [{ category: 'asc' }, { ordem: 'asc' }],
            })
          ).map((a) => ({
            id: a.id,
            slug: a.slug,
            title: a.title,
            summary: a.summary,
            category: a.category,
          }));

      const votos = await this.votos(
        tx,
        artigos.map((a) => a.id),
        ator.customerId!,
      );

      return artigos.map((a) => ({
        id: a.id,
        slug: a.slug,
        titulo: a.title,
        resumo: a.summary,
        categoria: a.category as CategoriaManual,
        corpoMd: null,
        ...votos(a.id),
      }));
    });
  }

  async artigo(ator: Ator, slug: string): Promise<ArtigoDoManual> {
    return this.uow.executar(ator, async (tx) => {
      const artigo = await tx.manualArticle.findFirst({
        where: { slug, publishedAt: { not: null } },
      });
      if (!artigo) throw new NotFoundException({ mensagem: 'Artigo não encontrado.' });

      const votos = await this.votos(tx, [artigo.id], ator.customerId!);

      return {
        id: artigo.id,
        slug: artigo.slug,
        titulo: artigo.title,
        resumo: artigo.summary,
        categoria: artigo.category as CategoriaManual,
        corpoMd: artigo.bodyMd,
        ...votos(artigo.id),
      };
    });
  }

  /** "Isto resolveu seu problema?" — alimenta a base da IA na sessão 6 (§11). */
  async votar(ator: Ator, slug: string, voto: VotarNoArtigo): Promise<ArtigoDoManual> {
    await this.uow.executar(ator, async (tx) => {
      const artigo = await tx.manualArticle.findFirst({ where: { slug } });
      if (!artigo) throw new NotFoundException({ mensagem: 'Artigo não encontrado.' });

      // Trocar o voto em vez de somar de novo: quem clicou errado corrige, e o
      // contador não vira medida de quantas vezes a pessoa tocou na tela.
      await tx.manualFeedback.upsert({
        where: { articleId_customerId: { articleId: artigo.id, customerId: ator.customerId! } },
        create: {
          articleId: artigo.id,
          customerId: ator.customerId!,
          helpful: voto.util,
          comment: voto.comentario ?? null,
        },
        update: { helpful: voto.util, comment: voto.comentario ?? null },
      });
    });

    return this.artigo(ator, slug);
  }

  // ------------------------------------------------------------------- links

  /**
   * Links externos (§11).
   *
   * Todos abrem no navegador do sistema. Nenhum abre em WebView: uma WebView que
   * carrega a sessão do app e navega para fora é a porta mais barata que existe para
   * roubar sessão num app de provedor.
   *
   * O convite para avaliar no Google só aparece depois de atendimento **resolvido com
   * CSAT positivo**. Pedir nota a quem acabou de ficar sem internet é comprar nota 1.
   */
  async links(ator: Ator): Promise<LinksDoApp> {
    return this.uow.executar(ator, async (tx) => {
      const resolvidoComElogio = await tx.ticket.findFirst({
        where: {
          customerId: ator.customerId!,
          status: 'fechado',
          closedAt: { gte: new Date(Date.now() - 30 * 86400_000) },
        },
        select: { id: true, subtype: true },
        orderBy: { closedAt: 'desc' },
      });

      // TODO(sessão 6): o CSAT de verdade entra com a pesquisa pós-atendimento. Até
      // lá, "fechou e não reclamou" é a aproximação — e ela é explícita aqui em vez
      // de virar um `true` escondido.
      // Sem o link real do Perfil da Empresa, o convite some: um link errado leva à
      // pesquisa do Google, e o cliente desiste antes de achar onde avaliar.
      const urlAvaliacao = config().URL_AVALIACAO_GOOGLE;
      const podePedir =
        urlAvaliacao !== '' &&
        resolvidoComElogio !== null &&
        resolvidoComElogio.subtype !== 'insatisfacao';

      return {
        links: [
          ...(podePedir
            ? [
                {
                  tipo: 'avaliacao_google' as const,
                  rotulo: 'Avaliar a UpDown no Google',
                  url: urlAvaliacao,
                  abrirNoNavegadorDoSistema: true as const,
                },
              ]
            : []),
          {
            tipo: 'site' as const,
            rotulo: 'Site da UpDown',
            url: config().URL_SITE,
            abrirNoNavegadorDoSistema: true as const,
          },
        ],
        podePedirAvaliacao: podePedir,
        motivoSemAvaliacao: podePedir
          ? null
          : 'O convite para avaliar aparece depois de um atendimento resolvido.',
      } satisfies LinksDoApp;
    });
  }

  // ------------------------------------------------------------------- apoio

  private async contratoAtivo(tx: Tx, clienteId: string) {
    return tx.contract.findFirst({
      where: { customerId: clienteId, status: 'ativo', deletedAt: null },
      select: { id: true },
    });
  }

  private async votos(
    tx: Tx,
    artigoIds: string[],
    clienteId: string,
  ): Promise<(id: string) => { meuVoto: boolean | null; uteis: number; naoUteis: number }> {
    if (artigoIds.length === 0) return () => ({ meuVoto: null, uteis: 0, naoUteis: 0 });

    // O total é de todo mundo, então sai da contagem em SQL bruto: a RLS de
    // manual_feedback filtra por cliente, e "1 pessoa achou útil" não ajuda ninguém.
    const totais = await tx.$queryRaw<{ article_id: string; uteis: bigint; nao_uteis: bigint }[]>`
      SELECT article_id,
             count(*) FILTER (WHERE helpful)     AS uteis,
             count(*) FILTER (WHERE NOT helpful) AS nao_uteis
        FROM manual_feedback
       WHERE article_id = ANY(${artigoIds}::uuid[])
       GROUP BY article_id`;

    const meus = await tx.manualFeedback.findMany({
      where: { articleId: { in: artigoIds }, customerId: clienteId },
      select: { articleId: true, helpful: true },
    });

    const porArtigo = new Map(totais.map((t) => [t.article_id, t]));
    const meuPorArtigo = new Map(meus.map((m) => [m.articleId, m.helpful]));

    return (id: string) => ({
      meuVoto: meuPorArtigo.get(id) ?? null,
      uteis: Number(porArtigo.get(id)?.uteis ?? 0),
      naoUteis: Number(porArtigo.get(id)?.nao_uteis ?? 0),
    });
  }
}

/**
 * O conteúdo do token de vídeo. Nomes de uma letra porque ele vai na query string de
 * cada requisição de segmento HLS — a cada seis segundos de vídeo, por espectador.
 */
export interface DadosDoTokenDeVideo {
  /** vídeo */
  v: string;
  /** cliente */
  c: string;
  /** instalação do app — é ela que a marca d'água mostra */
  i: string;
  /** expiração, em segundos epoch */
  e: number;
}

/**
 * `base64url(payload).base64url(hmac)`.
 *
 * Auto-contido de propósito: a rota que serve a playlist não precisa consultar o
 * banco para saber quem pediu, e nenhum id de cliente viaja solto na URL. Adulterar
 * qualquer campo do payload quebra o HMAC.
 */
export function assinarTokenDeVideo(d: DadosDoTokenDeVideo): string {
  const payload = Buffer.from(JSON.stringify(d), 'utf8').toString('base64url');
  const assinatura = hmacComPepper(payload, 'video').toString('base64url');
  return `${payload}.${assinatura}`;
}

/** Devolve o conteúdo quando a assinatura confere, e `null` quando não. */
export function abrirTokenDeVideo(token: string): DadosDoTokenDeVideo | null {
  const [payload, assinatura] = token.split('.');
  if (!payload || !assinatura) return null;

  const esperada = hmacComPepper(payload, 'video');
  const recebida = Buffer.from(assinatura, 'base64url');
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;

  try {
    const bruto = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown;
    const d = bruto as DadosDoTokenDeVideo;
    if (typeof d?.v !== 'string' || typeof d?.c !== 'string' || typeof d?.e !== 'number') {
      return null;
    }
    return d;
  } catch {
    return null;
  }
}
