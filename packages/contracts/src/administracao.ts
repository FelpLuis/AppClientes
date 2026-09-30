import { z } from 'zod';
import { categoriaVideo } from './conteudo';
import { statusIndicacao, statusRecompensa } from './indicacao';

/**
 * Painel de administrador do app: vídeos, sorteios, indicações e clube de benefícios.
 *
 * Os valores de status seguem os CHECK do banco (migrations 005 e 014) — escrever
 * outro aqui só trocaria o erro de validação por um erro de banco.
 */

// ------------------------------------------------------------------ planos

export const planoNoPainel = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  subtitulo: z.string().nullable(),
  descidaMbps: z.number().int().positive(),
  subidaMbps: z.number().int().positive(),
  mensalidadeCentavos: z.number().int().nonnegative(),
  destaques: z.array(z.string()),
  ordem: z.number().int(),
  /** Aparece na vitrine do app. Desligado: some da vitrine, contratos antigos seguem. */
  ativo: z.boolean(),
  /** Contratos que apontam para o plano — o console avisa antes de excluir. */
  contratos: z.number().int().nonnegative(),
  atualizadoEm: z.string().datetime(),
});
export type PlanoNoPainel = z.infer<typeof planoNoPainel>;

const campoDoPlano = {
  nome: z.string().trim().min(3, 'O nome precisa de pelo menos 3 letras.').max(60),
  subtitulo: z.string().trim().max(120).nullable().optional(),
  descidaMbps: z.number().int().min(1, 'Informe a velocidade de descida.').max(100_000),
  subidaMbps: z.number().int().min(1, 'Informe a velocidade de subida.').max(100_000),
  mensalidadeCentavos: z.number().int().min(0).max(10_000_00, 'Confira a mensalidade.'),
  destaques: z
    .array(z.string().trim().min(1).max(80, 'Cada destaque tem no máximo 80 letras.'))
    .max(8, 'No máximo 8 destaques.')
    .optional(),
  ordem: z.number().int().min(1).max(999).optional(),
};

export const criarPlano = z.object({ ...campoDoPlano, ativo: z.boolean().optional() });
export type CriarPlano = z.infer<typeof criarPlano>;

export const editarPlano = z.object({
  nome: campoDoPlano.nome.optional(),
  subtitulo: campoDoPlano.subtitulo,
  descidaMbps: campoDoPlano.descidaMbps.optional(),
  subidaMbps: campoDoPlano.subidaMbps.optional(),
  mensalidadeCentavos: campoDoPlano.mensalidadeCentavos.optional(),
  destaques: campoDoPlano.destaques,
  ordem: campoDoPlano.ordem,
  ativo: z.boolean().optional(),
});
export type EditarPlano = z.infer<typeof editarPlano>;

// ------------------------------------------------------------------ vídeos

export const videoNoPainel = z.object({
  id: z.string().uuid(),
  titulo: z.string(),
  descricao: z.string().nullable(),
  categoria: categoriaVideo,
  ordem: z.number().int(),
  duracaoSegundos: z.number().int().nonnegative(),
  /** O arquivo chegou ao armazenamento. Sem ele, o vídeo não pode ser publicado. */
  temArquivo: z.boolean(),
  temCapa: z.boolean(),
  publicado: z.boolean(),
  visualizacoes: z.number().int().nonnegative(),
  criadoEm: z.string().datetime(),
});
export type VideoNoPainel = z.infer<typeof videoNoPainel>;

const campoDoVideo = {
  titulo: z.string().trim().min(3, 'O título precisa de pelo menos 3 letras.').max(120),
  descricao: z.string().trim().max(600).nullable().optional(),
  categoria: categoriaVideo,
  ordem: z.number().int().min(1).max(999).optional(),
  duracaoSegundos: z.number().int().min(1).max(24 * 3600).optional(),
};

export const criarVideo = z.object(campoDoVideo);
export type CriarVideo = z.infer<typeof criarVideo>;

export const editarVideo = z.object({
  titulo: campoDoVideo.titulo.optional(),
  descricao: campoDoVideo.descricao,
  categoria: categoriaVideo.optional(),
  ordem: campoDoVideo.ordem,
  duracaoSegundos: campoDoVideo.duracaoSegundos,
  /** Publicar exige o arquivo no armazenamento; a API confere. */
  publicado: z.boolean().optional(),
});
export type EditarVideo = z.infer<typeof editarVideo>;

/**
 * Pedido de envio de arquivo. O navegador sobe o arquivo direto para o
 * armazenamento, pela URL assinada — o vídeo não passa pela API.
 */
export const pedirEnvioDeArquivo = z.object({
  tipo: z.enum(['video', 'capa']),
  /** `video/mp4` para o vídeo; `image/jpeg` ou `image/png` para a capa. */
  contentType: z.enum(['video/mp4', 'image/jpeg', 'image/png']),
  tamanhoBytes: z
    .number()
    .int()
    .positive()
    .max(2 * 1024 * 1024 * 1024, 'O arquivo passa de 2 GB.'),
});
export type PedirEnvioDeArquivo = z.infer<typeof pedirEnvioDeArquivo>;

export const envioDeArquivo = z.object({
  /** Faça um PUT do arquivo nesta URL, com o mesmo Content-Type. */
  url: z.string().url(),
  expiraEmSegundos: z.number().int().positive(),
});
export type EnvioDeArquivo = z.infer<typeof envioDeArquivo>;

// ---------------------------------------------------------------- sorteios

const dataHora = z.string().datetime({ offset: true });

export const criarSorteio = z.object({
  titulo: z.string().trim().min(3).max(120),
  premio: z.string().trim().min(3).max(200),
  regrasMd: z.string().trim().min(20, 'Escreva as regras do sorteio.').max(20_000),
  sorteioEm: dataHora,
  /** Quando os participantes começam a aparecer no app. */
  abreEm: dataHora.nullable().optional(),
  /** Número da autorização legal. Sem ele o sorteio só pode rodar como simulado. */
  numeroDaAutorizacao: z.string().trim().max(60).nullable().optional(),
  /** Valendo (com autorização) ou demonstração. */
  valendo: z.boolean(),
});
export type CriarSorteio = z.infer<typeof criarSorteio>;

export const editarSorteio = criarSorteio.partial();
export type EditarSorteio = z.infer<typeof editarSorteio>;

// --------------------------------------------------------------- indicações

export const indicacaoNoPainel = z.object({
  id: z.string().uuid(),
  codigo: z.string(),
  /** Quem indicou: nome do cliente (sem documento). */
  indicador: z.string(),
  status: statusIndicacao,
  recompensa: statusRecompensa,
  recompensaCentavos: z.number().int().nonnegative(),
  motivoDaRecusa: z.string().nullable(),
  criadaEm: z.string().datetime(),
  convertidaEm: z.string().datetime().nullable(),
  creditadaEm: z.string().datetime().nullable(),
});
export type IndicacaoNoPainel = z.infer<typeof indicacaoNoPainel>;

export const recusarIndicacao = z.object({
  motivo: z.string().trim().min(5, 'Diga o motivo — ele aparece para o cliente.').max(300),
});
export type RecusarIndicacao = z.infer<typeof recusarIndicacao>;

export const creditarIndicacao = z.object({
  /** Onde o crédito foi lançado no IXC (número do lançamento), para conferência. */
  referenciaNoIxc: z.string().trim().min(1).max(60),
});
export type CreditarIndicacao = z.infer<typeof creditarIndicacao>;

// ------------------------------------------------------------------- clube

export const statusParceiro = z.enum(['pendente', 'ativo', 'suspenso', 'encerrado']);
export const statusOferta = z.enum(['rascunho', 'publicada', 'pausada', 'encerrada']);
export const tipoDeDesconto = z.enum(['percentual', 'reais', 'brinde']);

export const parceiroNoPainel = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  categoria: z.string(),
  site: z.string().nullable(),
  status: statusParceiro,
  /** CNPJ mascarado — o completo não sai do banco pelo painel. */
  cnpjMascarado: z.string(),
  usuarios: z.array(
    z.object({ id: z.string().uuid(), email: z.string(), nome: z.string(), ativo: z.boolean() }),
  ),
  ofertasPublicadas: z.number().int().nonnegative(),
});
export type ParceiroNoPainel = z.infer<typeof parceiroNoPainel>;

export const criarParceiro = z.object({
  nome: z.string().trim().min(2).max(120),
  cnpj: z.string().regex(/^\d{14}$/, 'CNPJ com 14 números, sem pontos.'),
  categoria: z.string().trim().min(2).max(40),
  site: z.string().url().nullable().optional(),
});
export type CriarParceiro = z.infer<typeof criarParceiro>;

export const editarParceiro = z.object({
  nome: z.string().trim().min(2).max(120).optional(),
  categoria: z.string().trim().min(2).max(40).optional(),
  site: z.string().url().nullable().optional(),
  status: statusParceiro.optional(),
});
export type EditarParceiro = z.infer<typeof editarParceiro>;

export const criarUsuarioDoParceiro = z.object({
  nome: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  senha: z.string().min(10, 'A senha do parceiro precisa de pelo menos 10 caracteres.').max(200),
});
export type CriarUsuarioDoParceiro = z.infer<typeof criarUsuarioDoParceiro>;

export const ofertaNoPainel = z.object({
  id: z.string().uuid(),
  parceiroId: z.string().uuid(),
  parceiro: z.string(),
  titulo: z.string(),
  regrasMd: z.string(),
  tipoDeDesconto: tipoDeDesconto,
  valorDoDesconto: z.number().int().nonnegative(),
  limiteTotal: z.number().int().positive().nullable(),
  limitePorCliente: z.number().int().positive(),
  emitidos: z.number().int().nonnegative(),
  usados: z.number().int().nonnegative(),
  comecaEm: z.string().datetime(),
  terminaEm: z.string().datetime(),
  status: statusOferta,
});
export type OfertaNoPainel = z.infer<typeof ofertaNoPainel>;

const camposDaOferta = {
  parceiroId: z.string().uuid(),
  titulo: z.string().trim().min(3).max(120),
  regrasMd: z.string().trim().min(5).max(5000),
  tipoDeDesconto: tipoDeDesconto,
  /** Percentual: 1 a 100. Reais: em centavos. Brinde: 0. */
  valorDoDesconto: z.number().int().min(0),
  limiteTotal: z.number().int().positive().nullable().optional(),
  limitePorCliente: z.number().int().positive().max(100).optional(),
  comecaEm: dataHora,
  terminaEm: dataHora,
};

export const criarOferta = z
  .object(camposDaOferta)
  .refine((o) => o.tipoDeDesconto !== 'percentual' || (o.valorDoDesconto >= 1 && o.valorDoDesconto <= 100), {
    path: ['valorDoDesconto'],
    message: 'Percentual entre 1 e 100.',
  })
  .refine((o) => new Date(o.terminaEm) > new Date(o.comecaEm), {
    path: ['terminaEm'],
    message: 'O fim precisa ser depois do começo.',
  });
export type CriarOferta = z.infer<typeof criarOferta>;

export const editarOferta = z.object({
  titulo: camposDaOferta.titulo.optional(),
  regrasMd: camposDaOferta.regrasMd.optional(),
  valorDoDesconto: camposDaOferta.valorDoDesconto.optional(),
  limiteTotal: camposDaOferta.limiteTotal,
  limitePorCliente: camposDaOferta.limitePorCliente,
  comecaEm: dataHora.optional(),
  terminaEm: dataHora.optional(),
  status: statusOferta.optional(),
});
export type EditarOferta = z.infer<typeof editarOferta>;

// ---------------------------------------------------------------- campanhas

/**
 * Campanhas da home do app: o cartão "Campanhas ativas".
 *
 * Cada campanha é uma IMAGEM pronta, enviada pelo painel — a arte vem do marketing e
 * o app só mostra. O título não aparece por cima da arte: ele é o texto alternativo
 * (leitor de tela) e o nome da campanha no painel.
 */
export const tipoDeCampanha = z.enum(['sorteio', 'marketing', 'manutencao']);
export type TipoDeCampanha = z.infer<typeof tipoDeCampanha>;

/** O que o toque na imagem faz no app. `link` abre no navegador do sistema. */
export const acaoDaCampanha = z.enum(['nenhuma', 'sorteio', 'clube', 'link']);
export type AcaoDaCampanha = z.infer<typeof acaoDaCampanha>;

/** Situação calculada: o painel mostra, ninguém grava. */
export const situacaoDaCampanha = z.enum(['rascunho', 'agendada', 'no_ar', 'encerrada']);
export type SituacaoDaCampanha = z.infer<typeof situacaoDaCampanha>;

export const campanhaNoPainel = z.object({
  id: z.string().uuid(),
  tipo: tipoDeCampanha,
  titulo: z.string(),
  subtitulo: z.string().nullable(),
  /** URL de leitura de curta duração, para a pré-visualização. */
  imagemUrl: z.string().nullable(),
  acao: acaoDaCampanha,
  link: z.string().nullable(),
  comecaEm: z.string().datetime(),
  terminaEm: z.string().datetime().nullable(),
  ordem: z.number().int(),
  publicada: z.boolean(),
  situacao: situacaoDaCampanha,
  /** Quando o aviso saiu na aba de notificações dos celulares. Nulo = ainda não saiu. */
  avisadaEm: z.string().datetime().nullable(),
  criadaEm: z.string().datetime(),
});
export type CampanhaNoPainel = z.infer<typeof campanhaNoPainel>;

const linkHttps = z
  .string()
  .trim()
  .url('Link inválido.')
  .max(500)
  .refine((u) => u.startsWith('https://'), 'O link precisa começar com https://.');

const camposDaCampanha = {
  tipo: tipoDeCampanha,
  titulo: z.string().trim().min(3, 'O título precisa de pelo menos 3 letras.').max(120),
  subtitulo: z.string().trim().max(200).nullable().optional(),
  acao: acaoDaCampanha.optional(),
  link: linkHttps.nullable().optional(),
  comecaEm: dataHora.optional(),
  terminaEm: dataHora.nullable().optional(),
  ordem: z.number().int().min(1).max(999).optional(),
};

export const criarCampanha = z
  .object(camposDaCampanha)
  .refine((c) => c.acao !== 'link' || !!c.link, {
    path: ['link'],
    message: 'Informe o link que a imagem abre.',
  })
  .refine((c) => !c.terminaEm || !c.comecaEm || new Date(c.terminaEm) > new Date(c.comecaEm), {
    path: ['terminaEm'],
    message: 'O fim precisa ser depois do começo.',
  });
export type CriarCampanha = z.infer<typeof criarCampanha>;

export const editarCampanha = z.object({
  tipo: tipoDeCampanha.optional(),
  titulo: camposDaCampanha.titulo.optional(),
  subtitulo: camposDaCampanha.subtitulo,
  acao: acaoDaCampanha.optional(),
  link: camposDaCampanha.link,
  comecaEm: dataHora.optional(),
  terminaEm: dataHora.nullable().optional(),
  ordem: camposDaCampanha.ordem,
  /** Publicar exige a imagem no armazenamento; a API confere. */
  publicada: z.boolean().optional(),
});
export type EditarCampanha = z.infer<typeof editarCampanha>;

/** Imagem da campanha: JPG, PNG ou WebP, até 5 MB. Sobe direto para o armazenamento. */
export const pedirEnvioDeImagem = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  tamanhoBytes: z
    .number()
    .int()
    .positive()
    .max(5 * 1024 * 1024, 'A imagem passa de 5 MB. Exporte em JPG ou WebP.'),
});
export type PedirEnvioDeImagem = z.infer<typeof pedirEnvioDeImagem>;

/** O que o app recebe: só campanhas publicadas e dentro do período. */
export const campanhaDoApp = z.object({
  id: z.string().uuid(),
  tipo: tipoDeCampanha,
  titulo: z.string(),
  subtitulo: z.string().nullable(),
  imagemUrl: z.string(),
  acao: acaoDaCampanha,
  link: z.string().nullable(),
  terminaEm: z.string().datetime().nullable(),
});
export type CampanhaDoApp = z.infer<typeof campanhaDoApp>;
