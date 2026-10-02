import { zodToJsonSchema } from 'zod-to-json-schema';
import type { ZodTypeAny } from 'zod';
import {
  pedirOtp,
  registrarPush,
  renovarSessao,
  respostaPedirOtp,
  senhaDoAppTrocada,
  sessao,
  trocarSenhaDoApp,
  verificarOtp,
} from './auth';
import { abrirChamado, chamado, consultaChamados, fecharChamado, itemDaFila } from './tickets';
import {
  comandoWs,
  consultaMensagens,
  enviarMensagem,
  envelopeDeEvento,
  eventoWs,
  marcarComoLidas,
  mensagem,
  midiaDaMensagem,
} from './mensagens';
import { confirmarUpload, midiaConfirmada, pedirUpload, uploadAutorizado } from './midia';
import { erroApi } from './erros';
import { estadoDependencia, respostaSaude } from './saude';
import {
  apurarSorteio,
  bilhete,
  comprometerSorteio,
  ganhadorAnterior,
  provaDoSorteio,
  sorteioDetalhado,
  sorteioNaHome,
  sorteioNoConsole,
  verificacaoDeSorteio,
} from './sorteio';
import {
  consultaDoClube,
  cupom,
  cupomNoParceiro,
  darBaixaNoCupom,
  loginParceiro,
  ofertaDoClube,
  ofertaDoParceiro,
  painelDoParceiro,
  resgatarCupom,
  sessaoDeParceiro,
} from './clube';
import {
  converterIndicacao,
  indicacao,
  painelDeIndicacao,
  registrarIndicacao,
} from './indicacao';
import {
  acessoAoVideo,
  artigoDoManual,
  consultaDoManual,
  linkExterno,
  linksDoApp,
  pedirContatoDeVendas,
  planoDaVitrine,
  videoDoApp,
  vitrineDePlanos,
  votarNoArtigo,
} from './conteudo';
import { documentoRevelado, linhaDoTempoDeAuditoria, loginAtendente, revelarDocumento, sessaoDeAtendente } from './atendente';
import {
  acaoNoAparelho,
  contratoDoCliente,
  liberacaoConcedida,
  pedirLiberacao,
  pedirReboot,
  saldoDeLiberacao,
  statusDoAparelho,
  trocarSenhaDoWifi,
  wifiAtual,
  redeWifi,
} from './autoatendimento';
import { fatura, linkDoBoleto, listaDeFaturas, pixDaFatura, situacaoDaFatura } from './financeiro';
import { conexaoDoAparelho, diagnosticoDoAparelho, origemDaConexao, pingDeVelocidade, uploadDeVelocidade } from './velocidade';
import { painelDeServicos, statusDeServico } from './servicos';
import { campanhaDoApp } from './administracao';
/**
 * Registro dos contratos, por nome.
 *
 * Fonte unica dos tipos que cruzam a fronteira: daqui saem o JSON Schema que alimenta
 * o OpenAPI da API e as classes Dart do app. Escrever o modelo dos dois lados a mao e
 * como eles divergem — o backend renomeia um campo, o app continua compilando, e o
 * erro so aparece no aparelho de alguem.
 */
export const REGISTRO_DE_CONTRATOS = {
  ErroApi: erroApi,
  RespostaSaude: respostaSaude,
  EstadoDependencia: estadoDependencia,
  PedirOtp: pedirOtp,
  RespostaPedirOtp: respostaPedirOtp,
  VerificarOtp: verificarOtp,
  RenovarSessao: renovarSessao,
  RegistrarPush: registrarPush,
  Sessao: sessao,
  TrocarSenhaDoApp: trocarSenhaDoApp,
  SenhaDoAppTrocada: senhaDoAppTrocada,
  AbrirChamado: abrirChamado,
  Chamado: chamado,
  ItemDaFila: itemDaFila,
  FecharChamado: fecharChamado,
  ConsultaChamados: consultaChamados,
  EnviarMensagem: enviarMensagem,
  Mensagem: mensagem,
  MidiaDaMensagem: midiaDaMensagem,
  ConsultaMensagens: consultaMensagens,
  MarcarComoLidas: marcarComoLidas,
  EventoWs: eventoWs,
  ComandoWs: comandoWs,
  EnvelopeDeEvento: envelopeDeEvento,
  PedirUpload: pedirUpload,
  UploadAutorizado: uploadAutorizado,
  ConfirmarUpload: confirmarUpload,
  MidiaConfirmada: midiaConfirmada,

  SorteioNaHome: sorteioNaHome,
  Bilhete: bilhete,
  GanhadorAnterior: ganhadorAnterior,
  SorteioDetalhado: sorteioDetalhado,
  ProvaDoSorteio: provaDoSorteio,
  VerificacaoDeSorteio: verificacaoDeSorteio,
  ComprometerSorteio: comprometerSorteio,
  ApurarSorteio: apurarSorteio,
  SorteioNoConsole: sorteioNoConsole,

  OfertaDoClube: ofertaDoClube,
  Cupom: cupom,
  ConsultaDoClube: consultaDoClube,
  ResgatarCupom: resgatarCupom,
  LoginParceiro: loginParceiro,
  SessaoDeParceiro: sessaoDeParceiro,
  CupomNoParceiro: cupomNoParceiro,
  OfertaDoParceiro: ofertaDoParceiro,
  PainelDoParceiro: painelDoParceiro,
  DarBaixaNoCupom: darBaixaNoCupom,

  Indicacao: indicacao,
  PainelDeIndicacao: painelDeIndicacao,
  RegistrarIndicacao: registrarIndicacao,
  ConverterIndicacao: converterIndicacao,

  PlanoDaVitrine: planoDaVitrine,
  VitrineDePlanos: vitrineDePlanos,
  PedirContatoDeVendas: pedirContatoDeVendas,
  VideoDoApp: videoDoApp,
  AcessoAoVideo: acessoAoVideo,
  ArtigoDoManual: artigoDoManual,
  ConsultaDoManual: consultaDoManual,
  VotarNoArtigo: votarNoArtigo,
  LinkExterno: linkExterno,
  LinksDoApp: linksDoApp,

  LoginAtendente: loginAtendente,
  SessaoDeAtendente: sessaoDeAtendente,
  RevelarDocumento: revelarDocumento,
  DocumentoRevelado: documentoRevelado,
  LinhaDoTempoDeAuditoria: linhaDoTempoDeAuditoria,

  ContratoDoCliente: contratoDoCliente,
  StatusDoAparelho: statusDoAparelho,
  PedirReboot: pedirReboot,
  TrocarSenhaDoWifi: trocarSenhaDoWifi,
  RedeWifi: redeWifi,
  SituacaoDaFatura: situacaoDaFatura,
  Fatura: fatura,
  ListaDeFaturas: listaDeFaturas,
  LinkDoBoleto: linkDoBoleto,
  PixDaFatura: pixDaFatura,
  WifiAtual: wifiAtual,
  AcaoNoAparelho: acaoNoAparelho,
  SaldoDeLiberacao: saldoDeLiberacao,
  PedirLiberacao: pedirLiberacao,
  LiberacaoConcedida: liberacaoConcedida,

  PingDeVelocidade: pingDeVelocidade,
  OrigemDaConexao: origemDaConexao,
  UploadDeVelocidade: uploadDeVelocidade,
  DiagnosticoDoAparelho: diagnosticoDoAparelho,
  ConexaoDoAparelho: conexaoDoAparelho,

  StatusDeServico: statusDeServico,
  PainelDeServicos: painelDeServicos,

  CampanhaDoApp: campanhaDoApp,
} as const;
export type NomeDeContrato = keyof typeof REGISTRO_DE_CONTRATOS;
/**
 * A assinatura generica de `zodToJsonSchema` tenta inferir a forma exata de cada
 * schema, e os nossos (uniao discriminada, transform, refine) estouram o limite de
 * profundidade do TypeScript. Esta visao apaga o generico: na saida so interessa
 * JSON, que tem sempre a mesma forma.
 */
const paraJsonSchema = zodToJsonSchema as unknown as (
  schema: ZodTypeAny,
  opcoes: { name: string; $refStrategy: string; basePath: string[]; target: string },
) => { definitions?: Record<string, unknown> };
/** JSON Schema de todos os contratos, com `$ref` para `#/components/schemas`. */
export function jsonSchemaDosContratos(): Record<string, unknown> {
  const saida: Record<string, unknown> = {};
  // A visao achatada existe pelo mesmo motivo: indexar o registro pela uniao das 24
  // chaves faria o TypeScript montar a uniao dos 24 tipos de schema.
  const registro = REGISTRO_DE_CONTRATOS as unknown as Record<string, ZodTypeAny>;
  for (const [nome, schema] of Object.entries(registro)) {
    const gerado = paraJsonSchema(schema, {
      name: nome,
      // 'none' e nao 'root': com $ref, a segunda ocorrencia de uma forma repetida vira
      // ponteiro para um caminho interno do proprio documento
      // (#/.../dependencias/properties/postgres). Quem consome precisa resolver o
      // caminho, e quem adivinha o nome pelo ultimo segmento gera uma classe 'postgres'.
      // Inline sempre; quem gera codigo deduplica pela forma.
      $refStrategy: 'none',
      basePath: ['#', 'components', 'schemas'],
      target: 'openApi3',
    });
    // Com `name`, a saida vem embrulhada em { definitions: { Nome: ... } };
    // o OpenAPI quer o schema direto.
    saida[nome] = gerado.definitions?.[nome] ?? gerado;
  }
  return saida;
}
