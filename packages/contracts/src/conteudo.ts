import { z } from 'zod';
import { canalAtendimento } from './enums';

/**
 * Conteúdo do app (§11): planos, vídeos privados, manual do assinante e links
 * externos.
 *
 * Uma decisão atravessa o arquivo inteiro: **nada aqui abre WebView com a sessão do
 * cliente**. Avaliação no Google e site da empresa saem no navegador do sistema. Uma
 * WebView que carrega o token do app e navega para fora é a porta mais barata para
 * roubar sessão que existe num app de provedor.
 */

// ------------------------------------------------------------------- planos

export const planoDaVitrine = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  /** Linha curta embaixo do nome, escrita no console ("Wi-Fi na casa toda com 3 roteadores"). */
  subtitulo: z.string().nullable(),
  descidaMbps: z.number().int().positive(),
  subidaMbps: z.number().int().positive(),
  mensalidadeCentavos: z.number().int().positive(),
  /** Frases curtas de venda. Vêm do banco, não ficam escritas na tela. */
  destaques: z.array(z.string()),
  /** O plano que este cliente já tem. A vitrine marca e não oferece de novo. */
  ehOMeu: z.boolean(),
  /** Mais rápido que o atual: a vitrine chama de upgrade, não de "troca". */
  ehUpgrade: z.boolean(),
});
export type PlanoDaVitrine = z.infer<typeof planoDaVitrine>;

export const vitrineDePlanos = z.object({
  planos: z.array(planoDaVitrine),
  meuPlano: z.string().nullable(),
  /** O canal que o botão abre. Sempre `vendas` — está aqui para a tela não chutar. */
  canalDoBotao: canalAtendimento,
  /** A página de planos do site, aberta no navegador do sistema. */
  urlDoSite: z.string().url(),
});
export type VitrineDePlanos = z.infer<typeof vitrineDePlanos>;

export const pedirContatoDeVendas = z.object({
  planoId: z.string().uuid(),
  /** Texto livre do cliente. Vira a primeira mensagem do chamado. */
  observacao: z.string().trim().max(500).optional(),
});
export type PedirContatoDeVendas = z.infer<typeof pedirContatoDeVendas>;

// ------------------------------------------------------------------- vídeos

export const categoriaVideo = z.enum(['suporte', 'fatura', 'seguranca']);
export type CategoriaVideo = z.infer<typeof categoriaVideo>;

export const videoDoApp = z.object({
  id: z.string().uuid(),
  titulo: z.string(),
  descricao: z.string().nullable(),
  categoria: categoriaVideo,
  duracaoSegundos: z.number().int().positive(),
  capaUrl: z.string().nullable(),
  /** `false` quando o contrato não está ativo — a tela mostra o porquê, não some. */
  liberado: z.boolean(),
  motivoDoBloqueio: z.string().nullable(),
});
export type VideoDoApp = z.infer<typeof videoDoApp>;

/**
 * O que o app recebe para tocar um vídeo.
 *
 * O token é curto de propósito: ele identifica cliente e instalação, e um link de HLS
 * que vale uma hora acaba num grupo de WhatsApp. Minutos bastam para começar a tocar,
 * e o player renova quando precisa.
 */
export const acessoAoVideo = z.object({
  videoId: z.string().uuid(),
  /** Playlist HLS, já com o token embutido. */
  url: z.string(),
  expiraEmSegundos: z.number().int().positive(),
  /** Marca d'água dinâmica: o id da instalação aparece por cima do vídeo (§11). */
  marcaDagua: z.string(),
});
export type AcessoAoVideo = z.infer<typeof acessoAoVideo>;

// ------------------------------------------------------------------- manual

export const categoriaManual = z.enum(['instalacao', 'wifi', 'fatura', 'conta']);
export type CategoriaManual = z.infer<typeof categoriaManual>;

export const artigoDoManual = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  titulo: z.string(),
  resumo: z.string(),
  categoria: categoriaManual,
  /** Só vem preenchido na leitura do artigo; a lista manda `null`. */
  corpoMd: z.string().nullable(),
  /** O voto deste cliente, quando já votou. */
  meuVoto: z.boolean().nullable(),
  uteis: z.number().int().nonnegative(),
  naoUteis: z.number().int().nonnegative(),
});
export type ArtigoDoManual = z.infer<typeof artigoDoManual>;

export const consultaDoManual = z.object({
  busca: z.string().trim().min(2).max(80).optional(),
  categoria: categoriaManual.optional(),
});
export type ConsultaDoManual = z.infer<typeof consultaDoManual>;

/** "Isto resolveu seu problema?" (§11). Alimenta a base da IA na sessão 6. */
export const votarNoArtigo = z.object({
  util: z.boolean(),
  /** Só pedido quando o voto é negativo — é onde mora o conteúdo que falta. */
  comentario: z.string().trim().max(400).optional(),
});
export type VotarNoArtigo = z.infer<typeof votarNoArtigo>;

// ----------------------------------------------------------- links externos

export const tipoLinkExterno = z.enum(['avaliacao_google', 'site', 'central']);
export type TipoLinkExterno = z.infer<typeof tipoLinkExterno>;

/**
 * Links que saem do app.
 *
 * `abrirNoNavegadorDoSistema` é sempre `true` e está explícito no contrato para que
 * a próxima tela não "resolva" abrindo numa WebView com a sessão dentro.
 */
export const linkExterno = z.object({
  tipo: tipoLinkExterno,
  rotulo: z.string(),
  url: z.string(),
  abrirNoNavegadorDoSistema: z.literal(true),
});
export type LinkExterno = z.infer<typeof linkExterno>;

export const linksDoApp = z.object({
  links: z.array(linkExterno),
  /**
   * O convite para avaliar no Google só aparece depois de atendimento resolvido com
   * CSAT positivo (§11). Pedir avaliação a quem acabou de ficar sem internet é como
   * se compra nota 1.
   */
  podePedirAvaliacao: z.boolean(),
  motivoSemAvaliacao: z.string().nullable(),
});
export type LinksDoApp = z.infer<typeof linksDoApp>;
