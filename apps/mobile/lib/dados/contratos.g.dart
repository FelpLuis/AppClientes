// GERADO POR scripts/gerar-modelos-dart.ts — NAO EDITE A MAO.
//
// Fonte: packages/contracts (schemas Zod). Para mudar um campo, mude o contrato e
// rode `pnpm gerar:modelos`. Editar aqui e como as duas pontas divergem.
//
// ignore_for_file: unnecessary_cast, prefer_const_constructors
// ignore_for_file: prefer_null_aware_operators, use_null_aware_elements

enum AcaoDeAparelho {
  reboot('reboot'),
  wifiPassword('wifi_password'),
  wifiSsid('wifi_ssid'),
  diagnostico('diagnostico');

  const AcaoDeAparelho(this.valor);
  final String valor;

  static AcaoDeAparelho deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum ArtigoDoManualCategoria {
  instalacao('instalacao'),
  wifi('wifi'),
  fatura('fatura'),
  conta('conta');

  const ArtigoDoManualCategoria(this.valor);
  final String valor;

  static ArtigoDoManualCategoria deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum BilheteOrigem {
  contrato('contrato'),
  indicacao('indicacao');

  const BilheteOrigem(this.valor);
  final String valor;

  static BilheteOrigem deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum CampanhaDoAppAcao {
  nenhuma('nenhuma'),
  sorteio('sorteio'),
  clube('clube'),
  link('link');

  const CampanhaDoAppAcao(this.valor);
  final String valor;

  static CampanhaDoAppAcao deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum CampanhaDoAppTipo {
  sorteio('sorteio'),
  marketing('marketing'),
  manutencao('manutencao');

  const CampanhaDoAppTipo(this.valor);
  final String valor;

  static CampanhaDoAppTipo deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum Canal {
  vendas('vendas'),
  indicacoes('indicacoes'),
  suporte('suporte'),
  financeiro('financeiro'),
  sac('sac'),
  cancelamento('cancelamento');

  const Canal(this.valor);
  final String valor;

  static Canal deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum ConexaoDoAparelhoConexao {
  wifi('wifi'),
  movel('movel'),
  cabo('cabo'),
  semConexao('sem_conexao'),
  desconhecida('desconhecida');

  const ConexaoDoAparelhoConexao(this.valor);
  final String valor;

  static ConexaoDoAparelhoConexao deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum ConsultaDoClubeCategoria {
  alimentacao('alimentacao'),
  saude('saude'),
  pet('pet'),
  academia('academia'),
  otica('otica'),
  beleza('beleza'),
  construcao('construcao'),
  hortifruti('hortifruti');

  const ConsultaDoClubeCategoria(this.valor);
  final String valor;

  static ConsultaDoClubeCategoria deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum ConsultaDoManualCategoria {
  instalacao('instalacao'),
  wifi('wifi'),
  fatura('fatura'),
  conta('conta');

  const ConsultaDoManualCategoria(this.valor);
  final String valor;

  static ConsultaDoManualCategoria deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum CupomCategoria {
  alimentacao('alimentacao'),
  saude('saude'),
  pet('pet'),
  academia('academia'),
  otica('otica'),
  beleza('beleza'),
  construcao('construcao'),
  hortifruti('hortifruti');

  const CupomCategoria(this.valor);
  final String valor;

  static CupomCategoria deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum DiagnosticoDoAparelhoConexao {
  wifi('wifi'),
  movel('movel'),
  cabo('cabo'),
  semConexao('sem_conexao'),
  desconhecida('desconhecida');

  const DiagnosticoDoAparelhoConexao(this.valor);
  final String valor;

  static DiagnosticoDoAparelhoConexao deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum FaturaSituacao {
  aberta('aberta'),
  vencida('vencida'),
  paga('paga');

  const FaturaSituacao(this.valor);
  final String valor;

  static FaturaSituacao deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum IndicacaoStatus {
  enviado('enviado'),
  cadastrado('cadastrado'),
  convertido('convertido'),
  expirado('expirado'),
  recusado('recusado');

  const IndicacaoStatus(this.valor);
  final String valor;

  static IndicacaoStatus deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum IndicacaoStatusRecompensa {
  pendente('pendente'),
  aprovado('aprovado'),
  creditado('creditado'),
  negado('negado');

  const IndicacaoStatusRecompensa(this.valor);
  final String valor;

  static IndicacaoStatusRecompensa deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum LinhaDoTempoDeAuditoriaEventosItemAutorTipo {
  customer('customer'),
  staff('staff'),
  partner('partner'),
  ai('ai'),
  system('system');

  const LinhaDoTempoDeAuditoriaEventosItemAutorTipo(this.valor);
  final String valor;

  static LinhaDoTempoDeAuditoriaEventosItemAutorTipo deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum LinkExternoTipo {
  avaliacaoGoogle('avaliacao_google'),
  site('site'),
  central('central');

  const LinkExternoTipo(this.valor);
  final String valor;

  static LinkExternoTipo deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum OfertaDoClubeCategoria {
  alimentacao('alimentacao'),
  saude('saude'),
  pet('pet'),
  academia('academia'),
  otica('otica'),
  beleza('beleza'),
  construcao('construcao'),
  hortifruti('hortifruti');

  const OfertaDoClubeCategoria(this.valor);
  final String valor;

  static OfertaDoClubeCategoria deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum OfertaDoClubeImpedimento {
  cotaEsgotada('cota_esgotada'),
  jaResgatou('ja_resgatou'),
  ofertaEncerrada('oferta_encerrada'),
  contratoInativo('contrato_inativo');

  const OfertaDoClubeImpedimento(this.valor);
  final String valor;

  static OfertaDoClubeImpedimento deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum OfertaDoClubeTipoDesconto {
  percentual('percentual'),
  reais('reais'),
  brinde('brinde');

  const OfertaDoClubeTipoDesconto(this.valor);
  final String valor;

  static OfertaDoClubeTipoDesconto deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum OfertaDoParceiroStatus {
  rascunho('rascunho'),
  publicada('publicada'),
  pausada('pausada'),
  encerrada('encerrada');

  const OfertaDoParceiroStatus(this.valor);
  final String valor;

  static OfertaDoParceiroStatus deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum PainelDoParceiroCategoria {
  alimentacao('alimentacao'),
  saude('saude'),
  pet('pet'),
  academia('academia'),
  otica('otica'),
  beleza('beleza'),
  construcao('construcao'),
  hortifruti('hortifruti');

  const PainelDoParceiroCategoria(this.valor);
  final String valor;

  static PainelDoParceiroCategoria deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum PedirUploadMime {
  imageJpeg('image/jpeg'),
  imagePng('image/png'),
  imageWebp('image/webp'),
  imageHeic('image/heic'),
  videoMp4('video/mp4'),
  videoQuicktime('video/quicktime'),
  audioMpeg('audio/mpeg'),
  audioMp4('audio/mp4'),
  audioOgg('audio/ogg'),
  audioWebm('audio/webm'),
  applicationPdf('application/pdf');

  const PedirUploadMime(this.valor);
  final String valor;

  static PedirUploadMime deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum Plataforma {
  android('android'),
  ios('ios'),
  web('web');

  const Plataforma(this.valor);
  final String valor;

  static Plataforma deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum Remetente {
  customer('customer'),
  staff('staff'),
  ai('ai'),
  system('system');

  const Remetente(this.valor);
  final String valor;

  static Remetente deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum SorteioDetalhadoStatus {
  rascunho('rascunho'),
  comprometido('comprometido'),
  aberto('aberto'),
  sorteado('sorteado'),
  cancelado('cancelado');

  const SorteioDetalhadoStatus(this.valor);
  final String valor;

  static SorteioDetalhadoStatus deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum SorteioNoConsoleProximoPasso {
  comprometer('comprometer'),
  fechar('fechar'),
  apurar('apurar'),
  revelar('revelar'),
  concluido('concluido');

  const SorteioNoConsoleProximoPasso(this.valor);
  final String valor;

  static SorteioNoConsoleProximoPasso deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum SorteioNoConsoleStatus {
  rascunho('rascunho'),
  comprometido('comprometido'),
  aberto('aberto'),
  sorteado('sorteado'),
  cancelado('cancelado');

  const SorteioNoConsoleStatus(this.valor);
  final String valor;

  static SorteioNoConsoleStatus deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum StatusChamado {
  aberto('aberto'),
  emAtendimento('em_atendimento'),
  aguardandoCliente('aguardando_cliente'),
  fechado('fechado');

  const StatusChamado(this.valor);
  final String valor;

  static StatusChamado deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum StatusContrato {
  ativo('ativo'),
  bloqueado('bloqueado'),
  suspenso('suspenso'),
  cancelado('cancelado');

  const StatusContrato(this.valor);
  final String valor;

  static StatusContrato deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum StatusDaAcao {
  queued('queued'),
  running('running'),
  done('done'),
  failed('failed'),
  timeout('timeout');

  const StatusDaAcao(this.valor);
  final String valor;

  static StatusDaAcao deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum StatusDeServicoFonte {
  checagem('checagem'),
  oficial('oficial');

  const StatusDeServicoFonte(this.valor);
  final String valor;

  static StatusDeServicoFonte deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum StatusDeServicoSituacao {
  semDados('sem_dados'),
  online('online'),
  instavel('instavel'),
  fora('fora');

  const StatusDeServicoSituacao(this.valor);
  final String valor;

  static StatusDeServicoSituacao deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum StatusDoAparelhoSituacao {
  online('online'),
  semSinal('sem_sinal'),
  semEnergia('sem_energia'),
  offline('offline');

  const StatusDoAparelhoSituacao(this.valor);
  final String valor;

  static StatusDoAparelhoSituacao deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum StatusSaude {
  ok('ok'),
  degradado('degradado');

  const StatusSaude(this.valor);
  final String valor;

  static StatusSaude deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum SubtipoSac {
  elogio('elogio'),
  sugestao('sugestao'),
  insatisfacao('insatisfacao');

  const SubtipoSac(this.valor);
  final String valor;

  static SubtipoSac deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum TipoMensagem {
  texto('texto'),
  midia('midia'),
  sistema('sistema'),
  cartaoAcao('cartao_acao');

  const TipoMensagem(this.valor);
  final String valor;

  static TipoMensagem deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum VerificacaoDeSorteioStatus {
  rascunho('rascunho'),
  comprometido('comprometido'),
  aberto('aberto'),
  sorteado('sorteado'),
  cancelado('cancelado');

  const VerificacaoDeSorteioStatus(this.valor);
  final String valor;

  static VerificacaoDeSorteioStatus deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

enum VideoDoAppCategoria {
  suporte('suporte'),
  fatura('fatura'),
  seguranca('seguranca');

  const VideoDoAppCategoria(this.valor);
  final String valor;

  static VideoDoAppCategoria deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}

class AbrirChamado {
  const AbrirChamado({
    required this.canal,
    this.assunto,
    this.subtipo,
    this.motivoCancelamento,
    this.contratoId,
    this.primeiraMensagem,
  });

  final Canal canal;
  final String? assunto;
  final SubtipoSac? subtipo;
  final String? motivoCancelamento;
  final String? contratoId;
  final String? primeiraMensagem;

  factory AbrirChamado.deJson(Map<String, dynamic> json) => AbrirChamado(
        canal: Canal.deJson(json['canal'] as String),
        assunto: json['assunto'] == null ? null : json['assunto'] as String,
        subtipo: json['subtipo'] == null ? null : SubtipoSac.deJson(json['subtipo'] as String),
        motivoCancelamento: json['motivoCancelamento'] == null ? null : json['motivoCancelamento'] as String,
        contratoId: json['contratoId'] == null ? null : json['contratoId'] as String,
        primeiraMensagem: json['primeiraMensagem'] == null ? null : json['primeiraMensagem'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'canal': canal.paraJson(),
        'assunto': assunto == null ? null : assunto!,
        'subtipo': subtipo == null ? null : subtipo!.paraJson(),
        'motivoCancelamento': motivoCancelamento == null ? null : motivoCancelamento!,
        'contratoId': contratoId == null ? null : contratoId!,
        'primeiraMensagem': primeiraMensagem == null ? null : primeiraMensagem!,
      };

  AbrirChamado copiarCom({
    Canal? canal,
    String? assunto,
    SubtipoSac? subtipo,
    String? motivoCancelamento,
    String? contratoId,
    String? primeiraMensagem,
  }) =>
      AbrirChamado(
        canal: canal ?? this.canal,
        assunto: assunto ?? this.assunto,
        subtipo: subtipo ?? this.subtipo,
        motivoCancelamento: motivoCancelamento ?? this.motivoCancelamento,
        contratoId: contratoId ?? this.contratoId,
        primeiraMensagem: primeiraMensagem ?? this.primeiraMensagem,
      );
}

class AcaoNoAparelho {
  const AcaoNoAparelho({
    required this.id,
    required this.acao,
    required this.status,
    required this.descricao,
    required this.pedidoEm,
    this.concluidoEm,
    this.erro,
  });

  final String id;
  final AcaoDeAparelho acao;
  final StatusDaAcao status;
  final String descricao;
  final DateTime pedidoEm;
  final DateTime? concluidoEm;
  final String? erro;

  factory AcaoNoAparelho.deJson(Map<String, dynamic> json) => AcaoNoAparelho(
        id: json['id'] as String,
        acao: AcaoDeAparelho.deJson(json['acao'] as String),
        status: StatusDaAcao.deJson(json['status'] as String),
        descricao: json['descricao'] as String,
        pedidoEm: DateTime.parse(json['pedidoEm'] as String),
        concluidoEm: json['concluidoEm'] == null ? null : DateTime.parse(json['concluidoEm'] as String),
        erro: json['erro'] == null ? null : json['erro'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'acao': acao.paraJson(),
        'status': status.paraJson(),
        'descricao': descricao,
        'pedidoEm': pedidoEm.toIso8601String(),
        'concluidoEm': concluidoEm == null ? null : concluidoEm!.toIso8601String(),
        'erro': erro == null ? null : erro!,
      };

  AcaoNoAparelho copiarCom({
    String? id,
    AcaoDeAparelho? acao,
    StatusDaAcao? status,
    String? descricao,
    DateTime? pedidoEm,
    DateTime? concluidoEm,
    String? erro,
  }) =>
      AcaoNoAparelho(
        id: id ?? this.id,
        acao: acao ?? this.acao,
        status: status ?? this.status,
        descricao: descricao ?? this.descricao,
        pedidoEm: pedidoEm ?? this.pedidoEm,
        concluidoEm: concluidoEm ?? this.concluidoEm,
        erro: erro ?? this.erro,
      );
}

class AcessoAoVideo {
  const AcessoAoVideo({
    required this.videoId,
    required this.url,
    required this.expiraEmSegundos,
    required this.marcaDagua,
  });

  final String videoId;
  final String url;
  final int expiraEmSegundos;
  final String marcaDagua;

  factory AcessoAoVideo.deJson(Map<String, dynamic> json) => AcessoAoVideo(
        videoId: json['videoId'] as String,
        url: json['url'] as String,
        expiraEmSegundos: (json['expiraEmSegundos'] as num).toInt(),
        marcaDagua: json['marcaDagua'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'videoId': videoId,
        'url': url,
        'expiraEmSegundos': expiraEmSegundos,
        'marcaDagua': marcaDagua,
      };

  AcessoAoVideo copiarCom({
    String? videoId,
    String? url,
    int? expiraEmSegundos,
    String? marcaDagua,
  }) =>
      AcessoAoVideo(
        videoId: videoId ?? this.videoId,
        url: url ?? this.url,
        expiraEmSegundos: expiraEmSegundos ?? this.expiraEmSegundos,
        marcaDagua: marcaDagua ?? this.marcaDagua,
      );
}

class ApurarSorteio {
  const ApurarSorteio({
    required this.entropia,
    required this.confirmado,
  });

  final String entropia;
  final bool confirmado;

  factory ApurarSorteio.deJson(Map<String, dynamic> json) => ApurarSorteio(
        entropia: json['entropia'] as String,
        confirmado: json['confirmado'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'entropia': entropia,
        'confirmado': confirmado,
      };

  ApurarSorteio copiarCom({
    String? entropia,
    bool? confirmado,
  }) =>
      ApurarSorteio(
        entropia: entropia ?? this.entropia,
        confirmado: confirmado ?? this.confirmado,
      );
}

class ArtigoDoManual {
  const ArtigoDoManual({
    required this.id,
    required this.slug,
    required this.titulo,
    required this.resumo,
    required this.categoria,
    this.corpoMd,
    this.meuVoto,
    required this.uteis,
    required this.naoUteis,
  });

  final String id;
  final String slug;
  final String titulo;
  final String resumo;
  final ArtigoDoManualCategoria categoria;
  final String? corpoMd;
  final bool? meuVoto;
  final int uteis;
  final int naoUteis;

  factory ArtigoDoManual.deJson(Map<String, dynamic> json) => ArtigoDoManual(
        id: json['id'] as String,
        slug: json['slug'] as String,
        titulo: json['titulo'] as String,
        resumo: json['resumo'] as String,
        categoria: ArtigoDoManualCategoria.deJson(json['categoria'] as String),
        corpoMd: json['corpoMd'] == null ? null : json['corpoMd'] as String,
        meuVoto: json['meuVoto'] == null ? null : json['meuVoto'] as bool,
        uteis: (json['uteis'] as num).toInt(),
        naoUteis: (json['naoUteis'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'slug': slug,
        'titulo': titulo,
        'resumo': resumo,
        'categoria': categoria.paraJson(),
        'corpoMd': corpoMd == null ? null : corpoMd!,
        'meuVoto': meuVoto == null ? null : meuVoto!,
        'uteis': uteis,
        'naoUteis': naoUteis,
      };

  ArtigoDoManual copiarCom({
    String? id,
    String? slug,
    String? titulo,
    String? resumo,
    ArtigoDoManualCategoria? categoria,
    String? corpoMd,
    bool? meuVoto,
    int? uteis,
    int? naoUteis,
  }) =>
      ArtigoDoManual(
        id: id ?? this.id,
        slug: slug ?? this.slug,
        titulo: titulo ?? this.titulo,
        resumo: resumo ?? this.resumo,
        categoria: categoria ?? this.categoria,
        corpoMd: corpoMd ?? this.corpoMd,
        meuVoto: meuVoto ?? this.meuVoto,
        uteis: uteis ?? this.uteis,
        naoUteis: naoUteis ?? this.naoUteis,
      );
}

class Bilhete {
  const Bilhete({
    required this.numero,
    required this.origem,
    required this.porQue,
  });

  final int numero;
  final BilheteOrigem origem;
  final String porQue;

  factory Bilhete.deJson(Map<String, dynamic> json) => Bilhete(
        numero: (json['numero'] as num).toInt(),
        origem: BilheteOrigem.deJson(json['origem'] as String),
        porQue: json['porQue'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'numero': numero,
        'origem': origem.paraJson(),
        'porQue': porQue,
      };

  Bilhete copiarCom({
    int? numero,
    BilheteOrigem? origem,
    String? porQue,
  }) =>
      Bilhete(
        numero: numero ?? this.numero,
        origem: origem ?? this.origem,
        porQue: porQue ?? this.porQue,
      );
}

class CampanhaDoApp {
  const CampanhaDoApp({
    required this.id,
    required this.tipo,
    required this.titulo,
    this.subtitulo,
    required this.imagemUrl,
    required this.acao,
    this.link,
    this.terminaEm,
  });

  final String id;
  final CampanhaDoAppTipo tipo;
  final String titulo;
  final String? subtitulo;
  final String imagemUrl;
  final CampanhaDoAppAcao acao;
  final String? link;
  final DateTime? terminaEm;

  factory CampanhaDoApp.deJson(Map<String, dynamic> json) => CampanhaDoApp(
        id: json['id'] as String,
        tipo: CampanhaDoAppTipo.deJson(json['tipo'] as String),
        titulo: json['titulo'] as String,
        subtitulo: json['subtitulo'] == null ? null : json['subtitulo'] as String,
        imagemUrl: json['imagemUrl'] as String,
        acao: CampanhaDoAppAcao.deJson(json['acao'] as String),
        link: json['link'] == null ? null : json['link'] as String,
        terminaEm: json['terminaEm'] == null ? null : DateTime.parse(json['terminaEm'] as String),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'tipo': tipo.paraJson(),
        'titulo': titulo,
        'subtitulo': subtitulo == null ? null : subtitulo!,
        'imagemUrl': imagemUrl,
        'acao': acao.paraJson(),
        'link': link == null ? null : link!,
        'terminaEm': terminaEm == null ? null : terminaEm!.toIso8601String(),
      };

  CampanhaDoApp copiarCom({
    String? id,
    CampanhaDoAppTipo? tipo,
    String? titulo,
    String? subtitulo,
    String? imagemUrl,
    CampanhaDoAppAcao? acao,
    String? link,
    DateTime? terminaEm,
  }) =>
      CampanhaDoApp(
        id: id ?? this.id,
        tipo: tipo ?? this.tipo,
        titulo: titulo ?? this.titulo,
        subtitulo: subtitulo ?? this.subtitulo,
        imagemUrl: imagemUrl ?? this.imagemUrl,
        acao: acao ?? this.acao,
        link: link ?? this.link,
        terminaEm: terminaEm ?? this.terminaEm,
      );
}

class Chamado {
  const Chamado({
    required this.id,
    required this.protocolo,
    required this.canal,
    this.subtipo,
    this.assunto,
    required this.status,
    required this.prioridade,
    required this.abertoEm,
    this.fechadoEm,
    this.slaVenceEm,
    required this.naoLidas,
    this.ultimaMensagem,
  });

  final String id;
  final String protocolo;
  final Canal canal;
  final String? subtipo;
  final String? assunto;
  final StatusChamado status;
  final int prioridade;
  final DateTime abertoEm;
  final DateTime? fechadoEm;
  final DateTime? slaVenceEm;
  final int naoLidas;
  final String? ultimaMensagem;

  factory Chamado.deJson(Map<String, dynamic> json) => Chamado(
        id: json['id'] as String,
        protocolo: json['protocolo'] as String,
        canal: Canal.deJson(json['canal'] as String),
        subtipo: json['subtipo'] == null ? null : json['subtipo'] as String,
        assunto: json['assunto'] == null ? null : json['assunto'] as String,
        status: StatusChamado.deJson(json['status'] as String),
        prioridade: (json['prioridade'] as num).toInt(),
        abertoEm: DateTime.parse(json['abertoEm'] as String),
        fechadoEm: json['fechadoEm'] == null ? null : DateTime.parse(json['fechadoEm'] as String),
        slaVenceEm: json['slaVenceEm'] == null ? null : DateTime.parse(json['slaVenceEm'] as String),
        naoLidas: (json['naoLidas'] as num).toInt(),
        ultimaMensagem: json['ultimaMensagem'] == null ? null : json['ultimaMensagem'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'protocolo': protocolo,
        'canal': canal.paraJson(),
        'subtipo': subtipo == null ? null : subtipo!,
        'assunto': assunto == null ? null : assunto!,
        'status': status.paraJson(),
        'prioridade': prioridade,
        'abertoEm': abertoEm.toIso8601String(),
        'fechadoEm': fechadoEm == null ? null : fechadoEm!.toIso8601String(),
        'slaVenceEm': slaVenceEm == null ? null : slaVenceEm!.toIso8601String(),
        'naoLidas': naoLidas,
        'ultimaMensagem': ultimaMensagem == null ? null : ultimaMensagem!,
      };

  Chamado copiarCom({
    String? id,
    String? protocolo,
    Canal? canal,
    String? subtipo,
    String? assunto,
    StatusChamado? status,
    int? prioridade,
    DateTime? abertoEm,
    DateTime? fechadoEm,
    DateTime? slaVenceEm,
    int? naoLidas,
    String? ultimaMensagem,
  }) =>
      Chamado(
        id: id ?? this.id,
        protocolo: protocolo ?? this.protocolo,
        canal: canal ?? this.canal,
        subtipo: subtipo ?? this.subtipo,
        assunto: assunto ?? this.assunto,
        status: status ?? this.status,
        prioridade: prioridade ?? this.prioridade,
        abertoEm: abertoEm ?? this.abertoEm,
        fechadoEm: fechadoEm ?? this.fechadoEm,
        slaVenceEm: slaVenceEm ?? this.slaVenceEm,
        naoLidas: naoLidas ?? this.naoLidas,
        ultimaMensagem: ultimaMensagem ?? this.ultimaMensagem,
      );
}

/// Uniao discriminada por `tipo`. Evento desconhecido vira [ComandoWsDesconhecido]
/// em vez de excecao: app antigo continua funcionando quando o servidor
/// acrescenta um tipo novo.
sealed class ComandoWs {
  const ComandoWs();

  Map<String, dynamic> paraJson();

  static ComandoWs deJson(Map<String, dynamic> json) {
    switch (json['tipo'] as String?) {
      case 'assinar':
        return ComandoWsAssinar.deJson(json);
      case 'desassinar':
        return ComandoWsDesassinar.deJson(json);
      case 'digitando':
        return ComandoWsDigitando.deJson(json);
      case 'ler':
        return ComandoWsLer.deJson(json);
      case 'ping':
        return ComandoWsPing.deJson(json);
      default:
        return ComandoWsDesconhecido(json['tipo'] as String? ?? 'sem-tipo');
    }
  }
}

class ComandoWsDesconhecido extends ComandoWs {
  const ComandoWsDesconhecido(this.tipo);
  final String tipo;

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{'tipo': tipo};
}

class ComandoWsAssinar extends ComandoWs {
  const ComandoWsAssinar({
    required this.tipo,
    required this.chamadoId,
  });

  final String tipo;
  final String chamadoId;

  factory ComandoWsAssinar.deJson(Map<String, dynamic> json) => ComandoWsAssinar(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
      };

  ComandoWsAssinar copiarCom({
    String? tipo,
    String? chamadoId,
  }) =>
      ComandoWsAssinar(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
      );
}

class ComandoWsDesassinar extends ComandoWs {
  const ComandoWsDesassinar({
    required this.tipo,
    required this.chamadoId,
  });

  final String tipo;
  final String chamadoId;

  factory ComandoWsDesassinar.deJson(Map<String, dynamic> json) => ComandoWsDesassinar(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
      };

  ComandoWsDesassinar copiarCom({
    String? tipo,
    String? chamadoId,
  }) =>
      ComandoWsDesassinar(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
      );
}

class ComandoWsDigitando extends ComandoWs {
  const ComandoWsDigitando({
    required this.tipo,
    required this.chamadoId,
    required this.ativo,
  });

  final String tipo;
  final String chamadoId;
  final bool ativo;

  factory ComandoWsDigitando.deJson(Map<String, dynamic> json) => ComandoWsDigitando(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        ativo: json['ativo'] as bool,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'ativo': ativo,
      };

  ComandoWsDigitando copiarCom({
    String? tipo,
    String? chamadoId,
    bool? ativo,
  }) =>
      ComandoWsDigitando(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        ativo: ativo ?? this.ativo,
      );
}

class ComandoWsLer extends ComandoWs {
  const ComandoWsLer({
    required this.tipo,
    required this.chamadoId,
    required this.mensagemIds,
  });

  final String tipo;
  final String chamadoId;
  final List<String> mensagemIds;

  factory ComandoWsLer.deJson(Map<String, dynamic> json) => ComandoWsLer(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        mensagemIds: (json['mensagemIds'] as List<dynamic>).map((e) => e as String).toList(),
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'mensagemIds': mensagemIds.map((e) => e).toList(),
      };

  ComandoWsLer copiarCom({
    String? tipo,
    String? chamadoId,
    List<String>? mensagemIds,
  }) =>
      ComandoWsLer(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        mensagemIds: mensagemIds ?? this.mensagemIds,
      );
}

class ComandoWsPing extends ComandoWs {
  const ComandoWsPing({
    required this.tipo,
  });

  final String tipo;

  factory ComandoWsPing.deJson(Map<String, dynamic> json) => ComandoWsPing(
        tipo: json['tipo'] as String,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
      };

  ComandoWsPing copiarCom({
    String? tipo,
  }) =>
      ComandoWsPing(
        tipo: tipo ?? this.tipo,
      );
}

class ComprometerSorteio {
  const ComprometerSorteio({
    required this.confirmado,
  });

  final bool confirmado;

  factory ComprometerSorteio.deJson(Map<String, dynamic> json) => ComprometerSorteio(
        confirmado: json['confirmado'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'confirmado': confirmado,
      };

  ComprometerSorteio copiarCom({
    bool? confirmado,
  }) =>
      ComprometerSorteio(
        confirmado: confirmado ?? this.confirmado,
      );
}

class ConexaoDoAparelho {
  const ConexaoDoAparelho({
    required this.medidoEm,
    required this.conexao,
    this.redeWifi,
    this.operadora,
    this.localizacao,
    this.velocidade,
    this.avisos,
  });

  final DateTime medidoEm;
  final ConexaoDoAparelhoConexao conexao;
  final String? redeWifi;
  final String? operadora;
  final DiagnosticoDoAparelhoLocalizacao? localizacao;
  final DiagnosticoDoAparelhoVelocidade? velocidade;
  final List<String>? avisos;

  factory ConexaoDoAparelho.deJson(Map<String, dynamic> json) => ConexaoDoAparelho(
        medidoEm: DateTime.parse(json['medidoEm'] as String),
        conexao: ConexaoDoAparelhoConexao.deJson(json['conexao'] as String),
        redeWifi: json['redeWifi'] == null ? null : json['redeWifi'] as String,
        operadora: json['operadora'] == null ? null : json['operadora'] as String,
        localizacao: json['localizacao'] == null ? null : DiagnosticoDoAparelhoLocalizacao.deJson(json['localizacao'] as Map<String, dynamic>),
        velocidade: json['velocidade'] == null ? null : DiagnosticoDoAparelhoVelocidade.deJson(json['velocidade'] as Map<String, dynamic>),
        avisos: json['avisos'] == null ? null : (json['avisos'] as List<dynamic>).map((e) => e as String).toList(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'medidoEm': medidoEm.toIso8601String(),
        'conexao': conexao.paraJson(),
        'redeWifi': redeWifi == null ? null : redeWifi!,
        'operadora': operadora == null ? null : operadora!,
        'localizacao': localizacao == null ? null : localizacao!.paraJson(),
        'velocidade': velocidade == null ? null : velocidade!.paraJson(),
        'avisos': avisos == null ? null : avisos!.map((e) => e).toList(),
      };

  ConexaoDoAparelho copiarCom({
    DateTime? medidoEm,
    ConexaoDoAparelhoConexao? conexao,
    String? redeWifi,
    String? operadora,
    DiagnosticoDoAparelhoLocalizacao? localizacao,
    DiagnosticoDoAparelhoVelocidade? velocidade,
    List<String>? avisos,
  }) =>
      ConexaoDoAparelho(
        medidoEm: medidoEm ?? this.medidoEm,
        conexao: conexao ?? this.conexao,
        redeWifi: redeWifi ?? this.redeWifi,
        operadora: operadora ?? this.operadora,
        localizacao: localizacao ?? this.localizacao,
        velocidade: velocidade ?? this.velocidade,
        avisos: avisos ?? this.avisos,
      );
}

class ConfirmarUpload {
  const ConfirmarUpload({
    required this.midiaId,
    this.duracaoSegundos,
  });

  final String midiaId;
  final int? duracaoSegundos;

  factory ConfirmarUpload.deJson(Map<String, dynamic> json) => ConfirmarUpload(
        midiaId: json['midiaId'] as String,
        duracaoSegundos: json['duracaoSegundos'] == null ? null : (json['duracaoSegundos'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'midiaId': midiaId,
        'duracaoSegundos': duracaoSegundos == null ? null : duracaoSegundos!,
      };

  ConfirmarUpload copiarCom({
    String? midiaId,
    int? duracaoSegundos,
  }) =>
      ConfirmarUpload(
        midiaId: midiaId ?? this.midiaId,
        duracaoSegundos: duracaoSegundos ?? this.duracaoSegundos,
      );
}

class ConsultaChamados {
  const ConsultaChamados({
    this.status,
    this.canal,
    required this.limite,
    this.cursor,
  });

  final StatusChamado? status;
  final Canal? canal;
  final int limite;
  final String? cursor;

  factory ConsultaChamados.deJson(Map<String, dynamic> json) => ConsultaChamados(
        status: json['status'] == null ? null : StatusChamado.deJson(json['status'] as String),
        canal: json['canal'] == null ? null : Canal.deJson(json['canal'] as String),
        limite: json['limite'] == null ? 20 : (json['limite'] as num).toInt(),
        cursor: json['cursor'] == null ? null : json['cursor'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'status': status == null ? null : status!.paraJson(),
        'canal': canal == null ? null : canal!.paraJson(),
        'limite': limite,
        'cursor': cursor == null ? null : cursor!,
      };

  ConsultaChamados copiarCom({
    StatusChamado? status,
    Canal? canal,
    int? limite,
    String? cursor,
  }) =>
      ConsultaChamados(
        status: status ?? this.status,
        canal: canal ?? this.canal,
        limite: limite ?? this.limite,
        cursor: cursor ?? this.cursor,
      );
}

class ConsultaDoClube {
  const ConsultaDoClube({
    this.categoria,
    this.busca,
  });

  final ConsultaDoClubeCategoria? categoria;
  final String? busca;

  factory ConsultaDoClube.deJson(Map<String, dynamic> json) => ConsultaDoClube(
        categoria: json['categoria'] == null ? null : ConsultaDoClubeCategoria.deJson(json['categoria'] as String),
        busca: json['busca'] == null ? null : json['busca'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'categoria': categoria == null ? null : categoria!.paraJson(),
        'busca': busca == null ? null : busca!,
      };

  ConsultaDoClube copiarCom({
    ConsultaDoClubeCategoria? categoria,
    String? busca,
  }) =>
      ConsultaDoClube(
        categoria: categoria ?? this.categoria,
        busca: busca ?? this.busca,
      );
}

class ConsultaDoManual {
  const ConsultaDoManual({
    this.busca,
    this.categoria,
  });

  final String? busca;
  final ConsultaDoManualCategoria? categoria;

  factory ConsultaDoManual.deJson(Map<String, dynamic> json) => ConsultaDoManual(
        busca: json['busca'] == null ? null : json['busca'] as String,
        categoria: json['categoria'] == null ? null : ConsultaDoManualCategoria.deJson(json['categoria'] as String),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'busca': busca == null ? null : busca!,
        'categoria': categoria == null ? null : categoria!.paraJson(),
      };

  ConsultaDoManual copiarCom({
    String? busca,
    ConsultaDoManualCategoria? categoria,
  }) =>
      ConsultaDoManual(
        busca: busca ?? this.busca,
        categoria: categoria ?? this.categoria,
      );
}

class ConsultaMensagens {
  const ConsultaMensagens({
    required this.limite,
    this.antesDe,
    this.desde,
  });

  final int limite;
  final DateTime? antesDe;
  final DateTime? desde;

  factory ConsultaMensagens.deJson(Map<String, dynamic> json) => ConsultaMensagens(
        limite: json['limite'] == null ? 50 : (json['limite'] as num).toInt(),
        antesDe: json['antesDe'] == null ? null : DateTime.parse(json['antesDe'] as String),
        desde: json['desde'] == null ? null : DateTime.parse(json['desde'] as String),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'limite': limite,
        'antesDe': antesDe == null ? null : antesDe!.toIso8601String(),
        'desde': desde == null ? null : desde!.toIso8601String(),
      };

  ConsultaMensagens copiarCom({
    int? limite,
    DateTime? antesDe,
    DateTime? desde,
  }) =>
      ConsultaMensagens(
        limite: limite ?? this.limite,
        antesDe: antesDe ?? this.antesDe,
        desde: desde ?? this.desde,
      );
}

class ContratoDoCliente {
  const ContratoDoCliente({
    required this.id,
    required this.plano,
    required this.velocidadeDownMbps,
    required this.velocidadeUpMbps,
    required this.status,
    this.enderecoResumido,
    required this.inadimplente,
    required this.diasEmAtraso,
    required this.simulado,
  });

  final String id;
  final String plano;
  final int velocidadeDownMbps;
  final int velocidadeUpMbps;
  final StatusContrato status;
  final String? enderecoResumido;
  final bool inadimplente;
  final int diasEmAtraso;
  final bool simulado;

  factory ContratoDoCliente.deJson(Map<String, dynamic> json) => ContratoDoCliente(
        id: json['id'] as String,
        plano: json['plano'] as String,
        velocidadeDownMbps: (json['velocidadeDownMbps'] as num).toInt(),
        velocidadeUpMbps: (json['velocidadeUpMbps'] as num).toInt(),
        status: StatusContrato.deJson(json['status'] as String),
        enderecoResumido: json['enderecoResumido'] == null ? null : json['enderecoResumido'] as String,
        inadimplente: json['inadimplente'] as bool,
        diasEmAtraso: (json['diasEmAtraso'] as num).toInt(),
        simulado: json['simulado'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'plano': plano,
        'velocidadeDownMbps': velocidadeDownMbps,
        'velocidadeUpMbps': velocidadeUpMbps,
        'status': status.paraJson(),
        'enderecoResumido': enderecoResumido == null ? null : enderecoResumido!,
        'inadimplente': inadimplente,
        'diasEmAtraso': diasEmAtraso,
        'simulado': simulado,
      };

  ContratoDoCliente copiarCom({
    String? id,
    String? plano,
    int? velocidadeDownMbps,
    int? velocidadeUpMbps,
    StatusContrato? status,
    String? enderecoResumido,
    bool? inadimplente,
    int? diasEmAtraso,
    bool? simulado,
  }) =>
      ContratoDoCliente(
        id: id ?? this.id,
        plano: plano ?? this.plano,
        velocidadeDownMbps: velocidadeDownMbps ?? this.velocidadeDownMbps,
        velocidadeUpMbps: velocidadeUpMbps ?? this.velocidadeUpMbps,
        status: status ?? this.status,
        enderecoResumido: enderecoResumido ?? this.enderecoResumido,
        inadimplente: inadimplente ?? this.inadimplente,
        diasEmAtraso: diasEmAtraso ?? this.diasEmAtraso,
        simulado: simulado ?? this.simulado,
      );
}

class ConverterIndicacao {
  const ConverterIndicacao({
    required this.documento,
    required this.contratoId,
    required this.primeiraFaturaPaga,
  });

  final String documento;
  final String contratoId;
  final bool primeiraFaturaPaga;

  factory ConverterIndicacao.deJson(Map<String, dynamic> json) => ConverterIndicacao(
        documento: json['documento'] as String,
        contratoId: json['contratoId'] as String,
        primeiraFaturaPaga: json['primeiraFaturaPaga'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'documento': documento,
        'contratoId': contratoId,
        'primeiraFaturaPaga': primeiraFaturaPaga,
      };

  ConverterIndicacao copiarCom({
    String? documento,
    String? contratoId,
    bool? primeiraFaturaPaga,
  }) =>
      ConverterIndicacao(
        documento: documento ?? this.documento,
        contratoId: contratoId ?? this.contratoId,
        primeiraFaturaPaga: primeiraFaturaPaga ?? this.primeiraFaturaPaga,
      );
}

class Cupom {
  const Cupom({
    required this.id,
    required this.ofertaId,
    required this.oferta,
    required this.parceiro,
    required this.categoria,
    required this.codigo,
    required this.qr,
    required this.selo,
    required this.regrasMd,
    required this.emitidoEm,
    required this.expiraEm,
    this.resgatadoEm,
    this.resgatadoPor,
  });

  final String id;
  final String ofertaId;
  final String oferta;
  final String parceiro;
  final CupomCategoria categoria;
  final String codigo;
  final String qr;
  final String selo;
  final String regrasMd;
  final DateTime emitidoEm;
  final DateTime expiraEm;
  final DateTime? resgatadoEm;
  final String? resgatadoPor;

  factory Cupom.deJson(Map<String, dynamic> json) => Cupom(
        id: json['id'] as String,
        ofertaId: json['ofertaId'] as String,
        oferta: json['oferta'] as String,
        parceiro: json['parceiro'] as String,
        categoria: CupomCategoria.deJson(json['categoria'] as String),
        codigo: json['codigo'] as String,
        qr: json['qr'] as String,
        selo: json['selo'] as String,
        regrasMd: json['regrasMd'] as String,
        emitidoEm: DateTime.parse(json['emitidoEm'] as String),
        expiraEm: DateTime.parse(json['expiraEm'] as String),
        resgatadoEm: json['resgatadoEm'] == null ? null : DateTime.parse(json['resgatadoEm'] as String),
        resgatadoPor: json['resgatadoPor'] == null ? null : json['resgatadoPor'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'ofertaId': ofertaId,
        'oferta': oferta,
        'parceiro': parceiro,
        'categoria': categoria.paraJson(),
        'codigo': codigo,
        'qr': qr,
        'selo': selo,
        'regrasMd': regrasMd,
        'emitidoEm': emitidoEm.toIso8601String(),
        'expiraEm': expiraEm.toIso8601String(),
        'resgatadoEm': resgatadoEm == null ? null : resgatadoEm!.toIso8601String(),
        'resgatadoPor': resgatadoPor == null ? null : resgatadoPor!,
      };

  Cupom copiarCom({
    String? id,
    String? ofertaId,
    String? oferta,
    String? parceiro,
    CupomCategoria? categoria,
    String? codigo,
    String? qr,
    String? selo,
    String? regrasMd,
    DateTime? emitidoEm,
    DateTime? expiraEm,
    DateTime? resgatadoEm,
    String? resgatadoPor,
  }) =>
      Cupom(
        id: id ?? this.id,
        ofertaId: ofertaId ?? this.ofertaId,
        oferta: oferta ?? this.oferta,
        parceiro: parceiro ?? this.parceiro,
        categoria: categoria ?? this.categoria,
        codigo: codigo ?? this.codigo,
        qr: qr ?? this.qr,
        selo: selo ?? this.selo,
        regrasMd: regrasMd ?? this.regrasMd,
        emitidoEm: emitidoEm ?? this.emitidoEm,
        expiraEm: expiraEm ?? this.expiraEm,
        resgatadoEm: resgatadoEm ?? this.resgatadoEm,
        resgatadoPor: resgatadoPor ?? this.resgatadoPor,
      );
}

class CupomNoParceiro {
  const CupomNoParceiro({
    required this.id,
    required this.codigo,
    required this.oferta,
    required this.primeiroNome,
    required this.emitidoEm,
    required this.expiraEm,
    this.resgatadoEm,
  });

  final String id;
  final String codigo;
  final String oferta;
  final String primeiroNome;
  final DateTime emitidoEm;
  final DateTime expiraEm;
  final DateTime? resgatadoEm;

  factory CupomNoParceiro.deJson(Map<String, dynamic> json) => CupomNoParceiro(
        id: json['id'] as String,
        codigo: json['codigo'] as String,
        oferta: json['oferta'] as String,
        primeiroNome: json['primeiroNome'] as String,
        emitidoEm: DateTime.parse(json['emitidoEm'] as String),
        expiraEm: DateTime.parse(json['expiraEm'] as String),
        resgatadoEm: json['resgatadoEm'] == null ? null : DateTime.parse(json['resgatadoEm'] as String),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'codigo': codigo,
        'oferta': oferta,
        'primeiroNome': primeiroNome,
        'emitidoEm': emitidoEm.toIso8601String(),
        'expiraEm': expiraEm.toIso8601String(),
        'resgatadoEm': resgatadoEm == null ? null : resgatadoEm!.toIso8601String(),
      };

  CupomNoParceiro copiarCom({
    String? id,
    String? codigo,
    String? oferta,
    String? primeiroNome,
    DateTime? emitidoEm,
    DateTime? expiraEm,
    DateTime? resgatadoEm,
  }) =>
      CupomNoParceiro(
        id: id ?? this.id,
        codigo: codigo ?? this.codigo,
        oferta: oferta ?? this.oferta,
        primeiroNome: primeiroNome ?? this.primeiroNome,
        emitidoEm: emitidoEm ?? this.emitidoEm,
        expiraEm: expiraEm ?? this.expiraEm,
        resgatadoEm: resgatadoEm ?? this.resgatadoEm,
      );
}

class DarBaixaNoCupom {
  const DarBaixaNoCupom({
    required this.codigo,
  });

  final String codigo;

  factory DarBaixaNoCupom.deJson(Map<String, dynamic> json) => DarBaixaNoCupom(
        codigo: json['codigo'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'codigo': codigo,
      };

  DarBaixaNoCupom copiarCom({
    String? codigo,
  }) =>
      DarBaixaNoCupom(
        codigo: codigo ?? this.codigo,
      );
}

class DiagnosticoDoAparelho {
  const DiagnosticoDoAparelho({
    required this.medidoEm,
    required this.conexao,
    this.redeWifi,
    this.operadora,
    this.naRedeDaUpdown,
    this.localizacao,
    this.velocidade,
    required this.avisos,
  });

  final DateTime medidoEm;
  final DiagnosticoDoAparelhoConexao conexao;
  final String? redeWifi;
  final String? operadora;
  final bool? naRedeDaUpdown;
  final DiagnosticoDoAparelhoLocalizacao? localizacao;
  final DiagnosticoDoAparelhoVelocidade? velocidade;
  final List<String> avisos;

  factory DiagnosticoDoAparelho.deJson(Map<String, dynamic> json) => DiagnosticoDoAparelho(
        medidoEm: DateTime.parse(json['medidoEm'] as String),
        conexao: DiagnosticoDoAparelhoConexao.deJson(json['conexao'] as String),
        redeWifi: json['redeWifi'] == null ? null : json['redeWifi'] as String,
        operadora: json['operadora'] == null ? null : json['operadora'] as String,
        naRedeDaUpdown: json['naRedeDaUpdown'] == null ? null : json['naRedeDaUpdown'] as bool,
        localizacao: json['localizacao'] == null ? null : DiagnosticoDoAparelhoLocalizacao.deJson(json['localizacao'] as Map<String, dynamic>),
        velocidade: json['velocidade'] == null ? null : DiagnosticoDoAparelhoVelocidade.deJson(json['velocidade'] as Map<String, dynamic>),
        avisos: (json['avisos'] as List<dynamic>).map((e) => e as String).toList(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'medidoEm': medidoEm.toIso8601String(),
        'conexao': conexao.paraJson(),
        'redeWifi': redeWifi == null ? null : redeWifi!,
        'operadora': operadora == null ? null : operadora!,
        'naRedeDaUpdown': naRedeDaUpdown == null ? null : naRedeDaUpdown!,
        'localizacao': localizacao == null ? null : localizacao!.paraJson(),
        'velocidade': velocidade == null ? null : velocidade!.paraJson(),
        'avisos': avisos.map((e) => e).toList(),
      };

  DiagnosticoDoAparelho copiarCom({
    DateTime? medidoEm,
    DiagnosticoDoAparelhoConexao? conexao,
    String? redeWifi,
    String? operadora,
    bool? naRedeDaUpdown,
    DiagnosticoDoAparelhoLocalizacao? localizacao,
    DiagnosticoDoAparelhoVelocidade? velocidade,
    List<String>? avisos,
  }) =>
      DiagnosticoDoAparelho(
        medidoEm: medidoEm ?? this.medidoEm,
        conexao: conexao ?? this.conexao,
        redeWifi: redeWifi ?? this.redeWifi,
        operadora: operadora ?? this.operadora,
        naRedeDaUpdown: naRedeDaUpdown ?? this.naRedeDaUpdown,
        localizacao: localizacao ?? this.localizacao,
        velocidade: velocidade ?? this.velocidade,
        avisos: avisos ?? this.avisos,
      );
}

class DiagnosticoDoAparelhoLocalizacao {
  const DiagnosticoDoAparelhoLocalizacao({
    required this.latitude,
    required this.longitude,
    required this.precisaoMetros,
  });

  final double latitude;
  final double longitude;
  final double precisaoMetros;

  factory DiagnosticoDoAparelhoLocalizacao.deJson(Map<String, dynamic> json) => DiagnosticoDoAparelhoLocalizacao(
        latitude: (json['latitude'] as num).toDouble(),
        longitude: (json['longitude'] as num).toDouble(),
        precisaoMetros: (json['precisaoMetros'] as num).toDouble(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'latitude': latitude,
        'longitude': longitude,
        'precisaoMetros': precisaoMetros,
      };

  DiagnosticoDoAparelhoLocalizacao copiarCom({
    double? latitude,
    double? longitude,
    double? precisaoMetros,
  }) =>
      DiagnosticoDoAparelhoLocalizacao(
        latitude: latitude ?? this.latitude,
        longitude: longitude ?? this.longitude,
        precisaoMetros: precisaoMetros ?? this.precisaoMetros,
      );
}

class DiagnosticoDoAparelhoVelocidade {
  const DiagnosticoDoAparelhoVelocidade({
    required this.downloadMbps,
    required this.uploadMbps,
    required this.pingMs,
    required this.jitterMs,
    required this.servidor,
  });

  final double downloadMbps;
  final double uploadMbps;
  final int pingMs;
  final int jitterMs;
  final String servidor;

  factory DiagnosticoDoAparelhoVelocidade.deJson(Map<String, dynamic> json) => DiagnosticoDoAparelhoVelocidade(
        downloadMbps: (json['downloadMbps'] as num).toDouble(),
        uploadMbps: (json['uploadMbps'] as num).toDouble(),
        pingMs: (json['pingMs'] as num).toInt(),
        jitterMs: (json['jitterMs'] as num).toInt(),
        servidor: json['servidor'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'downloadMbps': downloadMbps,
        'uploadMbps': uploadMbps,
        'pingMs': pingMs,
        'jitterMs': jitterMs,
        'servidor': servidor,
      };

  DiagnosticoDoAparelhoVelocidade copiarCom({
    double? downloadMbps,
    double? uploadMbps,
    int? pingMs,
    int? jitterMs,
    String? servidor,
  }) =>
      DiagnosticoDoAparelhoVelocidade(
        downloadMbps: downloadMbps ?? this.downloadMbps,
        uploadMbps: uploadMbps ?? this.uploadMbps,
        pingMs: pingMs ?? this.pingMs,
        jitterMs: jitterMs ?? this.jitterMs,
        servidor: servidor ?? this.servidor,
      );
}

class DocumentoRevelado {
  const DocumentoRevelado({
    required this.documento,
    required this.reveladoEm,
  });

  final String documento;
  final DateTime reveladoEm;

  factory DocumentoRevelado.deJson(Map<String, dynamic> json) => DocumentoRevelado(
        documento: json['documento'] as String,
        reveladoEm: DateTime.parse(json['reveladoEm'] as String),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'documento': documento,
        'reveladoEm': reveladoEm.toIso8601String(),
      };

  DocumentoRevelado copiarCom({
    String? documento,
    DateTime? reveladoEm,
  }) =>
      DocumentoRevelado(
        documento: documento ?? this.documento,
        reveladoEm: reveladoEm ?? this.reveladoEm,
      );
}

class EnvelopeDeEvento {
  const EnvelopeDeEvento({
    required this.para,
    required this.evento,
  });

  final EnvelopeDeEventoPara para;
  final EnvelopeDeEventoEvento evento;

  factory EnvelopeDeEvento.deJson(Map<String, dynamic> json) => EnvelopeDeEvento(
        para: EnvelopeDeEventoPara.deJson(json['para'] as Map<String, dynamic>),
        evento: EnvelopeDeEventoEvento.deJson(json['evento'] as Map<String, dynamic>),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'para': para.paraJson(),
        'evento': evento.paraJson(),
      };

  EnvelopeDeEvento copiarCom({
    EnvelopeDeEventoPara? para,
    EnvelopeDeEventoEvento? evento,
  }) =>
      EnvelopeDeEvento(
        para: para ?? this.para,
        evento: evento ?? this.evento,
      );
}

/// Uniao discriminada por `tipo`. Evento desconhecido vira [EnvelopeDeEventoEventoDesconhecido]
/// em vez de excecao: app antigo continua funcionando quando o servidor
/// acrescenta um tipo novo.
sealed class EnvelopeDeEventoEvento {
  const EnvelopeDeEventoEvento();

  Map<String, dynamic> paraJson();

  static EnvelopeDeEventoEvento deJson(Map<String, dynamic> json) {
    switch (json['tipo'] as String?) {
      case 'mensagem.nova':
        return EnvelopeDeEventoEventoMensagemNova.deJson(json);
      case 'mensagem.lida':
        return EnvelopeDeEventoEventoMensagemLida.deJson(json);
      case 'digitando':
        return EnvelopeDeEventoEventoDigitando.deJson(json);
      case 'presenca':
        return EnvelopeDeEventoEventoPresenca.deJson(json);
      case 'chamado.atualizado':
        return EnvelopeDeEventoEventoChamadoAtualizado.deJson(json);
      default:
        return EnvelopeDeEventoEventoDesconhecido(json['tipo'] as String? ?? 'sem-tipo');
    }
  }
}

class EnvelopeDeEventoEventoDesconhecido extends EnvelopeDeEventoEvento {
  const EnvelopeDeEventoEventoDesconhecido(this.tipo);
  final String tipo;

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{'tipo': tipo};
}

class EnvelopeDeEventoEventoChamadoAtualizado extends EnvelopeDeEventoEvento {
  const EnvelopeDeEventoEventoChamadoAtualizado({
    required this.tipo,
    required this.chamadoId,
    required this.status,
  });

  final String tipo;
  final String chamadoId;
  final String status;

  factory EnvelopeDeEventoEventoChamadoAtualizado.deJson(Map<String, dynamic> json) => EnvelopeDeEventoEventoChamadoAtualizado(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        status: json['status'] as String,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'status': status,
      };

  EnvelopeDeEventoEventoChamadoAtualizado copiarCom({
    String? tipo,
    String? chamadoId,
    String? status,
  }) =>
      EnvelopeDeEventoEventoChamadoAtualizado(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        status: status ?? this.status,
      );
}

class EnvelopeDeEventoEventoDigitando extends EnvelopeDeEventoEvento {
  const EnvelopeDeEventoEventoDigitando({
    required this.tipo,
    required this.chamadoId,
    required this.quem,
    required this.ativo,
  });

  final String tipo;
  final String chamadoId;
  final Remetente quem;
  final bool ativo;

  factory EnvelopeDeEventoEventoDigitando.deJson(Map<String, dynamic> json) => EnvelopeDeEventoEventoDigitando(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        quem: Remetente.deJson(json['quem'] as String),
        ativo: json['ativo'] as bool,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'quem': quem.paraJson(),
        'ativo': ativo,
      };

  EnvelopeDeEventoEventoDigitando copiarCom({
    String? tipo,
    String? chamadoId,
    Remetente? quem,
    bool? ativo,
  }) =>
      EnvelopeDeEventoEventoDigitando(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        quem: quem ?? this.quem,
        ativo: ativo ?? this.ativo,
      );
}

class EnvelopeDeEventoEventoMensagemLida extends EnvelopeDeEventoEvento {
  const EnvelopeDeEventoEventoMensagemLida({
    required this.tipo,
    required this.chamadoId,
    required this.mensagemIds,
    required this.lidaEm,
  });

  final String tipo;
  final String chamadoId;
  final List<String> mensagemIds;
  final DateTime lidaEm;

  factory EnvelopeDeEventoEventoMensagemLida.deJson(Map<String, dynamic> json) => EnvelopeDeEventoEventoMensagemLida(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        mensagemIds: (json['mensagemIds'] as List<dynamic>).map((e) => e as String).toList(),
        lidaEm: DateTime.parse(json['lidaEm'] as String),
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'mensagemIds': mensagemIds.map((e) => e).toList(),
        'lidaEm': lidaEm.toIso8601String(),
      };

  EnvelopeDeEventoEventoMensagemLida copiarCom({
    String? tipo,
    String? chamadoId,
    List<String>? mensagemIds,
    DateTime? lidaEm,
  }) =>
      EnvelopeDeEventoEventoMensagemLida(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        mensagemIds: mensagemIds ?? this.mensagemIds,
        lidaEm: lidaEm ?? this.lidaEm,
      );
}

class EnvelopeDeEventoEventoMensagemNova extends EnvelopeDeEventoEvento {
  const EnvelopeDeEventoEventoMensagemNova({
    required this.tipo,
    required this.chamadoId,
    required this.mensagem,
  });

  final String tipo;
  final String chamadoId;
  final Mensagem mensagem;

  factory EnvelopeDeEventoEventoMensagemNova.deJson(Map<String, dynamic> json) => EnvelopeDeEventoEventoMensagemNova(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        mensagem: Mensagem.deJson(json['mensagem'] as Map<String, dynamic>),
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'mensagem': mensagem.paraJson(),
      };

  EnvelopeDeEventoEventoMensagemNova copiarCom({
    String? tipo,
    String? chamadoId,
    Mensagem? mensagem,
  }) =>
      EnvelopeDeEventoEventoMensagemNova(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        mensagem: mensagem ?? this.mensagem,
      );
}

class EnvelopeDeEventoEventoPresenca extends EnvelopeDeEventoEvento {
  const EnvelopeDeEventoEventoPresenca({
    required this.tipo,
    required this.chamadoId,
    required this.quem,
    required this.online,
  });

  final String tipo;
  final String chamadoId;
  final Remetente quem;
  final bool online;

  factory EnvelopeDeEventoEventoPresenca.deJson(Map<String, dynamic> json) => EnvelopeDeEventoEventoPresenca(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        quem: Remetente.deJson(json['quem'] as String),
        online: json['online'] as bool,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'quem': quem.paraJson(),
        'online': online,
      };

  EnvelopeDeEventoEventoPresenca copiarCom({
    String? tipo,
    String? chamadoId,
    Remetente? quem,
    bool? online,
  }) =>
      EnvelopeDeEventoEventoPresenca(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        quem: quem ?? this.quem,
        online: online ?? this.online,
      );
}

class EnvelopeDeEventoPara {
  const EnvelopeDeEventoPara({
    this.customerId,
    required this.atendentes,
    this.canal,
  });

  final String? customerId;
  final bool atendentes;
  final String? canal;

  factory EnvelopeDeEventoPara.deJson(Map<String, dynamic> json) => EnvelopeDeEventoPara(
        customerId: json['customerId'] == null ? null : json['customerId'] as String,
        atendentes: json['atendentes'] as bool,
        canal: json['canal'] == null ? null : json['canal'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'customerId': customerId == null ? null : customerId!,
        'atendentes': atendentes,
        'canal': canal == null ? null : canal!,
      };

  EnvelopeDeEventoPara copiarCom({
    String? customerId,
    bool? atendentes,
    String? canal,
  }) =>
      EnvelopeDeEventoPara(
        customerId: customerId ?? this.customerId,
        atendentes: atendentes ?? this.atendentes,
        canal: canal ?? this.canal,
      );
}

class EnviarMensagem {
  const EnviarMensagem({
    this.texto,
    required this.midiaIds,
    this.idNoApp,
  });

  final String? texto;
  final List<String> midiaIds;
  final String? idNoApp;

  factory EnviarMensagem.deJson(Map<String, dynamic> json) => EnviarMensagem(
        texto: json['texto'] == null ? null : json['texto'] as String,
        midiaIds: json['midiaIds'] == null ? const [] : (json['midiaIds'] as List<dynamic>).map((e) => e as String).toList(),
        idNoApp: json['idNoApp'] == null ? null : json['idNoApp'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'texto': texto == null ? null : texto!,
        'midiaIds': midiaIds.map((e) => e).toList(),
        'idNoApp': idNoApp == null ? null : idNoApp!,
      };

  EnviarMensagem copiarCom({
    String? texto,
    List<String>? midiaIds,
    String? idNoApp,
  }) =>
      EnviarMensagem(
        texto: texto ?? this.texto,
        midiaIds: midiaIds ?? this.midiaIds,
        idNoApp: idNoApp ?? this.idNoApp,
      );
}

class ErroApi {
  const ErroApi({
    required this.codigo,
    required this.mensagem,
    required this.requestId,
    this.detalhes,
  });

  final String codigo;
  final String mensagem;
  final String requestId;
  final List<ErroApiDetalhesItem>? detalhes;

  factory ErroApi.deJson(Map<String, dynamic> json) => ErroApi(
        codigo: json['codigo'] as String,
        mensagem: json['mensagem'] as String,
        requestId: json['requestId'] as String,
        detalhes: json['detalhes'] == null ? null : (json['detalhes'] as List<dynamic>).map((e) => ErroApiDetalhesItem.deJson(e as Map<String, dynamic>)).toList(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'codigo': codigo,
        'mensagem': mensagem,
        'requestId': requestId,
        'detalhes': detalhes == null ? null : detalhes!.map((e) => e.paraJson()).toList(),
      };

  ErroApi copiarCom({
    String? codigo,
    String? mensagem,
    String? requestId,
    List<ErroApiDetalhesItem>? detalhes,
  }) =>
      ErroApi(
        codigo: codigo ?? this.codigo,
        mensagem: mensagem ?? this.mensagem,
        requestId: requestId ?? this.requestId,
        detalhes: detalhes ?? this.detalhes,
      );
}

class ErroApiDetalhesItem {
  const ErroApiDetalhesItem({
    required this.campo,
    required this.problema,
  });

  final String campo;
  final String problema;

  factory ErroApiDetalhesItem.deJson(Map<String, dynamic> json) => ErroApiDetalhesItem(
        campo: json['campo'] as String,
        problema: json['problema'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'campo': campo,
        'problema': problema,
      };

  ErroApiDetalhesItem copiarCom({
    String? campo,
    String? problema,
  }) =>
      ErroApiDetalhesItem(
        campo: campo ?? this.campo,
        problema: problema ?? this.problema,
      );
}

class EstadoDependencia {
  const EstadoDependencia({
    required this.ok,
    required this.latenciaMs,
    this.detalhe,
  });

  final bool ok;
  final int latenciaMs;
  final String? detalhe;

  factory EstadoDependencia.deJson(Map<String, dynamic> json) => EstadoDependencia(
        ok: json['ok'] as bool,
        latenciaMs: (json['latenciaMs'] as num).toInt(),
        detalhe: json['detalhe'] == null ? null : json['detalhe'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'ok': ok,
        'latenciaMs': latenciaMs,
        'detalhe': detalhe == null ? null : detalhe!,
      };

  EstadoDependencia copiarCom({
    bool? ok,
    int? latenciaMs,
    String? detalhe,
  }) =>
      EstadoDependencia(
        ok: ok ?? this.ok,
        latenciaMs: latenciaMs ?? this.latenciaMs,
        detalhe: detalhe ?? this.detalhe,
      );
}

/// Uniao discriminada por `tipo`. Evento desconhecido vira [EventoWsDesconhecido]
/// em vez de excecao: app antigo continua funcionando quando o servidor
/// acrescenta um tipo novo.
sealed class EventoWs {
  const EventoWs();

  Map<String, dynamic> paraJson();

  static EventoWs deJson(Map<String, dynamic> json) {
    switch (json['tipo'] as String?) {
      case 'mensagem.nova':
        return EventoWsMensagemNova.deJson(json);
      case 'mensagem.lida':
        return EventoWsMensagemLida.deJson(json);
      case 'digitando':
        return EventoWsDigitando.deJson(json);
      case 'presenca':
        return EventoWsPresenca.deJson(json);
      case 'chamado.atualizado':
        return EventoWsChamadoAtualizado.deJson(json);
      default:
        return EventoWsDesconhecido(json['tipo'] as String? ?? 'sem-tipo');
    }
  }
}

class EventoWsDesconhecido extends EventoWs {
  const EventoWsDesconhecido(this.tipo);
  final String tipo;

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{'tipo': tipo};
}

class EventoWsChamadoAtualizado extends EventoWs {
  const EventoWsChamadoAtualizado({
    required this.tipo,
    required this.chamadoId,
    required this.status,
  });

  final String tipo;
  final String chamadoId;
  final String status;

  factory EventoWsChamadoAtualizado.deJson(Map<String, dynamic> json) => EventoWsChamadoAtualizado(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        status: json['status'] as String,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'status': status,
      };

  EventoWsChamadoAtualizado copiarCom({
    String? tipo,
    String? chamadoId,
    String? status,
  }) =>
      EventoWsChamadoAtualizado(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        status: status ?? this.status,
      );
}

class EventoWsDigitando extends EventoWs {
  const EventoWsDigitando({
    required this.tipo,
    required this.chamadoId,
    required this.quem,
    required this.ativo,
  });

  final String tipo;
  final String chamadoId;
  final Remetente quem;
  final bool ativo;

  factory EventoWsDigitando.deJson(Map<String, dynamic> json) => EventoWsDigitando(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        quem: Remetente.deJson(json['quem'] as String),
        ativo: json['ativo'] as bool,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'quem': quem.paraJson(),
        'ativo': ativo,
      };

  EventoWsDigitando copiarCom({
    String? tipo,
    String? chamadoId,
    Remetente? quem,
    bool? ativo,
  }) =>
      EventoWsDigitando(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        quem: quem ?? this.quem,
        ativo: ativo ?? this.ativo,
      );
}

class EventoWsMensagemLida extends EventoWs {
  const EventoWsMensagemLida({
    required this.tipo,
    required this.chamadoId,
    required this.mensagemIds,
    required this.lidaEm,
  });

  final String tipo;
  final String chamadoId;
  final List<String> mensagemIds;
  final DateTime lidaEm;

  factory EventoWsMensagemLida.deJson(Map<String, dynamic> json) => EventoWsMensagemLida(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        mensagemIds: (json['mensagemIds'] as List<dynamic>).map((e) => e as String).toList(),
        lidaEm: DateTime.parse(json['lidaEm'] as String),
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'mensagemIds': mensagemIds.map((e) => e).toList(),
        'lidaEm': lidaEm.toIso8601String(),
      };

  EventoWsMensagemLida copiarCom({
    String? tipo,
    String? chamadoId,
    List<String>? mensagemIds,
    DateTime? lidaEm,
  }) =>
      EventoWsMensagemLida(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        mensagemIds: mensagemIds ?? this.mensagemIds,
        lidaEm: lidaEm ?? this.lidaEm,
      );
}

class EventoWsMensagemNova extends EventoWs {
  const EventoWsMensagemNova({
    required this.tipo,
    required this.chamadoId,
    required this.mensagem,
  });

  final String tipo;
  final String chamadoId;
  final Mensagem mensagem;

  factory EventoWsMensagemNova.deJson(Map<String, dynamic> json) => EventoWsMensagemNova(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        mensagem: Mensagem.deJson(json['mensagem'] as Map<String, dynamic>),
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'mensagem': mensagem.paraJson(),
      };

  EventoWsMensagemNova copiarCom({
    String? tipo,
    String? chamadoId,
    Mensagem? mensagem,
  }) =>
      EventoWsMensagemNova(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        mensagem: mensagem ?? this.mensagem,
      );
}

class EventoWsPresenca extends EventoWs {
  const EventoWsPresenca({
    required this.tipo,
    required this.chamadoId,
    required this.quem,
    required this.online,
  });

  final String tipo;
  final String chamadoId;
  final Remetente quem;
  final bool online;

  factory EventoWsPresenca.deJson(Map<String, dynamic> json) => EventoWsPresenca(
        tipo: json['tipo'] as String,
        chamadoId: json['chamadoId'] as String,
        quem: Remetente.deJson(json['quem'] as String),
        online: json['online'] as bool,
      );

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo,
        'chamadoId': chamadoId,
        'quem': quem.paraJson(),
        'online': online,
      };

  EventoWsPresenca copiarCom({
    String? tipo,
    String? chamadoId,
    Remetente? quem,
    bool? online,
  }) =>
      EventoWsPresenca(
        tipo: tipo ?? this.tipo,
        chamadoId: chamadoId ?? this.chamadoId,
        quem: quem ?? this.quem,
        online: online ?? this.online,
      );
}

class Fatura {
  const Fatura({
    required this.id,
    required this.vencimento,
    required this.valorCentavos,
    required this.valorEmAbertoCentavos,
    required this.situacao,
    this.pagaEm,
    this.linhaDigitavel,
  });

  final String id;
  final String vencimento;
  final int valorCentavos;
  final int valorEmAbertoCentavos;
  final FaturaSituacao situacao;
  final String? pagaEm;
  final String? linhaDigitavel;

  factory Fatura.deJson(Map<String, dynamic> json) => Fatura(
        id: json['id'] as String,
        vencimento: json['vencimento'] as String,
        valorCentavos: (json['valorCentavos'] as num).toInt(),
        valorEmAbertoCentavos: (json['valorEmAbertoCentavos'] as num).toInt(),
        situacao: FaturaSituacao.deJson(json['situacao'] as String),
        pagaEm: json['pagaEm'] == null ? null : json['pagaEm'] as String,
        linhaDigitavel: json['linhaDigitavel'] == null ? null : json['linhaDigitavel'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'vencimento': vencimento,
        'valorCentavos': valorCentavos,
        'valorEmAbertoCentavos': valorEmAbertoCentavos,
        'situacao': situacao.paraJson(),
        'pagaEm': pagaEm == null ? null : pagaEm!,
        'linhaDigitavel': linhaDigitavel == null ? null : linhaDigitavel!,
      };

  Fatura copiarCom({
    String? id,
    String? vencimento,
    int? valorCentavos,
    int? valorEmAbertoCentavos,
    FaturaSituacao? situacao,
    String? pagaEm,
    String? linhaDigitavel,
  }) =>
      Fatura(
        id: id ?? this.id,
        vencimento: vencimento ?? this.vencimento,
        valorCentavos: valorCentavos ?? this.valorCentavos,
        valorEmAbertoCentavos: valorEmAbertoCentavos ?? this.valorEmAbertoCentavos,
        situacao: situacao ?? this.situacao,
        pagaEm: pagaEm ?? this.pagaEm,
        linhaDigitavel: linhaDigitavel ?? this.linhaDigitavel,
      );
}

class FecharChamado {
  const FecharChamado({
    required this.enviarConversaPorEmail,
    this.notaDeEncerramento,
  });

  final bool enviarConversaPorEmail;
  final String? notaDeEncerramento;

  factory FecharChamado.deJson(Map<String, dynamic> json) => FecharChamado(
        enviarConversaPorEmail: json['enviarConversaPorEmail'] == null ? false : json['enviarConversaPorEmail'] as bool,
        notaDeEncerramento: json['notaDeEncerramento'] == null ? null : json['notaDeEncerramento'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'enviarConversaPorEmail': enviarConversaPorEmail,
        'notaDeEncerramento': notaDeEncerramento == null ? null : notaDeEncerramento!,
      };

  FecharChamado copiarCom({
    bool? enviarConversaPorEmail,
    String? notaDeEncerramento,
  }) =>
      FecharChamado(
        enviarConversaPorEmail: enviarConversaPorEmail ?? this.enviarConversaPorEmail,
        notaDeEncerramento: notaDeEncerramento ?? this.notaDeEncerramento,
      );
}

class GanhadorAnterior {
  const GanhadorAnterior({
    required this.sorteioId,
    required this.titulo,
    required this.premio,
    required this.sorteadoEm,
    required this.bilheteVencedor,
    required this.ganhador,
    required this.urlDeVerificacao,
  });

  final String sorteioId;
  final String titulo;
  final String premio;
  final DateTime sorteadoEm;
  final int bilheteVencedor;
  final String ganhador;
  final String urlDeVerificacao;

  factory GanhadorAnterior.deJson(Map<String, dynamic> json) => GanhadorAnterior(
        sorteioId: json['sorteioId'] as String,
        titulo: json['titulo'] as String,
        premio: json['premio'] as String,
        sorteadoEm: DateTime.parse(json['sorteadoEm'] as String),
        bilheteVencedor: (json['bilheteVencedor'] as num).toInt(),
        ganhador: json['ganhador'] as String,
        urlDeVerificacao: json['urlDeVerificacao'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'sorteioId': sorteioId,
        'titulo': titulo,
        'premio': premio,
        'sorteadoEm': sorteadoEm.toIso8601String(),
        'bilheteVencedor': bilheteVencedor,
        'ganhador': ganhador,
        'urlDeVerificacao': urlDeVerificacao,
      };

  GanhadorAnterior copiarCom({
    String? sorteioId,
    String? titulo,
    String? premio,
    DateTime? sorteadoEm,
    int? bilheteVencedor,
    String? ganhador,
    String? urlDeVerificacao,
  }) =>
      GanhadorAnterior(
        sorteioId: sorteioId ?? this.sorteioId,
        titulo: titulo ?? this.titulo,
        premio: premio ?? this.premio,
        sorteadoEm: sorteadoEm ?? this.sorteadoEm,
        bilheteVencedor: bilheteVencedor ?? this.bilheteVencedor,
        ganhador: ganhador ?? this.ganhador,
        urlDeVerificacao: urlDeVerificacao ?? this.urlDeVerificacao,
      );
}

class Indicacao {
  const Indicacao({
    required this.id,
    required this.indicado,
    required this.status,
    required this.statusRecompensa,
    required this.situacao,
    required this.criadaEm,
    this.convertidaEm,
    required this.recompensaCentavos,
  });

  final String id;
  final String indicado;
  final IndicacaoStatus status;
  final IndicacaoStatusRecompensa statusRecompensa;
  final String situacao;
  final DateTime criadaEm;
  final DateTime? convertidaEm;
  final int recompensaCentavos;

  factory Indicacao.deJson(Map<String, dynamic> json) => Indicacao(
        id: json['id'] as String,
        indicado: json['indicado'] as String,
        status: IndicacaoStatus.deJson(json['status'] as String),
        statusRecompensa: IndicacaoStatusRecompensa.deJson(json['statusRecompensa'] as String),
        situacao: json['situacao'] as String,
        criadaEm: DateTime.parse(json['criadaEm'] as String),
        convertidaEm: json['convertidaEm'] == null ? null : DateTime.parse(json['convertidaEm'] as String),
        recompensaCentavos: (json['recompensaCentavos'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'indicado': indicado,
        'status': status.paraJson(),
        'statusRecompensa': statusRecompensa.paraJson(),
        'situacao': situacao,
        'criadaEm': criadaEm.toIso8601String(),
        'convertidaEm': convertidaEm == null ? null : convertidaEm!.toIso8601String(),
        'recompensaCentavos': recompensaCentavos,
      };

  Indicacao copiarCom({
    String? id,
    String? indicado,
    IndicacaoStatus? status,
    IndicacaoStatusRecompensa? statusRecompensa,
    String? situacao,
    DateTime? criadaEm,
    DateTime? convertidaEm,
    int? recompensaCentavos,
  }) =>
      Indicacao(
        id: id ?? this.id,
        indicado: indicado ?? this.indicado,
        status: status ?? this.status,
        statusRecompensa: statusRecompensa ?? this.statusRecompensa,
        situacao: situacao ?? this.situacao,
        criadaEm: criadaEm ?? this.criadaEm,
        convertidaEm: convertidaEm ?? this.convertidaEm,
        recompensaCentavos: recompensaCentavos ?? this.recompensaCentavos,
      );
}

class ItemDaFila {
  const ItemDaFila({
    required this.id,
    required this.protocolo,
    required this.canal,
    this.subtipo,
    this.assunto,
    required this.status,
    required this.prioridade,
    required this.abertoEm,
    this.fechadoEm,
    this.slaVenceEm,
    required this.naoLidas,
    this.ultimaMensagem,
    required this.cliente,
    required this.esperandoHaSegundos,
    required this.slaEstourado,
  });

  final String id;
  final String protocolo;
  final Canal canal;
  final String? subtipo;
  final String? assunto;
  final StatusChamado status;
  final int prioridade;
  final DateTime abertoEm;
  final DateTime? fechadoEm;
  final DateTime? slaVenceEm;
  final int naoLidas;
  final String? ultimaMensagem;
  final ItemDaFilaCliente cliente;
  final int esperandoHaSegundos;
  final bool slaEstourado;

  factory ItemDaFila.deJson(Map<String, dynamic> json) => ItemDaFila(
        id: json['id'] as String,
        protocolo: json['protocolo'] as String,
        canal: Canal.deJson(json['canal'] as String),
        subtipo: json['subtipo'] == null ? null : json['subtipo'] as String,
        assunto: json['assunto'] == null ? null : json['assunto'] as String,
        status: StatusChamado.deJson(json['status'] as String),
        prioridade: (json['prioridade'] as num).toInt(),
        abertoEm: DateTime.parse(json['abertoEm'] as String),
        fechadoEm: json['fechadoEm'] == null ? null : DateTime.parse(json['fechadoEm'] as String),
        slaVenceEm: json['slaVenceEm'] == null ? null : DateTime.parse(json['slaVenceEm'] as String),
        naoLidas: (json['naoLidas'] as num).toInt(),
        ultimaMensagem: json['ultimaMensagem'] == null ? null : json['ultimaMensagem'] as String,
        cliente: ItemDaFilaCliente.deJson(json['cliente'] as Map<String, dynamic>),
        esperandoHaSegundos: (json['esperandoHaSegundos'] as num).toInt(),
        slaEstourado: json['slaEstourado'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'protocolo': protocolo,
        'canal': canal.paraJson(),
        'subtipo': subtipo == null ? null : subtipo!,
        'assunto': assunto == null ? null : assunto!,
        'status': status.paraJson(),
        'prioridade': prioridade,
        'abertoEm': abertoEm.toIso8601String(),
        'fechadoEm': fechadoEm == null ? null : fechadoEm!.toIso8601String(),
        'slaVenceEm': slaVenceEm == null ? null : slaVenceEm!.toIso8601String(),
        'naoLidas': naoLidas,
        'ultimaMensagem': ultimaMensagem == null ? null : ultimaMensagem!,
        'cliente': cliente.paraJson(),
        'esperandoHaSegundos': esperandoHaSegundos,
        'slaEstourado': slaEstourado,
      };

  ItemDaFila copiarCom({
    String? id,
    String? protocolo,
    Canal? canal,
    String? subtipo,
    String? assunto,
    StatusChamado? status,
    int? prioridade,
    DateTime? abertoEm,
    DateTime? fechadoEm,
    DateTime? slaVenceEm,
    int? naoLidas,
    String? ultimaMensagem,
    ItemDaFilaCliente? cliente,
    int? esperandoHaSegundos,
    bool? slaEstourado,
  }) =>
      ItemDaFila(
        id: id ?? this.id,
        protocolo: protocolo ?? this.protocolo,
        canal: canal ?? this.canal,
        subtipo: subtipo ?? this.subtipo,
        assunto: assunto ?? this.assunto,
        status: status ?? this.status,
        prioridade: prioridade ?? this.prioridade,
        abertoEm: abertoEm ?? this.abertoEm,
        fechadoEm: fechadoEm ?? this.fechadoEm,
        slaVenceEm: slaVenceEm ?? this.slaVenceEm,
        naoLidas: naoLidas ?? this.naoLidas,
        ultimaMensagem: ultimaMensagem ?? this.ultimaMensagem,
        cliente: cliente ?? this.cliente,
        esperandoHaSegundos: esperandoHaSegundos ?? this.esperandoHaSegundos,
        slaEstourado: slaEstourado ?? this.slaEstourado,
      );
}

class ItemDaFilaCliente {
  const ItemDaFilaCliente({
    required this.id,
    required this.nome,
    required this.documentoMascarado,
    required this.ehEmpresa,
    required this.inadimplente,
  });

  final String id;
  final String nome;
  final String documentoMascarado;
  final bool ehEmpresa;
  final bool inadimplente;

  factory ItemDaFilaCliente.deJson(Map<String, dynamic> json) => ItemDaFilaCliente(
        id: json['id'] as String,
        nome: json['nome'] as String,
        documentoMascarado: json['documentoMascarado'] as String,
        ehEmpresa: json['ehEmpresa'] as bool,
        inadimplente: json['inadimplente'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'nome': nome,
        'documentoMascarado': documentoMascarado,
        'ehEmpresa': ehEmpresa,
        'inadimplente': inadimplente,
      };

  ItemDaFilaCliente copiarCom({
    String? id,
    String? nome,
    String? documentoMascarado,
    bool? ehEmpresa,
    bool? inadimplente,
  }) =>
      ItemDaFilaCliente(
        id: id ?? this.id,
        nome: nome ?? this.nome,
        documentoMascarado: documentoMascarado ?? this.documentoMascarado,
        ehEmpresa: ehEmpresa ?? this.ehEmpresa,
        inadimplente: inadimplente ?? this.inadimplente,
      );
}

class LiberacaoConcedida {
  const LiberacaoConcedida({
    required this.id,
    required this.concedidaEm,
    required this.expiraEm,
    required this.restantesNoAno,
  });

  final String id;
  final DateTime concedidaEm;
  final DateTime expiraEm;
  final int restantesNoAno;

  factory LiberacaoConcedida.deJson(Map<String, dynamic> json) => LiberacaoConcedida(
        id: json['id'] as String,
        concedidaEm: DateTime.parse(json['concedidaEm'] as String),
        expiraEm: DateTime.parse(json['expiraEm'] as String),
        restantesNoAno: (json['restantesNoAno'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'concedidaEm': concedidaEm.toIso8601String(),
        'expiraEm': expiraEm.toIso8601String(),
        'restantesNoAno': restantesNoAno,
      };

  LiberacaoConcedida copiarCom({
    String? id,
    DateTime? concedidaEm,
    DateTime? expiraEm,
    int? restantesNoAno,
  }) =>
      LiberacaoConcedida(
        id: id ?? this.id,
        concedidaEm: concedidaEm ?? this.concedidaEm,
        expiraEm: expiraEm ?? this.expiraEm,
        restantesNoAno: restantesNoAno ?? this.restantesNoAno,
      );
}

class LinhaDoTempoDeAuditoria {
  const LinhaDoTempoDeAuditoria({
    required this.eventos,
    required this.cadeiaIntegra,
    required this.elosConferidos,
    required this.quebras,
  });

  final List<LinhaDoTempoDeAuditoriaEventosItem> eventos;
  final bool cadeiaIntegra;
  final int elosConferidos;
  final List<LinhaDoTempoDeAuditoriaQuebrasItem> quebras;

  factory LinhaDoTempoDeAuditoria.deJson(Map<String, dynamic> json) => LinhaDoTempoDeAuditoria(
        eventos: (json['eventos'] as List<dynamic>).map((e) => LinhaDoTempoDeAuditoriaEventosItem.deJson(e as Map<String, dynamic>)).toList(),
        cadeiaIntegra: json['cadeiaIntegra'] as bool,
        elosConferidos: (json['elosConferidos'] as num).toInt(),
        quebras: (json['quebras'] as List<dynamic>).map((e) => LinhaDoTempoDeAuditoriaQuebrasItem.deJson(e as Map<String, dynamic>)).toList(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'eventos': eventos.map((e) => e.paraJson()).toList(),
        'cadeiaIntegra': cadeiaIntegra,
        'elosConferidos': elosConferidos,
        'quebras': quebras.map((e) => e.paraJson()).toList(),
      };

  LinhaDoTempoDeAuditoria copiarCom({
    List<LinhaDoTempoDeAuditoriaEventosItem>? eventos,
    bool? cadeiaIntegra,
    int? elosConferidos,
    List<LinhaDoTempoDeAuditoriaQuebrasItem>? quebras,
  }) =>
      LinhaDoTempoDeAuditoria(
        eventos: eventos ?? this.eventos,
        cadeiaIntegra: cadeiaIntegra ?? this.cadeiaIntegra,
        elosConferidos: elosConferidos ?? this.elosConferidos,
        quebras: quebras ?? this.quebras,
      );
}

class LinhaDoTempoDeAuditoriaEventosItem {
  const LinhaDoTempoDeAuditoriaEventosItem({
    required this.id,
    required this.ocorridoEm,
    required this.autor,
    required this.autorTipo,
    required this.acao,
    required this.entidade,
    this.entidadeId,
    required this.resumo,
    this.ip,
    required this.requestId,
    required this.hash,
    required this.hashAnterior,
  });

  final String id;
  final DateTime ocorridoEm;
  final String autor;
  final LinhaDoTempoDeAuditoriaEventosItemAutorTipo autorTipo;
  final String acao;
  final String entidade;
  final String? entidadeId;
  final String resumo;
  final String? ip;
  final String requestId;
  final String hash;
  final String hashAnterior;

  factory LinhaDoTempoDeAuditoriaEventosItem.deJson(Map<String, dynamic> json) => LinhaDoTempoDeAuditoriaEventosItem(
        id: json['id'] as String,
        ocorridoEm: DateTime.parse(json['ocorridoEm'] as String),
        autor: json['autor'] as String,
        autorTipo: LinhaDoTempoDeAuditoriaEventosItemAutorTipo.deJson(json['autorTipo'] as String),
        acao: json['acao'] as String,
        entidade: json['entidade'] as String,
        entidadeId: json['entidadeId'] == null ? null : json['entidadeId'] as String,
        resumo: json['resumo'] as String,
        ip: json['ip'] == null ? null : json['ip'] as String,
        requestId: json['requestId'] as String,
        hash: json['hash'] as String,
        hashAnterior: json['hashAnterior'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'ocorridoEm': ocorridoEm.toIso8601String(),
        'autor': autor,
        'autorTipo': autorTipo.paraJson(),
        'acao': acao,
        'entidade': entidade,
        'entidadeId': entidadeId == null ? null : entidadeId!,
        'resumo': resumo,
        'ip': ip == null ? null : ip!,
        'requestId': requestId,
        'hash': hash,
        'hashAnterior': hashAnterior,
      };

  LinhaDoTempoDeAuditoriaEventosItem copiarCom({
    String? id,
    DateTime? ocorridoEm,
    String? autor,
    LinhaDoTempoDeAuditoriaEventosItemAutorTipo? autorTipo,
    String? acao,
    String? entidade,
    String? entidadeId,
    String? resumo,
    String? ip,
    String? requestId,
    String? hash,
    String? hashAnterior,
  }) =>
      LinhaDoTempoDeAuditoriaEventosItem(
        id: id ?? this.id,
        ocorridoEm: ocorridoEm ?? this.ocorridoEm,
        autor: autor ?? this.autor,
        autorTipo: autorTipo ?? this.autorTipo,
        acao: acao ?? this.acao,
        entidade: entidade ?? this.entidade,
        entidadeId: entidadeId ?? this.entidadeId,
        resumo: resumo ?? this.resumo,
        ip: ip ?? this.ip,
        requestId: requestId ?? this.requestId,
        hash: hash ?? this.hash,
        hashAnterior: hashAnterior ?? this.hashAnterior,
      );
}

class LinhaDoTempoDeAuditoriaQuebrasItem {
  const LinhaDoTempoDeAuditoriaQuebrasItem({
    required this.id,
    required this.motivo,
  });

  final String id;
  final String motivo;

  factory LinhaDoTempoDeAuditoriaQuebrasItem.deJson(Map<String, dynamic> json) => LinhaDoTempoDeAuditoriaQuebrasItem(
        id: json['id'] as String,
        motivo: json['motivo'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'motivo': motivo,
      };

  LinhaDoTempoDeAuditoriaQuebrasItem copiarCom({
    String? id,
    String? motivo,
  }) =>
      LinhaDoTempoDeAuditoriaQuebrasItem(
        id: id ?? this.id,
        motivo: motivo ?? this.motivo,
      );
}

class LinkDoBoleto {
  const LinkDoBoleto({
    required this.url,
    required this.expiraEmSegundos,
  });

  final String url;
  final int expiraEmSegundos;

  factory LinkDoBoleto.deJson(Map<String, dynamic> json) => LinkDoBoleto(
        url: json['url'] as String,
        expiraEmSegundos: (json['expiraEmSegundos'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'url': url,
        'expiraEmSegundos': expiraEmSegundos,
      };

  LinkDoBoleto copiarCom({
    String? url,
    int? expiraEmSegundos,
  }) =>
      LinkDoBoleto(
        url: url ?? this.url,
        expiraEmSegundos: expiraEmSegundos ?? this.expiraEmSegundos,
      );
}

class LinkExterno {
  const LinkExterno({
    required this.tipo,
    required this.rotulo,
    required this.url,
    required this.abrirNoNavegadorDoSistema,
  });

  final LinkExternoTipo tipo;
  final String rotulo;
  final String url;
  final bool abrirNoNavegadorDoSistema;

  factory LinkExterno.deJson(Map<String, dynamic> json) => LinkExterno(
        tipo: LinkExternoTipo.deJson(json['tipo'] as String),
        rotulo: json['rotulo'] as String,
        url: json['url'] as String,
        abrirNoNavegadorDoSistema: json['abrirNoNavegadorDoSistema'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'tipo': tipo.paraJson(),
        'rotulo': rotulo,
        'url': url,
        'abrirNoNavegadorDoSistema': abrirNoNavegadorDoSistema,
      };

  LinkExterno copiarCom({
    LinkExternoTipo? tipo,
    String? rotulo,
    String? url,
    bool? abrirNoNavegadorDoSistema,
  }) =>
      LinkExterno(
        tipo: tipo ?? this.tipo,
        rotulo: rotulo ?? this.rotulo,
        url: url ?? this.url,
        abrirNoNavegadorDoSistema: abrirNoNavegadorDoSistema ?? this.abrirNoNavegadorDoSistema,
      );
}

class LinksDoApp {
  const LinksDoApp({
    required this.links,
    required this.podePedirAvaliacao,
    this.motivoSemAvaliacao,
  });

  final List<LinkExterno> links;
  final bool podePedirAvaliacao;
  final String? motivoSemAvaliacao;

  factory LinksDoApp.deJson(Map<String, dynamic> json) => LinksDoApp(
        links: (json['links'] as List<dynamic>).map((e) => LinkExterno.deJson(e as Map<String, dynamic>)).toList(),
        podePedirAvaliacao: json['podePedirAvaliacao'] as bool,
        motivoSemAvaliacao: json['motivoSemAvaliacao'] == null ? null : json['motivoSemAvaliacao'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'links': links.map((e) => e.paraJson()).toList(),
        'podePedirAvaliacao': podePedirAvaliacao,
        'motivoSemAvaliacao': motivoSemAvaliacao == null ? null : motivoSemAvaliacao!,
      };

  LinksDoApp copiarCom({
    List<LinkExterno>? links,
    bool? podePedirAvaliacao,
    String? motivoSemAvaliacao,
  }) =>
      LinksDoApp(
        links: links ?? this.links,
        podePedirAvaliacao: podePedirAvaliacao ?? this.podePedirAvaliacao,
        motivoSemAvaliacao: motivoSemAvaliacao ?? this.motivoSemAvaliacao,
      );
}

class ListaDeFaturas {
  const ListaDeFaturas({
    required this.faturas,
    required this.simulado,
  });

  final List<Fatura> faturas;
  final bool simulado;

  factory ListaDeFaturas.deJson(Map<String, dynamic> json) => ListaDeFaturas(
        faturas: (json['faturas'] as List<dynamic>).map((e) => Fatura.deJson(e as Map<String, dynamic>)).toList(),
        simulado: json['simulado'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'faturas': faturas.map((e) => e.paraJson()).toList(),
        'simulado': simulado,
      };

  ListaDeFaturas copiarCom({
    List<Fatura>? faturas,
    bool? simulado,
  }) =>
      ListaDeFaturas(
        faturas: faturas ?? this.faturas,
        simulado: simulado ?? this.simulado,
      );
}

class LoginAtendente {
  const LoginAtendente({
    required this.email,
    required this.senha,
    this.totp,
  });

  final String email;
  final String senha;
  final String? totp;

  factory LoginAtendente.deJson(Map<String, dynamic> json) => LoginAtendente(
        email: json['email'] as String,
        senha: json['senha'] as String,
        totp: json['totp'] == null ? null : json['totp'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'email': email,
        'senha': senha,
        'totp': totp == null ? null : totp!,
      };

  LoginAtendente copiarCom({
    String? email,
    String? senha,
    String? totp,
  }) =>
      LoginAtendente(
        email: email ?? this.email,
        senha: senha ?? this.senha,
        totp: totp ?? this.totp,
      );
}

class LoginParceiro {
  const LoginParceiro({
    required this.email,
    required this.senha,
  });

  final String email;
  final String senha;

  factory LoginParceiro.deJson(Map<String, dynamic> json) => LoginParceiro(
        email: json['email'] as String,
        senha: json['senha'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'email': email,
        'senha': senha,
      };

  LoginParceiro copiarCom({
    String? email,
    String? senha,
  }) =>
      LoginParceiro(
        email: email ?? this.email,
        senha: senha ?? this.senha,
      );
}

class MarcarComoLidas {
  const MarcarComoLidas({
    required this.mensagemIds,
  });

  final List<String> mensagemIds;

  factory MarcarComoLidas.deJson(Map<String, dynamic> json) => MarcarComoLidas(
        mensagemIds: (json['mensagemIds'] as List<dynamic>).map((e) => e as String).toList(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'mensagemIds': mensagemIds.map((e) => e).toList(),
      };

  MarcarComoLidas copiarCom({
    List<String>? mensagemIds,
  }) =>
      MarcarComoLidas(
        mensagemIds: mensagemIds ?? this.mensagemIds,
      );
}

class Mensagem {
  const Mensagem({
    required this.id,
    required this.chamadoId,
    required this.tipo,
    required this.remetente,
    this.remetenteNome,
    this.texto,
    required this.midias,
    this.idNoApp,
    required this.criadaEm,
    this.lidaEm,
  });

  final String id;
  final String chamadoId;
  final TipoMensagem tipo;
  final Remetente remetente;
  final String? remetenteNome;
  final String? texto;
  final List<MidiaDaMensagem> midias;
  final String? idNoApp;
  final DateTime criadaEm;
  final DateTime? lidaEm;

  factory Mensagem.deJson(Map<String, dynamic> json) => Mensagem(
        id: json['id'] as String,
        chamadoId: json['chamadoId'] as String,
        tipo: TipoMensagem.deJson(json['tipo'] as String),
        remetente: Remetente.deJson(json['remetente'] as String),
        remetenteNome: json['remetenteNome'] == null ? null : json['remetenteNome'] as String,
        texto: json['texto'] == null ? null : json['texto'] as String,
        midias: json['midias'] == null ? const [] : (json['midias'] as List<dynamic>).map((e) => MidiaDaMensagem.deJson(e as Map<String, dynamic>)).toList(),
        idNoApp: json['idNoApp'] == null ? null : json['idNoApp'] as String,
        criadaEm: DateTime.parse(json['criadaEm'] as String),
        lidaEm: json['lidaEm'] == null ? null : DateTime.parse(json['lidaEm'] as String),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'chamadoId': chamadoId,
        'tipo': tipo.paraJson(),
        'remetente': remetente.paraJson(),
        'remetenteNome': remetenteNome == null ? null : remetenteNome!,
        'texto': texto == null ? null : texto!,
        'midias': midias.map((e) => e.paraJson()).toList(),
        'idNoApp': idNoApp == null ? null : idNoApp!,
        'criadaEm': criadaEm.toIso8601String(),
        'lidaEm': lidaEm == null ? null : lidaEm!.toIso8601String(),
      };

  Mensagem copiarCom({
    String? id,
    String? chamadoId,
    TipoMensagem? tipo,
    Remetente? remetente,
    String? remetenteNome,
    String? texto,
    List<MidiaDaMensagem>? midias,
    String? idNoApp,
    DateTime? criadaEm,
    DateTime? lidaEm,
  }) =>
      Mensagem(
        id: id ?? this.id,
        chamadoId: chamadoId ?? this.chamadoId,
        tipo: tipo ?? this.tipo,
        remetente: remetente ?? this.remetente,
        remetenteNome: remetenteNome ?? this.remetenteNome,
        texto: texto ?? this.texto,
        midias: midias ?? this.midias,
        idNoApp: idNoApp ?? this.idNoApp,
        criadaEm: criadaEm ?? this.criadaEm,
        lidaEm: lidaEm ?? this.lidaEm,
      );
}

class MidiaConfirmada {
  const MidiaConfirmada({
    required this.id,
    required this.mime,
    required this.tamanhoBytes,
    required this.sha256,
    required this.jaExistia,
    required this.liberada,
  });

  final String id;
  final String mime;
  final int tamanhoBytes;
  final String sha256;
  final bool jaExistia;
  final bool liberada;

  factory MidiaConfirmada.deJson(Map<String, dynamic> json) => MidiaConfirmada(
        id: json['id'] as String,
        mime: json['mime'] as String,
        tamanhoBytes: (json['tamanhoBytes'] as num).toInt(),
        sha256: json['sha256'] as String,
        jaExistia: json['jaExistia'] as bool,
        liberada: json['liberada'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'mime': mime,
        'tamanhoBytes': tamanhoBytes,
        'sha256': sha256,
        'jaExistia': jaExistia,
        'liberada': liberada,
      };

  MidiaConfirmada copiarCom({
    String? id,
    String? mime,
    int? tamanhoBytes,
    String? sha256,
    bool? jaExistia,
    bool? liberada,
  }) =>
      MidiaConfirmada(
        id: id ?? this.id,
        mime: mime ?? this.mime,
        tamanhoBytes: tamanhoBytes ?? this.tamanhoBytes,
        sha256: sha256 ?? this.sha256,
        jaExistia: jaExistia ?? this.jaExistia,
        liberada: liberada ?? this.liberada,
      );
}

class MidiaDaMensagem {
  const MidiaDaMensagem({
    required this.id,
    required this.mime,
    required this.tamanhoBytes,
    this.url,
    this.urlMiniatura,
    required this.liberada,
  });

  final String id;
  final String mime;
  final int tamanhoBytes;
  final String? url;
  final String? urlMiniatura;
  final bool liberada;

  factory MidiaDaMensagem.deJson(Map<String, dynamic> json) => MidiaDaMensagem(
        id: json['id'] as String,
        mime: json['mime'] as String,
        tamanhoBytes: (json['tamanhoBytes'] as num).toInt(),
        url: json['url'] == null ? null : json['url'] as String,
        urlMiniatura: json['urlMiniatura'] == null ? null : json['urlMiniatura'] as String,
        liberada: json['liberada'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'mime': mime,
        'tamanhoBytes': tamanhoBytes,
        'url': url == null ? null : url!,
        'urlMiniatura': urlMiniatura == null ? null : urlMiniatura!,
        'liberada': liberada,
      };

  MidiaDaMensagem copiarCom({
    String? id,
    String? mime,
    int? tamanhoBytes,
    String? url,
    String? urlMiniatura,
    bool? liberada,
  }) =>
      MidiaDaMensagem(
        id: id ?? this.id,
        mime: mime ?? this.mime,
        tamanhoBytes: tamanhoBytes ?? this.tamanhoBytes,
        url: url ?? this.url,
        urlMiniatura: urlMiniatura ?? this.urlMiniatura,
        liberada: liberada ?? this.liberada,
      );
}

class OfertaDoClube {
  const OfertaDoClube({
    required this.id,
    required this.parceiroId,
    required this.parceiro,
    required this.categoria,
    this.logoUrl,
    this.siteUrl,
    required this.titulo,
    required this.regrasMd,
    required this.tipoDesconto,
    required this.valorDesconto,
    required this.selo,
    required this.terminaEm,
    this.restantes,
    required this.podeResgatar,
    this.impedimento,
    this.cupomId,
  });

  final String id;
  final String parceiroId;
  final String parceiro;
  final OfertaDoClubeCategoria categoria;
  final String? logoUrl;
  final String? siteUrl;
  final String titulo;
  final String regrasMd;
  final OfertaDoClubeTipoDesconto tipoDesconto;
  final int valorDesconto;
  final String selo;
  final DateTime terminaEm;
  final int? restantes;
  final bool podeResgatar;
  final OfertaDoClubeImpedimento? impedimento;
  final String? cupomId;

  factory OfertaDoClube.deJson(Map<String, dynamic> json) => OfertaDoClube(
        id: json['id'] as String,
        parceiroId: json['parceiroId'] as String,
        parceiro: json['parceiro'] as String,
        categoria: OfertaDoClubeCategoria.deJson(json['categoria'] as String),
        logoUrl: json['logoUrl'] == null ? null : json['logoUrl'] as String,
        siteUrl: json['siteUrl'] == null ? null : json['siteUrl'] as String,
        titulo: json['titulo'] as String,
        regrasMd: json['regrasMd'] as String,
        tipoDesconto: OfertaDoClubeTipoDesconto.deJson(json['tipoDesconto'] as String),
        valorDesconto: (json['valorDesconto'] as num).toInt(),
        selo: json['selo'] as String,
        terminaEm: DateTime.parse(json['terminaEm'] as String),
        restantes: json['restantes'] == null ? null : (json['restantes'] as num).toInt(),
        podeResgatar: json['podeResgatar'] as bool,
        impedimento: json['impedimento'] == null ? null : OfertaDoClubeImpedimento.deJson(json['impedimento'] as String),
        cupomId: json['cupomId'] == null ? null : json['cupomId'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'parceiroId': parceiroId,
        'parceiro': parceiro,
        'categoria': categoria.paraJson(),
        'logoUrl': logoUrl == null ? null : logoUrl!,
        'siteUrl': siteUrl == null ? null : siteUrl!,
        'titulo': titulo,
        'regrasMd': regrasMd,
        'tipoDesconto': tipoDesconto.paraJson(),
        'valorDesconto': valorDesconto,
        'selo': selo,
        'terminaEm': terminaEm.toIso8601String(),
        'restantes': restantes == null ? null : restantes!,
        'podeResgatar': podeResgatar,
        'impedimento': impedimento == null ? null : impedimento!.paraJson(),
        'cupomId': cupomId == null ? null : cupomId!,
      };

  OfertaDoClube copiarCom({
    String? id,
    String? parceiroId,
    String? parceiro,
    OfertaDoClubeCategoria? categoria,
    String? logoUrl,
    String? siteUrl,
    String? titulo,
    String? regrasMd,
    OfertaDoClubeTipoDesconto? tipoDesconto,
    int? valorDesconto,
    String? selo,
    DateTime? terminaEm,
    int? restantes,
    bool? podeResgatar,
    OfertaDoClubeImpedimento? impedimento,
    String? cupomId,
  }) =>
      OfertaDoClube(
        id: id ?? this.id,
        parceiroId: parceiroId ?? this.parceiroId,
        parceiro: parceiro ?? this.parceiro,
        categoria: categoria ?? this.categoria,
        logoUrl: logoUrl ?? this.logoUrl,
        siteUrl: siteUrl ?? this.siteUrl,
        titulo: titulo ?? this.titulo,
        regrasMd: regrasMd ?? this.regrasMd,
        tipoDesconto: tipoDesconto ?? this.tipoDesconto,
        valorDesconto: valorDesconto ?? this.valorDesconto,
        selo: selo ?? this.selo,
        terminaEm: terminaEm ?? this.terminaEm,
        restantes: restantes ?? this.restantes,
        podeResgatar: podeResgatar ?? this.podeResgatar,
        impedimento: impedimento ?? this.impedimento,
        cupomId: cupomId ?? this.cupomId,
      );
}

class OfertaDoParceiro {
  const OfertaDoParceiro({
    required this.id,
    required this.titulo,
    required this.selo,
    required this.status,
    required this.comecaEm,
    required this.terminaEm,
    this.cotaTotal,
    required this.emitidos,
    required this.resgatados,
    required this.conversao,
  });

  final String id;
  final String titulo;
  final String selo;
  final OfertaDoParceiroStatus status;
  final DateTime comecaEm;
  final DateTime terminaEm;
  final int? cotaTotal;
  final int emitidos;
  final int resgatados;
  final int conversao;

  factory OfertaDoParceiro.deJson(Map<String, dynamic> json) => OfertaDoParceiro(
        id: json['id'] as String,
        titulo: json['titulo'] as String,
        selo: json['selo'] as String,
        status: OfertaDoParceiroStatus.deJson(json['status'] as String),
        comecaEm: DateTime.parse(json['comecaEm'] as String),
        terminaEm: DateTime.parse(json['terminaEm'] as String),
        cotaTotal: json['cotaTotal'] == null ? null : (json['cotaTotal'] as num).toInt(),
        emitidos: (json['emitidos'] as num).toInt(),
        resgatados: (json['resgatados'] as num).toInt(),
        conversao: (json['conversao'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'titulo': titulo,
        'selo': selo,
        'status': status.paraJson(),
        'comecaEm': comecaEm.toIso8601String(),
        'terminaEm': terminaEm.toIso8601String(),
        'cotaTotal': cotaTotal == null ? null : cotaTotal!,
        'emitidos': emitidos,
        'resgatados': resgatados,
        'conversao': conversao,
      };

  OfertaDoParceiro copiarCom({
    String? id,
    String? titulo,
    String? selo,
    OfertaDoParceiroStatus? status,
    DateTime? comecaEm,
    DateTime? terminaEm,
    int? cotaTotal,
    int? emitidos,
    int? resgatados,
    int? conversao,
  }) =>
      OfertaDoParceiro(
        id: id ?? this.id,
        titulo: titulo ?? this.titulo,
        selo: selo ?? this.selo,
        status: status ?? this.status,
        comecaEm: comecaEm ?? this.comecaEm,
        terminaEm: terminaEm ?? this.terminaEm,
        cotaTotal: cotaTotal ?? this.cotaTotal,
        emitidos: emitidos ?? this.emitidos,
        resgatados: resgatados ?? this.resgatados,
        conversao: conversao ?? this.conversao,
      );
}

class OrigemDaConexao {
  const OrigemDaConexao({
    this.naRedeDaUpdown,
  });

  final bool? naRedeDaUpdown;

  factory OrigemDaConexao.deJson(Map<String, dynamic> json) => OrigemDaConexao(
        naRedeDaUpdown: json['naRedeDaUpdown'] == null ? null : json['naRedeDaUpdown'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'naRedeDaUpdown': naRedeDaUpdown == null ? null : naRedeDaUpdown!,
      };

  OrigemDaConexao copiarCom({
    bool? naRedeDaUpdown,
  }) =>
      OrigemDaConexao(
        naRedeDaUpdown: naRedeDaUpdown ?? this.naRedeDaUpdown,
      );
}

class PainelDeIndicacao {
  const PainelDeIndicacao({
    required this.codigo,
    required this.link,
    required this.mensagemParaCompartilhar,
    required this.recompensaPorIndicacaoCentavos,
    required this.enviadas,
    required this.convertidas,
    required this.creditoTotalCentavos,
    required this.creditoPendenteCentavos,
    required this.restantesNoPeriodo,
    required this.limiteNoPeriodo,
    required this.indicacoes,
    required this.regrasMd,
  });

  final String codigo;
  final String link;
  final String mensagemParaCompartilhar;
  final int recompensaPorIndicacaoCentavos;
  final int enviadas;
  final int convertidas;
  final int creditoTotalCentavos;
  final int creditoPendenteCentavos;
  final int restantesNoPeriodo;
  final int limiteNoPeriodo;
  final List<Indicacao> indicacoes;
  final String regrasMd;

  factory PainelDeIndicacao.deJson(Map<String, dynamic> json) => PainelDeIndicacao(
        codigo: json['codigo'] as String,
        link: json['link'] as String,
        mensagemParaCompartilhar: json['mensagemParaCompartilhar'] as String,
        recompensaPorIndicacaoCentavos: (json['recompensaPorIndicacaoCentavos'] as num).toInt(),
        enviadas: (json['enviadas'] as num).toInt(),
        convertidas: (json['convertidas'] as num).toInt(),
        creditoTotalCentavos: (json['creditoTotalCentavos'] as num).toInt(),
        creditoPendenteCentavos: (json['creditoPendenteCentavos'] as num).toInt(),
        restantesNoPeriodo: (json['restantesNoPeriodo'] as num).toInt(),
        limiteNoPeriodo: (json['limiteNoPeriodo'] as num).toInt(),
        indicacoes: (json['indicacoes'] as List<dynamic>).map((e) => Indicacao.deJson(e as Map<String, dynamic>)).toList(),
        regrasMd: json['regrasMd'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'codigo': codigo,
        'link': link,
        'mensagemParaCompartilhar': mensagemParaCompartilhar,
        'recompensaPorIndicacaoCentavos': recompensaPorIndicacaoCentavos,
        'enviadas': enviadas,
        'convertidas': convertidas,
        'creditoTotalCentavos': creditoTotalCentavos,
        'creditoPendenteCentavos': creditoPendenteCentavos,
        'restantesNoPeriodo': restantesNoPeriodo,
        'limiteNoPeriodo': limiteNoPeriodo,
        'indicacoes': indicacoes.map((e) => e.paraJson()).toList(),
        'regrasMd': regrasMd,
      };

  PainelDeIndicacao copiarCom({
    String? codigo,
    String? link,
    String? mensagemParaCompartilhar,
    int? recompensaPorIndicacaoCentavos,
    int? enviadas,
    int? convertidas,
    int? creditoTotalCentavos,
    int? creditoPendenteCentavos,
    int? restantesNoPeriodo,
    int? limiteNoPeriodo,
    List<Indicacao>? indicacoes,
    String? regrasMd,
  }) =>
      PainelDeIndicacao(
        codigo: codigo ?? this.codigo,
        link: link ?? this.link,
        mensagemParaCompartilhar: mensagemParaCompartilhar ?? this.mensagemParaCompartilhar,
        recompensaPorIndicacaoCentavos: recompensaPorIndicacaoCentavos ?? this.recompensaPorIndicacaoCentavos,
        enviadas: enviadas ?? this.enviadas,
        convertidas: convertidas ?? this.convertidas,
        creditoTotalCentavos: creditoTotalCentavos ?? this.creditoTotalCentavos,
        creditoPendenteCentavos: creditoPendenteCentavos ?? this.creditoPendenteCentavos,
        restantesNoPeriodo: restantesNoPeriodo ?? this.restantesNoPeriodo,
        limiteNoPeriodo: limiteNoPeriodo ?? this.limiteNoPeriodo,
        indicacoes: indicacoes ?? this.indicacoes,
        regrasMd: regrasMd ?? this.regrasMd,
      );
}

class PainelDeServicos {
  const PainelDeServicos({
    required this.servicos,
    this.atualizadoEm,
    required this.checagemComProblema,
  });

  final List<StatusDeServico> servicos;
  final DateTime? atualizadoEm;
  final bool checagemComProblema;

  factory PainelDeServicos.deJson(Map<String, dynamic> json) => PainelDeServicos(
        servicos: (json['servicos'] as List<dynamic>).map((e) => StatusDeServico.deJson(e as Map<String, dynamic>)).toList(),
        atualizadoEm: json['atualizadoEm'] == null ? null : DateTime.parse(json['atualizadoEm'] as String),
        checagemComProblema: json['checagemComProblema'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'servicos': servicos.map((e) => e.paraJson()).toList(),
        'atualizadoEm': atualizadoEm == null ? null : atualizadoEm!.toIso8601String(),
        'checagemComProblema': checagemComProblema,
      };

  PainelDeServicos copiarCom({
    List<StatusDeServico>? servicos,
    DateTime? atualizadoEm,
    bool? checagemComProblema,
  }) =>
      PainelDeServicos(
        servicos: servicos ?? this.servicos,
        atualizadoEm: atualizadoEm ?? this.atualizadoEm,
        checagemComProblema: checagemComProblema ?? this.checagemComProblema,
      );
}

class PainelDoParceiro {
  const PainelDoParceiro({
    required this.parceiro,
    required this.categoria,
    required this.ofertas,
    required this.emitidos,
    required this.resgatados,
    required this.conversao,
  });

  final String parceiro;
  final PainelDoParceiroCategoria categoria;
  final List<OfertaDoParceiro> ofertas;
  final int emitidos;
  final int resgatados;
  final int conversao;

  factory PainelDoParceiro.deJson(Map<String, dynamic> json) => PainelDoParceiro(
        parceiro: json['parceiro'] as String,
        categoria: PainelDoParceiroCategoria.deJson(json['categoria'] as String),
        ofertas: (json['ofertas'] as List<dynamic>).map((e) => OfertaDoParceiro.deJson(e as Map<String, dynamic>)).toList(),
        emitidos: (json['emitidos'] as num).toInt(),
        resgatados: (json['resgatados'] as num).toInt(),
        conversao: (json['conversao'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'parceiro': parceiro,
        'categoria': categoria.paraJson(),
        'ofertas': ofertas.map((e) => e.paraJson()).toList(),
        'emitidos': emitidos,
        'resgatados': resgatados,
        'conversao': conversao,
      };

  PainelDoParceiro copiarCom({
    String? parceiro,
    PainelDoParceiroCategoria? categoria,
    List<OfertaDoParceiro>? ofertas,
    int? emitidos,
    int? resgatados,
    int? conversao,
  }) =>
      PainelDoParceiro(
        parceiro: parceiro ?? this.parceiro,
        categoria: categoria ?? this.categoria,
        ofertas: ofertas ?? this.ofertas,
        emitidos: emitidos ?? this.emitidos,
        resgatados: resgatados ?? this.resgatados,
        conversao: conversao ?? this.conversao,
      );
}

class PedirContatoDeVendas {
  const PedirContatoDeVendas({
    required this.planoId,
    this.observacao,
  });

  final String planoId;
  final String? observacao;

  factory PedirContatoDeVendas.deJson(Map<String, dynamic> json) => PedirContatoDeVendas(
        planoId: json['planoId'] as String,
        observacao: json['observacao'] == null ? null : json['observacao'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'planoId': planoId,
        'observacao': observacao == null ? null : observacao!,
      };

  PedirContatoDeVendas copiarCom({
    String? planoId,
    String? observacao,
  }) =>
      PedirContatoDeVendas(
        planoId: planoId ?? this.planoId,
        observacao: observacao ?? this.observacao,
      );
}

class PedirLiberacao {
  const PedirLiberacao({
    required this.confirmado,
    this.chamadoId,
  });

  final bool confirmado;
  final String? chamadoId;

  factory PedirLiberacao.deJson(Map<String, dynamic> json) => PedirLiberacao(
        confirmado: json['confirmado'] as bool,
        chamadoId: json['chamadoId'] == null ? null : json['chamadoId'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'confirmado': confirmado,
        'chamadoId': chamadoId == null ? null : chamadoId!,
      };

  PedirLiberacao copiarCom({
    bool? confirmado,
    String? chamadoId,
  }) =>
      PedirLiberacao(
        confirmado: confirmado ?? this.confirmado,
        chamadoId: chamadoId ?? this.chamadoId,
      );
}

class PedirOtp {
  const PedirOtp({
    required this.documento,
    required this.aparelho,
  });

  final String documento;
  final String aparelho;

  factory PedirOtp.deJson(Map<String, dynamic> json) => PedirOtp(
        documento: json['documento'] as String,
        aparelho: json['aparelho'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'documento': documento,
        'aparelho': aparelho,
      };

  PedirOtp copiarCom({
    String? documento,
    String? aparelho,
  }) =>
      PedirOtp(
        documento: documento ?? this.documento,
        aparelho: aparelho ?? this.aparelho,
      );
}

class PedirReboot {
  const PedirReboot({
    required this.confirmado,
    this.chamadoId,
  });

  final bool confirmado;
  final String? chamadoId;

  factory PedirReboot.deJson(Map<String, dynamic> json) => PedirReboot(
        confirmado: json['confirmado'] as bool,
        chamadoId: json['chamadoId'] == null ? null : json['chamadoId'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'confirmado': confirmado,
        'chamadoId': chamadoId == null ? null : chamadoId!,
      };

  PedirReboot copiarCom({
    bool? confirmado,
    String? chamadoId,
  }) =>
      PedirReboot(
        confirmado: confirmado ?? this.confirmado,
        chamadoId: chamadoId ?? this.chamadoId,
      );
}

class PedirUpload {
  const PedirUpload({
    required this.mime,
    required this.tamanhoBytes,
    this.nomeOriginal,
    this.chamadoId,
  });

  final PedirUploadMime mime;
  final int tamanhoBytes;
  final String? nomeOriginal;
  final String? chamadoId;

  factory PedirUpload.deJson(Map<String, dynamic> json) => PedirUpload(
        mime: PedirUploadMime.deJson(json['mime'] as String),
        tamanhoBytes: (json['tamanhoBytes'] as num).toInt(),
        nomeOriginal: json['nomeOriginal'] == null ? null : json['nomeOriginal'] as String,
        chamadoId: json['chamadoId'] == null ? null : json['chamadoId'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'mime': mime.paraJson(),
        'tamanhoBytes': tamanhoBytes,
        'nomeOriginal': nomeOriginal == null ? null : nomeOriginal!,
        'chamadoId': chamadoId == null ? null : chamadoId!,
      };

  PedirUpload copiarCom({
    PedirUploadMime? mime,
    int? tamanhoBytes,
    String? nomeOriginal,
    String? chamadoId,
  }) =>
      PedirUpload(
        mime: mime ?? this.mime,
        tamanhoBytes: tamanhoBytes ?? this.tamanhoBytes,
        nomeOriginal: nomeOriginal ?? this.nomeOriginal,
        chamadoId: chamadoId ?? this.chamadoId,
      );
}

class PingDeVelocidade {
  const PingDeVelocidade({
    required this.servidor,
    required this.maximoDownloadBytes,
    required this.maximoUploadBytes,
  });

  final String servidor;
  final int maximoDownloadBytes;
  final int maximoUploadBytes;

  factory PingDeVelocidade.deJson(Map<String, dynamic> json) => PingDeVelocidade(
        servidor: json['servidor'] as String,
        maximoDownloadBytes: (json['maximoDownloadBytes'] as num).toInt(),
        maximoUploadBytes: (json['maximoUploadBytes'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'servidor': servidor,
        'maximoDownloadBytes': maximoDownloadBytes,
        'maximoUploadBytes': maximoUploadBytes,
      };

  PingDeVelocidade copiarCom({
    String? servidor,
    int? maximoDownloadBytes,
    int? maximoUploadBytes,
  }) =>
      PingDeVelocidade(
        servidor: servidor ?? this.servidor,
        maximoDownloadBytes: maximoDownloadBytes ?? this.maximoDownloadBytes,
        maximoUploadBytes: maximoUploadBytes ?? this.maximoUploadBytes,
      );
}

class PixDaFatura {
  const PixDaFatura({
    required this.copiaECola,
    this.qrCodePngBase64,
    required this.valorCentavos,
    required this.simulado,
  });

  final String copiaECola;
  final String? qrCodePngBase64;
  final int valorCentavos;
  final bool simulado;

  factory PixDaFatura.deJson(Map<String, dynamic> json) => PixDaFatura(
        copiaECola: json['copiaECola'] as String,
        qrCodePngBase64: json['qrCodePngBase64'] == null ? null : json['qrCodePngBase64'] as String,
        valorCentavos: (json['valorCentavos'] as num).toInt(),
        simulado: json['simulado'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'copiaECola': copiaECola,
        'qrCodePngBase64': qrCodePngBase64 == null ? null : qrCodePngBase64!,
        'valorCentavos': valorCentavos,
        'simulado': simulado,
      };

  PixDaFatura copiarCom({
    String? copiaECola,
    String? qrCodePngBase64,
    int? valorCentavos,
    bool? simulado,
  }) =>
      PixDaFatura(
        copiaECola: copiaECola ?? this.copiaECola,
        qrCodePngBase64: qrCodePngBase64 ?? this.qrCodePngBase64,
        valorCentavos: valorCentavos ?? this.valorCentavos,
        simulado: simulado ?? this.simulado,
      );
}

class PlanoDaVitrine {
  const PlanoDaVitrine({
    required this.id,
    required this.nome,
    this.subtitulo,
    required this.descidaMbps,
    required this.subidaMbps,
    required this.mensalidadeCentavos,
    required this.destaques,
    required this.ehOMeu,
    required this.ehUpgrade,
  });

  final String id;
  final String nome;
  final String? subtitulo;
  final int descidaMbps;
  final int subidaMbps;
  final int mensalidadeCentavos;
  final List<String> destaques;
  final bool ehOMeu;
  final bool ehUpgrade;

  factory PlanoDaVitrine.deJson(Map<String, dynamic> json) => PlanoDaVitrine(
        id: json['id'] as String,
        nome: json['nome'] as String,
        subtitulo: json['subtitulo'] == null ? null : json['subtitulo'] as String,
        descidaMbps: (json['descidaMbps'] as num).toInt(),
        subidaMbps: (json['subidaMbps'] as num).toInt(),
        mensalidadeCentavos: (json['mensalidadeCentavos'] as num).toInt(),
        destaques: (json['destaques'] as List<dynamic>).map((e) => e as String).toList(),
        ehOMeu: json['ehOMeu'] as bool,
        ehUpgrade: json['ehUpgrade'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'nome': nome,
        'subtitulo': subtitulo == null ? null : subtitulo!,
        'descidaMbps': descidaMbps,
        'subidaMbps': subidaMbps,
        'mensalidadeCentavos': mensalidadeCentavos,
        'destaques': destaques.map((e) => e).toList(),
        'ehOMeu': ehOMeu,
        'ehUpgrade': ehUpgrade,
      };

  PlanoDaVitrine copiarCom({
    String? id,
    String? nome,
    String? subtitulo,
    int? descidaMbps,
    int? subidaMbps,
    int? mensalidadeCentavos,
    List<String>? destaques,
    bool? ehOMeu,
    bool? ehUpgrade,
  }) =>
      PlanoDaVitrine(
        id: id ?? this.id,
        nome: nome ?? this.nome,
        subtitulo: subtitulo ?? this.subtitulo,
        descidaMbps: descidaMbps ?? this.descidaMbps,
        subidaMbps: subidaMbps ?? this.subidaMbps,
        mensalidadeCentavos: mensalidadeCentavos ?? this.mensalidadeCentavos,
        destaques: destaques ?? this.destaques,
        ehOMeu: ehOMeu ?? this.ehOMeu,
        ehUpgrade: ehUpgrade ?? this.ehUpgrade,
      );
}

class ProvaDoSorteio {
  const ProvaDoSorteio({
    required this.algoritmo,
    required this.commitHash,
    required this.commitPublicadoEm,
    required this.seed,
    required this.seedReveladoEm,
    required this.snapshotSha256,
    required this.snapshotTiradoEm,
    required this.entropia,
    required this.entropiaFonte,
    required this.entropiaPublicadaEm,
    required this.mensagem,
    required this.hmacHex,
    required this.n,
    required this.restoDecimal,
    required this.bilheteVencedor,
  });

  final String algoritmo;
  final String commitHash;
  final DateTime commitPublicadoEm;
  final String seed;
  final DateTime seedReveladoEm;
  final String snapshotSha256;
  final DateTime snapshotTiradoEm;
  final String entropia;
  final String entropiaFonte;
  final DateTime entropiaPublicadaEm;
  final String mensagem;
  final String hmacHex;
  final int n;
  final String restoDecimal;
  final int bilheteVencedor;

  factory ProvaDoSorteio.deJson(Map<String, dynamic> json) => ProvaDoSorteio(
        algoritmo: json['algoritmo'] as String,
        commitHash: json['commitHash'] as String,
        commitPublicadoEm: DateTime.parse(json['commitPublicadoEm'] as String),
        seed: json['seed'] as String,
        seedReveladoEm: DateTime.parse(json['seedReveladoEm'] as String),
        snapshotSha256: json['snapshotSha256'] as String,
        snapshotTiradoEm: DateTime.parse(json['snapshotTiradoEm'] as String),
        entropia: json['entropia'] as String,
        entropiaFonte: json['entropiaFonte'] as String,
        entropiaPublicadaEm: DateTime.parse(json['entropiaPublicadaEm'] as String),
        mensagem: json['mensagem'] as String,
        hmacHex: json['hmacHex'] as String,
        n: (json['n'] as num).toInt(),
        restoDecimal: json['restoDecimal'] as String,
        bilheteVencedor: (json['bilheteVencedor'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'algoritmo': algoritmo,
        'commitHash': commitHash,
        'commitPublicadoEm': commitPublicadoEm.toIso8601String(),
        'seed': seed,
        'seedReveladoEm': seedReveladoEm.toIso8601String(),
        'snapshotSha256': snapshotSha256,
        'snapshotTiradoEm': snapshotTiradoEm.toIso8601String(),
        'entropia': entropia,
        'entropiaFonte': entropiaFonte,
        'entropiaPublicadaEm': entropiaPublicadaEm.toIso8601String(),
        'mensagem': mensagem,
        'hmacHex': hmacHex,
        'n': n,
        'restoDecimal': restoDecimal,
        'bilheteVencedor': bilheteVencedor,
      };

  ProvaDoSorteio copiarCom({
    String? algoritmo,
    String? commitHash,
    DateTime? commitPublicadoEm,
    String? seed,
    DateTime? seedReveladoEm,
    String? snapshotSha256,
    DateTime? snapshotTiradoEm,
    String? entropia,
    String? entropiaFonte,
    DateTime? entropiaPublicadaEm,
    String? mensagem,
    String? hmacHex,
    int? n,
    String? restoDecimal,
    int? bilheteVencedor,
  }) =>
      ProvaDoSorteio(
        algoritmo: algoritmo ?? this.algoritmo,
        commitHash: commitHash ?? this.commitHash,
        commitPublicadoEm: commitPublicadoEm ?? this.commitPublicadoEm,
        seed: seed ?? this.seed,
        seedReveladoEm: seedReveladoEm ?? this.seedReveladoEm,
        snapshotSha256: snapshotSha256 ?? this.snapshotSha256,
        snapshotTiradoEm: snapshotTiradoEm ?? this.snapshotTiradoEm,
        entropia: entropia ?? this.entropia,
        entropiaFonte: entropiaFonte ?? this.entropiaFonte,
        entropiaPublicadaEm: entropiaPublicadaEm ?? this.entropiaPublicadaEm,
        mensagem: mensagem ?? this.mensagem,
        hmacHex: hmacHex ?? this.hmacHex,
        n: n ?? this.n,
        restoDecimal: restoDecimal ?? this.restoDecimal,
        bilheteVencedor: bilheteVencedor ?? this.bilheteVencedor,
      );
}

class RedeWifi {
  const RedeWifi({
    required this.faixa,
    this.ssid,
    this.senha,
  });

  final String faixa;
  final String? ssid;
  final String? senha;

  factory RedeWifi.deJson(Map<String, dynamic> json) => RedeWifi(
        faixa: json['faixa'] as String,
        ssid: json['ssid'] == null ? null : json['ssid'] as String,
        senha: json['senha'] == null ? null : json['senha'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'faixa': faixa,
        'ssid': ssid == null ? null : ssid!,
        'senha': senha == null ? null : senha!,
      };

  RedeWifi copiarCom({
    String? faixa,
    String? ssid,
    String? senha,
  }) =>
      RedeWifi(
        faixa: faixa ?? this.faixa,
        ssid: ssid ?? this.ssid,
        senha: senha ?? this.senha,
      );
}

class RegistrarIndicacao {
  const RegistrarIndicacao({
    required this.documento,
    this.endereco,
    this.nome,
  });

  final String documento;
  final String? endereco;
  final String? nome;

  factory RegistrarIndicacao.deJson(Map<String, dynamic> json) => RegistrarIndicacao(
        documento: json['documento'] as String,
        endereco: json['endereco'] == null ? null : json['endereco'] as String,
        nome: json['nome'] == null ? null : json['nome'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'documento': documento,
        'endereco': endereco == null ? null : endereco!,
        'nome': nome == null ? null : nome!,
      };

  RegistrarIndicacao copiarCom({
    String? documento,
    String? endereco,
    String? nome,
  }) =>
      RegistrarIndicacao(
        documento: documento ?? this.documento,
        endereco: endereco ?? this.endereco,
        nome: nome ?? this.nome,
      );
}

class RegistrarPush {
  const RegistrarPush({
    this.token,
  });

  final String? token;

  factory RegistrarPush.deJson(Map<String, dynamic> json) => RegistrarPush(
        token: json['token'] == null ? null : json['token'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'token': token == null ? null : token!,
      };

  RegistrarPush copiarCom({
    String? token,
  }) =>
      RegistrarPush(
        token: token ?? this.token,
      );
}

class RenovarSessao {
  const RenovarSessao({
    required this.refreshToken,
  });

  final String refreshToken;

  factory RenovarSessao.deJson(Map<String, dynamic> json) => RenovarSessao(
        refreshToken: json['refreshToken'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'refreshToken': refreshToken,
      };

  RenovarSessao copiarCom({
    String? refreshToken,
  }) =>
      RenovarSessao(
        refreshToken: refreshToken ?? this.refreshToken,
      );
}

class ResgatarCupom {
  const ResgatarCupom({
    required this.aceitoRegras,
  });

  final bool aceitoRegras;

  factory ResgatarCupom.deJson(Map<String, dynamic> json) => ResgatarCupom(
        aceitoRegras: json['aceitoRegras'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'aceitoRegras': aceitoRegras,
      };

  ResgatarCupom copiarCom({
    bool? aceitoRegras,
  }) =>
      ResgatarCupom(
        aceitoRegras: aceitoRegras ?? this.aceitoRegras,
      );
}

class RespostaPedirOtp {
  const RespostaPedirOtp({
    required this.enviado,
    required this.destinoMascarado,
    required this.expiraEmSegundos,
  });

  final bool enviado;
  final String destinoMascarado;
  final int expiraEmSegundos;

  factory RespostaPedirOtp.deJson(Map<String, dynamic> json) => RespostaPedirOtp(
        enviado: json['enviado'] as bool,
        destinoMascarado: json['destinoMascarado'] as String,
        expiraEmSegundos: (json['expiraEmSegundos'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'enviado': enviado,
        'destinoMascarado': destinoMascarado,
        'expiraEmSegundos': expiraEmSegundos,
      };

  RespostaPedirOtp copiarCom({
    bool? enviado,
    String? destinoMascarado,
    int? expiraEmSegundos,
  }) =>
      RespostaPedirOtp(
        enviado: enviado ?? this.enviado,
        destinoMascarado: destinoMascarado ?? this.destinoMascarado,
        expiraEmSegundos: expiraEmSegundos ?? this.expiraEmSegundos,
      );
}

class RespostaSaude {
  const RespostaSaude({
    required this.status,
    required this.versao,
    required this.ambiente,
    required this.emSegundos,
    required this.dependencias,
  });

  final StatusSaude status;
  final String versao;
  final String ambiente;
  final double emSegundos;
  final RespostaSaudeDependencias dependencias;

  factory RespostaSaude.deJson(Map<String, dynamic> json) => RespostaSaude(
        status: StatusSaude.deJson(json['status'] as String),
        versao: json['versao'] as String,
        ambiente: json['ambiente'] as String,
        emSegundos: (json['emSegundos'] as num).toDouble(),
        dependencias: RespostaSaudeDependencias.deJson(json['dependencias'] as Map<String, dynamic>),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'status': status.paraJson(),
        'versao': versao,
        'ambiente': ambiente,
        'emSegundos': emSegundos,
        'dependencias': dependencias.paraJson(),
      };

  RespostaSaude copiarCom({
    StatusSaude? status,
    String? versao,
    String? ambiente,
    double? emSegundos,
    RespostaSaudeDependencias? dependencias,
  }) =>
      RespostaSaude(
        status: status ?? this.status,
        versao: versao ?? this.versao,
        ambiente: ambiente ?? this.ambiente,
        emSegundos: emSegundos ?? this.emSegundos,
        dependencias: dependencias ?? this.dependencias,
      );
}

class RespostaSaudeDependencias {
  const RespostaSaudeDependencias({
    required this.postgres,
    required this.redis,
    required this.minio,
  });

  final EstadoDependencia postgres;
  final EstadoDependencia redis;
  final EstadoDependencia minio;

  factory RespostaSaudeDependencias.deJson(Map<String, dynamic> json) => RespostaSaudeDependencias(
        postgres: EstadoDependencia.deJson(json['postgres'] as Map<String, dynamic>),
        redis: EstadoDependencia.deJson(json['redis'] as Map<String, dynamic>),
        minio: EstadoDependencia.deJson(json['minio'] as Map<String, dynamic>),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'postgres': postgres.paraJson(),
        'redis': redis.paraJson(),
        'minio': minio.paraJson(),
      };

  RespostaSaudeDependencias copiarCom({
    EstadoDependencia? postgres,
    EstadoDependencia? redis,
    EstadoDependencia? minio,
  }) =>
      RespostaSaudeDependencias(
        postgres: postgres ?? this.postgres,
        redis: redis ?? this.redis,
        minio: minio ?? this.minio,
      );
}

class RevelarDocumento {
  const RevelarDocumento({
    required this.justificativa,
  });

  final String justificativa;

  factory RevelarDocumento.deJson(Map<String, dynamic> json) => RevelarDocumento(
        justificativa: json['justificativa'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'justificativa': justificativa,
      };

  RevelarDocumento copiarCom({
    String? justificativa,
  }) =>
      RevelarDocumento(
        justificativa: justificativa ?? this.justificativa,
      );
}

class SaldoDeLiberacao {
  const SaldoDeLiberacao({
    required this.podePedir,
    required this.restantesNoAno,
    required this.limiteAnual,
    this.motivo,
    this.proximaLiberacaoEm,
    this.ativaAte,
    required this.bloqueado,
    required this.simulado,
  });

  final bool podePedir;
  final int restantesNoAno;
  final int limiteAnual;
  final String? motivo;
  final DateTime? proximaLiberacaoEm;
  final DateTime? ativaAte;
  final bool bloqueado;
  final bool simulado;

  factory SaldoDeLiberacao.deJson(Map<String, dynamic> json) => SaldoDeLiberacao(
        podePedir: json['podePedir'] as bool,
        restantesNoAno: (json['restantesNoAno'] as num).toInt(),
        limiteAnual: (json['limiteAnual'] as num).toInt(),
        motivo: json['motivo'] == null ? null : json['motivo'] as String,
        proximaLiberacaoEm: json['proximaLiberacaoEm'] == null ? null : DateTime.parse(json['proximaLiberacaoEm'] as String),
        ativaAte: json['ativaAte'] == null ? null : DateTime.parse(json['ativaAte'] as String),
        bloqueado: json['bloqueado'] as bool,
        simulado: json['simulado'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'podePedir': podePedir,
        'restantesNoAno': restantesNoAno,
        'limiteAnual': limiteAnual,
        'motivo': motivo == null ? null : motivo!,
        'proximaLiberacaoEm': proximaLiberacaoEm == null ? null : proximaLiberacaoEm!.toIso8601String(),
        'ativaAte': ativaAte == null ? null : ativaAte!.toIso8601String(),
        'bloqueado': bloqueado,
        'simulado': simulado,
      };

  SaldoDeLiberacao copiarCom({
    bool? podePedir,
    int? restantesNoAno,
    int? limiteAnual,
    String? motivo,
    DateTime? proximaLiberacaoEm,
    DateTime? ativaAte,
    bool? bloqueado,
    bool? simulado,
  }) =>
      SaldoDeLiberacao(
        podePedir: podePedir ?? this.podePedir,
        restantesNoAno: restantesNoAno ?? this.restantesNoAno,
        limiteAnual: limiteAnual ?? this.limiteAnual,
        motivo: motivo ?? this.motivo,
        proximaLiberacaoEm: proximaLiberacaoEm ?? this.proximaLiberacaoEm,
        ativaAte: ativaAte ?? this.ativaAte,
        bloqueado: bloqueado ?? this.bloqueado,
        simulado: simulado ?? this.simulado,
      );
}

class SenhaDoAppTrocada {
  const SenhaDoAppTrocada({
    required this.trocadaEm,
    required this.outrasSessoesEncerradas,
  });

  final DateTime trocadaEm;
  final int outrasSessoesEncerradas;

  factory SenhaDoAppTrocada.deJson(Map<String, dynamic> json) => SenhaDoAppTrocada(
        trocadaEm: DateTime.parse(json['trocadaEm'] as String),
        outrasSessoesEncerradas: (json['outrasSessoesEncerradas'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'trocadaEm': trocadaEm.toIso8601String(),
        'outrasSessoesEncerradas': outrasSessoesEncerradas,
      };

  SenhaDoAppTrocada copiarCom({
    DateTime? trocadaEm,
    int? outrasSessoesEncerradas,
  }) =>
      SenhaDoAppTrocada(
        trocadaEm: trocadaEm ?? this.trocadaEm,
        outrasSessoesEncerradas: outrasSessoesEncerradas ?? this.outrasSessoesEncerradas,
      );
}

class Sessao {
  const Sessao({
    required this.accessToken,
    required this.refreshToken,
    required this.expiraEm,
    required this.cliente,
    required this.appInstallId,
  });

  final String accessToken;
  final String refreshToken;
  final int expiraEm;
  final SessaoCliente cliente;
  final String appInstallId;

  factory Sessao.deJson(Map<String, dynamic> json) => Sessao(
        accessToken: json['accessToken'] as String,
        refreshToken: json['refreshToken'] as String,
        expiraEm: (json['expiraEm'] as num).toInt(),
        cliente: SessaoCliente.deJson(json['cliente'] as Map<String, dynamic>),
        appInstallId: json['appInstallId'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'accessToken': accessToken,
        'refreshToken': refreshToken,
        'expiraEm': expiraEm,
        'cliente': cliente.paraJson(),
        'appInstallId': appInstallId,
      };

  Sessao copiarCom({
    String? accessToken,
    String? refreshToken,
    int? expiraEm,
    SessaoCliente? cliente,
    String? appInstallId,
  }) =>
      Sessao(
        accessToken: accessToken ?? this.accessToken,
        refreshToken: refreshToken ?? this.refreshToken,
        expiraEm: expiraEm ?? this.expiraEm,
        cliente: cliente ?? this.cliente,
        appInstallId: appInstallId ?? this.appInstallId,
      );
}

class SessaoCliente {
  const SessaoCliente({
    required this.id,
    required this.nome,
    required this.documentoMascarado,
    required this.ehEmpresa,
  });

  final String id;
  final String nome;
  final String documentoMascarado;
  final bool ehEmpresa;

  factory SessaoCliente.deJson(Map<String, dynamic> json) => SessaoCliente(
        id: json['id'] as String,
        nome: json['nome'] as String,
        documentoMascarado: json['documentoMascarado'] as String,
        ehEmpresa: json['ehEmpresa'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'nome': nome,
        'documentoMascarado': documentoMascarado,
        'ehEmpresa': ehEmpresa,
      };

  SessaoCliente copiarCom({
    String? id,
    String? nome,
    String? documentoMascarado,
    bool? ehEmpresa,
  }) =>
      SessaoCliente(
        id: id ?? this.id,
        nome: nome ?? this.nome,
        documentoMascarado: documentoMascarado ?? this.documentoMascarado,
        ehEmpresa: ehEmpresa ?? this.ehEmpresa,
      );
}

class SessaoDeAtendente {
  const SessaoDeAtendente({
    required this.accessToken,
    required this.expiraEm,
    required this.atendente,
  });

  final String accessToken;
  final int expiraEm;
  final SessaoDeAtendenteAtendente atendente;

  factory SessaoDeAtendente.deJson(Map<String, dynamic> json) => SessaoDeAtendente(
        accessToken: json['accessToken'] as String,
        expiraEm: (json['expiraEm'] as num).toInt(),
        atendente: SessaoDeAtendenteAtendente.deJson(json['atendente'] as Map<String, dynamic>),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'accessToken': accessToken,
        'expiraEm': expiraEm,
        'atendente': atendente.paraJson(),
      };

  SessaoDeAtendente copiarCom({
    String? accessToken,
    int? expiraEm,
    SessaoDeAtendenteAtendente? atendente,
  }) =>
      SessaoDeAtendente(
        accessToken: accessToken ?? this.accessToken,
        expiraEm: expiraEm ?? this.expiraEm,
        atendente: atendente ?? this.atendente,
      );
}

class SessaoDeAtendenteAtendente {
  const SessaoDeAtendenteAtendente({
    required this.id,
    required this.nome,
    required this.email,
    required this.papel,
    required this.permissoes,
    required this.canais,
  });

  final String id;
  final String nome;
  final String email;
  final String papel;
  final List<String> permissoes;
  final List<String> canais;

  factory SessaoDeAtendenteAtendente.deJson(Map<String, dynamic> json) => SessaoDeAtendenteAtendente(
        id: json['id'] as String,
        nome: json['nome'] as String,
        email: json['email'] as String,
        papel: json['papel'] as String,
        permissoes: (json['permissoes'] as List<dynamic>).map((e) => e as String).toList(),
        canais: (json['canais'] as List<dynamic>).map((e) => e as String).toList(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'nome': nome,
        'email': email,
        'papel': papel,
        'permissoes': permissoes.map((e) => e).toList(),
        'canais': canais.map((e) => e).toList(),
      };

  SessaoDeAtendenteAtendente copiarCom({
    String? id,
    String? nome,
    String? email,
    String? papel,
    List<String>? permissoes,
    List<String>? canais,
  }) =>
      SessaoDeAtendenteAtendente(
        id: id ?? this.id,
        nome: nome ?? this.nome,
        email: email ?? this.email,
        papel: papel ?? this.papel,
        permissoes: permissoes ?? this.permissoes,
        canais: canais ?? this.canais,
      );
}

class SessaoDeParceiro {
  const SessaoDeParceiro({
    required this.accessToken,
    required this.expiraEm,
    required this.usuario,
  });

  final String accessToken;
  final int expiraEm;
  final SessaoDeParceiroUsuario usuario;

  factory SessaoDeParceiro.deJson(Map<String, dynamic> json) => SessaoDeParceiro(
        accessToken: json['accessToken'] as String,
        expiraEm: (json['expiraEm'] as num).toInt(),
        usuario: SessaoDeParceiroUsuario.deJson(json['usuario'] as Map<String, dynamic>),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'accessToken': accessToken,
        'expiraEm': expiraEm,
        'usuario': usuario.paraJson(),
      };

  SessaoDeParceiro copiarCom({
    String? accessToken,
    int? expiraEm,
    SessaoDeParceiroUsuario? usuario,
  }) =>
      SessaoDeParceiro(
        accessToken: accessToken ?? this.accessToken,
        expiraEm: expiraEm ?? this.expiraEm,
        usuario: usuario ?? this.usuario,
      );
}

class SessaoDeParceiroUsuario {
  const SessaoDeParceiroUsuario({
    required this.id,
    required this.nome,
    required this.email,
    required this.parceiroId,
    required this.parceiro,
  });

  final String id;
  final String nome;
  final String email;
  final String parceiroId;
  final String parceiro;

  factory SessaoDeParceiroUsuario.deJson(Map<String, dynamic> json) => SessaoDeParceiroUsuario(
        id: json['id'] as String,
        nome: json['nome'] as String,
        email: json['email'] as String,
        parceiroId: json['parceiroId'] as String,
        parceiro: json['parceiro'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'nome': nome,
        'email': email,
        'parceiroId': parceiroId,
        'parceiro': parceiro,
      };

  SessaoDeParceiroUsuario copiarCom({
    String? id,
    String? nome,
    String? email,
    String? parceiroId,
    String? parceiro,
  }) =>
      SessaoDeParceiroUsuario(
        id: id ?? this.id,
        nome: nome ?? this.nome,
        email: email ?? this.email,
        parceiroId: parceiroId ?? this.parceiroId,
        parceiro: parceiro ?? this.parceiro,
      );
}

class SorteioDetalhado {
  const SorteioDetalhado({
    required this.id,
    required this.titulo,
    required this.premio,
    this.premioImagemUrl,
    required this.regrasMd,
    required this.status,
    this.abreEm,
    required this.sorteioEm,
    required this.faltamSegundos,
    required this.participantes,
    required this.meusBilhetes,
    required this.comoContinuar,
    this.motivoSemBilhete,
    required this.valendo,
    this.commitHash,
    this.commitPublicadoEm,
    this.urlDeVerificacao,
    required this.anteriores,
  });

  final String id;
  final String titulo;
  final String premio;
  final String? premioImagemUrl;
  final String regrasMd;
  final SorteioDetalhadoStatus status;
  final DateTime? abreEm;
  final DateTime sorteioEm;
  final int faltamSegundos;
  final int participantes;
  final List<Bilhete> meusBilhetes;
  final String comoContinuar;
  final String? motivoSemBilhete;
  final bool valendo;
  final String? commitHash;
  final DateTime? commitPublicadoEm;
  final String? urlDeVerificacao;
  final List<GanhadorAnterior> anteriores;

  factory SorteioDetalhado.deJson(Map<String, dynamic> json) => SorteioDetalhado(
        id: json['id'] as String,
        titulo: json['titulo'] as String,
        premio: json['premio'] as String,
        premioImagemUrl: json['premioImagemUrl'] == null ? null : json['premioImagemUrl'] as String,
        regrasMd: json['regrasMd'] as String,
        status: SorteioDetalhadoStatus.deJson(json['status'] as String),
        abreEm: json['abreEm'] == null ? null : DateTime.parse(json['abreEm'] as String),
        sorteioEm: DateTime.parse(json['sorteioEm'] as String),
        faltamSegundos: (json['faltamSegundos'] as num).toInt(),
        participantes: (json['participantes'] as num).toInt(),
        meusBilhetes: (json['meusBilhetes'] as List<dynamic>).map((e) => Bilhete.deJson(e as Map<String, dynamic>)).toList(),
        comoContinuar: json['comoContinuar'] as String,
        motivoSemBilhete: json['motivoSemBilhete'] == null ? null : json['motivoSemBilhete'] as String,
        valendo: json['valendo'] as bool,
        commitHash: json['commitHash'] == null ? null : json['commitHash'] as String,
        commitPublicadoEm: json['commitPublicadoEm'] == null ? null : DateTime.parse(json['commitPublicadoEm'] as String),
        urlDeVerificacao: json['urlDeVerificacao'] == null ? null : json['urlDeVerificacao'] as String,
        anteriores: (json['anteriores'] as List<dynamic>).map((e) => GanhadorAnterior.deJson(e as Map<String, dynamic>)).toList(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'titulo': titulo,
        'premio': premio,
        'premioImagemUrl': premioImagemUrl == null ? null : premioImagemUrl!,
        'regrasMd': regrasMd,
        'status': status.paraJson(),
        'abreEm': abreEm == null ? null : abreEm!.toIso8601String(),
        'sorteioEm': sorteioEm.toIso8601String(),
        'faltamSegundos': faltamSegundos,
        'participantes': participantes,
        'meusBilhetes': meusBilhetes.map((e) => e.paraJson()).toList(),
        'comoContinuar': comoContinuar,
        'motivoSemBilhete': motivoSemBilhete == null ? null : motivoSemBilhete!,
        'valendo': valendo,
        'commitHash': commitHash == null ? null : commitHash!,
        'commitPublicadoEm': commitPublicadoEm == null ? null : commitPublicadoEm!.toIso8601String(),
        'urlDeVerificacao': urlDeVerificacao == null ? null : urlDeVerificacao!,
        'anteriores': anteriores.map((e) => e.paraJson()).toList(),
      };

  SorteioDetalhado copiarCom({
    String? id,
    String? titulo,
    String? premio,
    String? premioImagemUrl,
    String? regrasMd,
    SorteioDetalhadoStatus? status,
    DateTime? abreEm,
    DateTime? sorteioEm,
    int? faltamSegundos,
    int? participantes,
    List<Bilhete>? meusBilhetes,
    String? comoContinuar,
    String? motivoSemBilhete,
    bool? valendo,
    String? commitHash,
    DateTime? commitPublicadoEm,
    String? urlDeVerificacao,
    List<GanhadorAnterior>? anteriores,
  }) =>
      SorteioDetalhado(
        id: id ?? this.id,
        titulo: titulo ?? this.titulo,
        premio: premio ?? this.premio,
        premioImagemUrl: premioImagemUrl ?? this.premioImagemUrl,
        regrasMd: regrasMd ?? this.regrasMd,
        status: status ?? this.status,
        abreEm: abreEm ?? this.abreEm,
        sorteioEm: sorteioEm ?? this.sorteioEm,
        faltamSegundos: faltamSegundos ?? this.faltamSegundos,
        participantes: participantes ?? this.participantes,
        meusBilhetes: meusBilhetes ?? this.meusBilhetes,
        comoContinuar: comoContinuar ?? this.comoContinuar,
        motivoSemBilhete: motivoSemBilhete ?? this.motivoSemBilhete,
        valendo: valendo ?? this.valendo,
        commitHash: commitHash ?? this.commitHash,
        commitPublicadoEm: commitPublicadoEm ?? this.commitPublicadoEm,
        urlDeVerificacao: urlDeVerificacao ?? this.urlDeVerificacao,
        anteriores: anteriores ?? this.anteriores,
      );
}

class SorteioNaHome {
  const SorteioNaHome({
    required this.id,
    required this.titulo,
    required this.premio,
    required this.sorteioEm,
    required this.bilhetes,
    required this.valendo,
    this.motivoSemBilhete,
  });

  final String id;
  final String titulo;
  final String premio;
  final DateTime sorteioEm;
  final int bilhetes;
  final bool valendo;
  final String? motivoSemBilhete;

  factory SorteioNaHome.deJson(Map<String, dynamic> json) => SorteioNaHome(
        id: json['id'] as String,
        titulo: json['titulo'] as String,
        premio: json['premio'] as String,
        sorteioEm: DateTime.parse(json['sorteioEm'] as String),
        bilhetes: (json['bilhetes'] as num).toInt(),
        valendo: json['valendo'] as bool,
        motivoSemBilhete: json['motivoSemBilhete'] == null ? null : json['motivoSemBilhete'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'titulo': titulo,
        'premio': premio,
        'sorteioEm': sorteioEm.toIso8601String(),
        'bilhetes': bilhetes,
        'valendo': valendo,
        'motivoSemBilhete': motivoSemBilhete == null ? null : motivoSemBilhete!,
      };

  SorteioNaHome copiarCom({
    String? id,
    String? titulo,
    String? premio,
    DateTime? sorteioEm,
    int? bilhetes,
    bool? valendo,
    String? motivoSemBilhete,
  }) =>
      SorteioNaHome(
        id: id ?? this.id,
        titulo: titulo ?? this.titulo,
        premio: premio ?? this.premio,
        sorteioEm: sorteioEm ?? this.sorteioEm,
        bilhetes: bilhetes ?? this.bilhetes,
        valendo: valendo ?? this.valendo,
        motivoSemBilhete: motivoSemBilhete ?? this.motivoSemBilhete,
      );
}

class SorteioNoConsole {
  const SorteioNoConsole({
    required this.id,
    required this.titulo,
    required this.premio,
    required this.status,
    required this.simulado,
    required this.valendo,
    this.numeroDaAutorizacao,
    required this.sorteioEm,
    this.commitHash,
    this.commitPublicadoEm,
    this.snapshotSha256,
    this.snapshotTiradoEm,
    required this.participantes,
    this.bilheteVencedor,
    this.seedRevelado,
    required this.proximoPasso,
    this.impedimento,
  });

  final String id;
  final String titulo;
  final String premio;
  final SorteioNoConsoleStatus status;
  final bool simulado;
  final bool valendo;
  final String? numeroDaAutorizacao;
  final DateTime sorteioEm;
  final String? commitHash;
  final DateTime? commitPublicadoEm;
  final String? snapshotSha256;
  final DateTime? snapshotTiradoEm;
  final int participantes;
  final int? bilheteVencedor;
  final String? seedRevelado;
  final SorteioNoConsoleProximoPasso proximoPasso;
  final String? impedimento;

  factory SorteioNoConsole.deJson(Map<String, dynamic> json) => SorteioNoConsole(
        id: json['id'] as String,
        titulo: json['titulo'] as String,
        premio: json['premio'] as String,
        status: SorteioNoConsoleStatus.deJson(json['status'] as String),
        simulado: json['simulado'] as bool,
        valendo: json['valendo'] as bool,
        numeroDaAutorizacao: json['numeroDaAutorizacao'] == null ? null : json['numeroDaAutorizacao'] as String,
        sorteioEm: DateTime.parse(json['sorteioEm'] as String),
        commitHash: json['commitHash'] == null ? null : json['commitHash'] as String,
        commitPublicadoEm: json['commitPublicadoEm'] == null ? null : DateTime.parse(json['commitPublicadoEm'] as String),
        snapshotSha256: json['snapshotSha256'] == null ? null : json['snapshotSha256'] as String,
        snapshotTiradoEm: json['snapshotTiradoEm'] == null ? null : DateTime.parse(json['snapshotTiradoEm'] as String),
        participantes: (json['participantes'] as num).toInt(),
        bilheteVencedor: json['bilheteVencedor'] == null ? null : (json['bilheteVencedor'] as num).toInt(),
        seedRevelado: json['seedRevelado'] == null ? null : json['seedRevelado'] as String,
        proximoPasso: SorteioNoConsoleProximoPasso.deJson(json['proximoPasso'] as String),
        impedimento: json['impedimento'] == null ? null : json['impedimento'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'titulo': titulo,
        'premio': premio,
        'status': status.paraJson(),
        'simulado': simulado,
        'valendo': valendo,
        'numeroDaAutorizacao': numeroDaAutorizacao == null ? null : numeroDaAutorizacao!,
        'sorteioEm': sorteioEm.toIso8601String(),
        'commitHash': commitHash == null ? null : commitHash!,
        'commitPublicadoEm': commitPublicadoEm == null ? null : commitPublicadoEm!.toIso8601String(),
        'snapshotSha256': snapshotSha256 == null ? null : snapshotSha256!,
        'snapshotTiradoEm': snapshotTiradoEm == null ? null : snapshotTiradoEm!.toIso8601String(),
        'participantes': participantes,
        'bilheteVencedor': bilheteVencedor == null ? null : bilheteVencedor!,
        'seedRevelado': seedRevelado == null ? null : seedRevelado!,
        'proximoPasso': proximoPasso.paraJson(),
        'impedimento': impedimento == null ? null : impedimento!,
      };

  SorteioNoConsole copiarCom({
    String? id,
    String? titulo,
    String? premio,
    SorteioNoConsoleStatus? status,
    bool? simulado,
    bool? valendo,
    String? numeroDaAutorizacao,
    DateTime? sorteioEm,
    String? commitHash,
    DateTime? commitPublicadoEm,
    String? snapshotSha256,
    DateTime? snapshotTiradoEm,
    int? participantes,
    int? bilheteVencedor,
    String? seedRevelado,
    SorteioNoConsoleProximoPasso? proximoPasso,
    String? impedimento,
  }) =>
      SorteioNoConsole(
        id: id ?? this.id,
        titulo: titulo ?? this.titulo,
        premio: premio ?? this.premio,
        status: status ?? this.status,
        simulado: simulado ?? this.simulado,
        valendo: valendo ?? this.valendo,
        numeroDaAutorizacao: numeroDaAutorizacao ?? this.numeroDaAutorizacao,
        sorteioEm: sorteioEm ?? this.sorteioEm,
        commitHash: commitHash ?? this.commitHash,
        commitPublicadoEm: commitPublicadoEm ?? this.commitPublicadoEm,
        snapshotSha256: snapshotSha256 ?? this.snapshotSha256,
        snapshotTiradoEm: snapshotTiradoEm ?? this.snapshotTiradoEm,
        participantes: participantes ?? this.participantes,
        bilheteVencedor: bilheteVencedor ?? this.bilheteVencedor,
        seedRevelado: seedRevelado ?? this.seedRevelado,
        proximoPasso: proximoPasso ?? this.proximoPasso,
        impedimento: impedimento ?? this.impedimento,
      );
}

class StatusDeServico {
  const StatusDeServico({
    required this.id,
    required this.nome,
    required this.situacao,
    required this.fonte,
    this.detalhe,
    this.latenciaMs,
    this.verificadoEm,
  });

  final String id;
  final String nome;
  final StatusDeServicoSituacao situacao;
  final StatusDeServicoFonte fonte;
  final String? detalhe;
  final int? latenciaMs;
  final DateTime? verificadoEm;

  factory StatusDeServico.deJson(Map<String, dynamic> json) => StatusDeServico(
        id: json['id'] as String,
        nome: json['nome'] as String,
        situacao: StatusDeServicoSituacao.deJson(json['situacao'] as String),
        fonte: StatusDeServicoFonte.deJson(json['fonte'] as String),
        detalhe: json['detalhe'] == null ? null : json['detalhe'] as String,
        latenciaMs: json['latenciaMs'] == null ? null : (json['latenciaMs'] as num).toInt(),
        verificadoEm: json['verificadoEm'] == null ? null : DateTime.parse(json['verificadoEm'] as String),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'nome': nome,
        'situacao': situacao.paraJson(),
        'fonte': fonte.paraJson(),
        'detalhe': detalhe == null ? null : detalhe!,
        'latenciaMs': latenciaMs == null ? null : latenciaMs!,
        'verificadoEm': verificadoEm == null ? null : verificadoEm!.toIso8601String(),
      };

  StatusDeServico copiarCom({
    String? id,
    String? nome,
    StatusDeServicoSituacao? situacao,
    StatusDeServicoFonte? fonte,
    String? detalhe,
    int? latenciaMs,
    DateTime? verificadoEm,
  }) =>
      StatusDeServico(
        id: id ?? this.id,
        nome: nome ?? this.nome,
        situacao: situacao ?? this.situacao,
        fonte: fonte ?? this.fonte,
        detalhe: detalhe ?? this.detalhe,
        latenciaMs: latenciaMs ?? this.latenciaMs,
        verificadoEm: verificadoEm ?? this.verificadoEm,
      );
}

class StatusDoAparelho {
  const StatusDoAparelho({
    required this.online,
    this.situacao,
    required this.modelo,
    this.ssid,
    this.sinalDbm,
    required this.ultimaVezVistoEm,
    required this.simulado,
  });

  final bool online;
  final StatusDoAparelhoSituacao? situacao;
  final String modelo;
  final String? ssid;
  final int? sinalDbm;
  final DateTime ultimaVezVistoEm;
  final bool simulado;

  factory StatusDoAparelho.deJson(Map<String, dynamic> json) => StatusDoAparelho(
        online: json['online'] as bool,
        situacao: json['situacao'] == null ? null : StatusDoAparelhoSituacao.deJson(json['situacao'] as String),
        modelo: json['modelo'] as String,
        ssid: json['ssid'] == null ? null : json['ssid'] as String,
        sinalDbm: json['sinalDbm'] == null ? null : (json['sinalDbm'] as num).toInt(),
        ultimaVezVistoEm: DateTime.parse(json['ultimaVezVistoEm'] as String),
        simulado: json['simulado'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'online': online,
        'situacao': situacao == null ? null : situacao!.paraJson(),
        'modelo': modelo,
        'ssid': ssid == null ? null : ssid!,
        'sinalDbm': sinalDbm == null ? null : sinalDbm!,
        'ultimaVezVistoEm': ultimaVezVistoEm.toIso8601String(),
        'simulado': simulado,
      };

  StatusDoAparelho copiarCom({
    bool? online,
    StatusDoAparelhoSituacao? situacao,
    String? modelo,
    String? ssid,
    int? sinalDbm,
    DateTime? ultimaVezVistoEm,
    bool? simulado,
  }) =>
      StatusDoAparelho(
        online: online ?? this.online,
        situacao: situacao ?? this.situacao,
        modelo: modelo ?? this.modelo,
        ssid: ssid ?? this.ssid,
        sinalDbm: sinalDbm ?? this.sinalDbm,
        ultimaVezVistoEm: ultimaVezVistoEm ?? this.ultimaVezVistoEm,
        simulado: simulado ?? this.simulado,
      );
}

class TrocarSenhaDoApp {
  const TrocarSenhaDoApp({
    required this.senhaAtual,
    required this.senhaNova,
  });

  final String senhaAtual;
  final String senhaNova;

  factory TrocarSenhaDoApp.deJson(Map<String, dynamic> json) => TrocarSenhaDoApp(
        senhaAtual: json['senhaAtual'] as String,
        senhaNova: json['senhaNova'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'senhaAtual': senhaAtual,
        'senhaNova': senhaNova,
      };

  TrocarSenhaDoApp copiarCom({
    String? senhaAtual,
    String? senhaNova,
  }) =>
      TrocarSenhaDoApp(
        senhaAtual: senhaAtual ?? this.senhaAtual,
        senhaNova: senhaNova ?? this.senhaNova,
      );
}

class TrocarSenhaDoWifi {
  const TrocarSenhaDoWifi({
    this.novaSenha,
    this.novoSsid24,
    this.novoSsid5,
    required this.confirmado,
    this.chamadoId,
  });

  final String? novaSenha;
  final String? novoSsid24;
  final String? novoSsid5;
  final bool confirmado;
  final String? chamadoId;

  factory TrocarSenhaDoWifi.deJson(Map<String, dynamic> json) => TrocarSenhaDoWifi(
        novaSenha: json['novaSenha'] == null ? null : json['novaSenha'] as String,
        novoSsid24: json['novoSsid24'] == null ? null : json['novoSsid24'] as String,
        novoSsid5: json['novoSsid5'] == null ? null : json['novoSsid5'] as String,
        confirmado: json['confirmado'] as bool,
        chamadoId: json['chamadoId'] == null ? null : json['chamadoId'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'novaSenha': novaSenha == null ? null : novaSenha!,
        'novoSsid24': novoSsid24 == null ? null : novoSsid24!,
        'novoSsid5': novoSsid5 == null ? null : novoSsid5!,
        'confirmado': confirmado,
        'chamadoId': chamadoId == null ? null : chamadoId!,
      };

  TrocarSenhaDoWifi copiarCom({
    String? novaSenha,
    String? novoSsid24,
    String? novoSsid5,
    bool? confirmado,
    String? chamadoId,
  }) =>
      TrocarSenhaDoWifi(
        novaSenha: novaSenha ?? this.novaSenha,
        novoSsid24: novoSsid24 ?? this.novoSsid24,
        novoSsid5: novoSsid5 ?? this.novoSsid5,
        confirmado: confirmado ?? this.confirmado,
        chamadoId: chamadoId ?? this.chamadoId,
      );
}

class UploadAutorizado {
  const UploadAutorizado({
    required this.midiaId,
    required this.url,
    required this.chave,
    required this.expiraEmSegundos,
  });

  final String midiaId;
  final String url;
  final String chave;
  final int expiraEmSegundos;

  factory UploadAutorizado.deJson(Map<String, dynamic> json) => UploadAutorizado(
        midiaId: json['midiaId'] as String,
        url: json['url'] as String,
        chave: json['chave'] as String,
        expiraEmSegundos: (json['expiraEmSegundos'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'midiaId': midiaId,
        'url': url,
        'chave': chave,
        'expiraEmSegundos': expiraEmSegundos,
      };

  UploadAutorizado copiarCom({
    String? midiaId,
    String? url,
    String? chave,
    int? expiraEmSegundos,
  }) =>
      UploadAutorizado(
        midiaId: midiaId ?? this.midiaId,
        url: url ?? this.url,
        chave: chave ?? this.chave,
        expiraEmSegundos: expiraEmSegundos ?? this.expiraEmSegundos,
      );
}

class UploadDeVelocidade {
  const UploadDeVelocidade({
    required this.bytes,
  });

  final int bytes;

  factory UploadDeVelocidade.deJson(Map<String, dynamic> json) => UploadDeVelocidade(
        bytes: (json['bytes'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'bytes': bytes,
      };

  UploadDeVelocidade copiarCom({
    int? bytes,
  }) =>
      UploadDeVelocidade(
        bytes: bytes ?? this.bytes,
      );
}

class VerificacaoDeSorteio {
  const VerificacaoDeSorteio({
    required this.sorteioId,
    required this.titulo,
    required this.premio,
    required this.regrasMd,
    required this.status,
    this.sorteadoEm,
    required this.simulado,
    this.numeroDaAutorizacao,
    required this.participantes,
    this.prova,
    this.ganhador,
    this.urlDoSnapshot,
    required this.amostraDoSnapshot,
  });

  final String sorteioId;
  final String titulo;
  final String premio;
  final String regrasMd;
  final VerificacaoDeSorteioStatus status;
  final DateTime? sorteadoEm;
  final bool simulado;
  final String? numeroDaAutorizacao;
  final int participantes;
  final VerificacaoDeSorteioProva? prova;
  final VerificacaoDeSorteioGanhador? ganhador;
  final String? urlDoSnapshot;
  final List<String> amostraDoSnapshot;

  factory VerificacaoDeSorteio.deJson(Map<String, dynamic> json) => VerificacaoDeSorteio(
        sorteioId: json['sorteioId'] as String,
        titulo: json['titulo'] as String,
        premio: json['premio'] as String,
        regrasMd: json['regrasMd'] as String,
        status: VerificacaoDeSorteioStatus.deJson(json['status'] as String),
        sorteadoEm: json['sorteadoEm'] == null ? null : DateTime.parse(json['sorteadoEm'] as String),
        simulado: json['simulado'] as bool,
        numeroDaAutorizacao: json['numeroDaAutorizacao'] == null ? null : json['numeroDaAutorizacao'] as String,
        participantes: (json['participantes'] as num).toInt(),
        prova: json['prova'] == null ? null : VerificacaoDeSorteioProva.deJson(json['prova'] as Map<String, dynamic>),
        ganhador: json['ganhador'] == null ? null : VerificacaoDeSorteioGanhador.deJson(json['ganhador'] as Map<String, dynamic>),
        urlDoSnapshot: json['urlDoSnapshot'] == null ? null : json['urlDoSnapshot'] as String,
        amostraDoSnapshot: (json['amostraDoSnapshot'] as List<dynamic>).map((e) => e as String).toList(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'sorteioId': sorteioId,
        'titulo': titulo,
        'premio': premio,
        'regrasMd': regrasMd,
        'status': status.paraJson(),
        'sorteadoEm': sorteadoEm == null ? null : sorteadoEm!.toIso8601String(),
        'simulado': simulado,
        'numeroDaAutorizacao': numeroDaAutorizacao == null ? null : numeroDaAutorizacao!,
        'participantes': participantes,
        'prova': prova == null ? null : prova!.paraJson(),
        'ganhador': ganhador == null ? null : ganhador!.paraJson(),
        'urlDoSnapshot': urlDoSnapshot == null ? null : urlDoSnapshot!,
        'amostraDoSnapshot': amostraDoSnapshot.map((e) => e).toList(),
      };

  VerificacaoDeSorteio copiarCom({
    String? sorteioId,
    String? titulo,
    String? premio,
    String? regrasMd,
    VerificacaoDeSorteioStatus? status,
    DateTime? sorteadoEm,
    bool? simulado,
    String? numeroDaAutorizacao,
    int? participantes,
    VerificacaoDeSorteioProva? prova,
    VerificacaoDeSorteioGanhador? ganhador,
    String? urlDoSnapshot,
    List<String>? amostraDoSnapshot,
  }) =>
      VerificacaoDeSorteio(
        sorteioId: sorteioId ?? this.sorteioId,
        titulo: titulo ?? this.titulo,
        premio: premio ?? this.premio,
        regrasMd: regrasMd ?? this.regrasMd,
        status: status ?? this.status,
        sorteadoEm: sorteadoEm ?? this.sorteadoEm,
        simulado: simulado ?? this.simulado,
        numeroDaAutorizacao: numeroDaAutorizacao ?? this.numeroDaAutorizacao,
        participantes: participantes ?? this.participantes,
        prova: prova ?? this.prova,
        ganhador: ganhador ?? this.ganhador,
        urlDoSnapshot: urlDoSnapshot ?? this.urlDoSnapshot,
        amostraDoSnapshot: amostraDoSnapshot ?? this.amostraDoSnapshot,
      );
}

class VerificacaoDeSorteioGanhador {
  const VerificacaoDeSorteioGanhador({
    required this.bilhete,
    required this.nome,
    this.cidade,
  });

  final int bilhete;
  final String nome;
  final String? cidade;

  factory VerificacaoDeSorteioGanhador.deJson(Map<String, dynamic> json) => VerificacaoDeSorteioGanhador(
        bilhete: (json['bilhete'] as num).toInt(),
        nome: json['nome'] as String,
        cidade: json['cidade'] == null ? null : json['cidade'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'bilhete': bilhete,
        'nome': nome,
        'cidade': cidade == null ? null : cidade!,
      };

  VerificacaoDeSorteioGanhador copiarCom({
    int? bilhete,
    String? nome,
    String? cidade,
  }) =>
      VerificacaoDeSorteioGanhador(
        bilhete: bilhete ?? this.bilhete,
        nome: nome ?? this.nome,
        cidade: cidade ?? this.cidade,
      );
}

class VerificacaoDeSorteioProva {
  const VerificacaoDeSorteioProva({
    required this.algoritmo,
    required this.commitHash,
    required this.commitPublicadoEm,
    required this.seed,
    required this.seedReveladoEm,
    required this.snapshotSha256,
    required this.snapshotTiradoEm,
    required this.entropia,
    required this.entropiaFonte,
    required this.entropiaPublicadaEm,
    required this.mensagem,
    required this.hmacHex,
    required this.n,
    required this.restoDecimal,
    required this.bilheteVencedor,
  });

  final String algoritmo;
  final String commitHash;
  final DateTime commitPublicadoEm;
  final String seed;
  final DateTime seedReveladoEm;
  final String snapshotSha256;
  final DateTime snapshotTiradoEm;
  final String entropia;
  final String entropiaFonte;
  final DateTime entropiaPublicadaEm;
  final String mensagem;
  final String hmacHex;
  final int n;
  final String restoDecimal;
  final int bilheteVencedor;

  factory VerificacaoDeSorteioProva.deJson(Map<String, dynamic> json) => VerificacaoDeSorteioProva(
        algoritmo: json['algoritmo'] as String,
        commitHash: json['commitHash'] as String,
        commitPublicadoEm: DateTime.parse(json['commitPublicadoEm'] as String),
        seed: json['seed'] as String,
        seedReveladoEm: DateTime.parse(json['seedReveladoEm'] as String),
        snapshotSha256: json['snapshotSha256'] as String,
        snapshotTiradoEm: DateTime.parse(json['snapshotTiradoEm'] as String),
        entropia: json['entropia'] as String,
        entropiaFonte: json['entropiaFonte'] as String,
        entropiaPublicadaEm: DateTime.parse(json['entropiaPublicadaEm'] as String),
        mensagem: json['mensagem'] as String,
        hmacHex: json['hmacHex'] as String,
        n: (json['n'] as num).toInt(),
        restoDecimal: json['restoDecimal'] as String,
        bilheteVencedor: (json['bilheteVencedor'] as num).toInt(),
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'algoritmo': algoritmo,
        'commitHash': commitHash,
        'commitPublicadoEm': commitPublicadoEm.toIso8601String(),
        'seed': seed,
        'seedReveladoEm': seedReveladoEm.toIso8601String(),
        'snapshotSha256': snapshotSha256,
        'snapshotTiradoEm': snapshotTiradoEm.toIso8601String(),
        'entropia': entropia,
        'entropiaFonte': entropiaFonte,
        'entropiaPublicadaEm': entropiaPublicadaEm.toIso8601String(),
        'mensagem': mensagem,
        'hmacHex': hmacHex,
        'n': n,
        'restoDecimal': restoDecimal,
        'bilheteVencedor': bilheteVencedor,
      };

  VerificacaoDeSorteioProva copiarCom({
    String? algoritmo,
    String? commitHash,
    DateTime? commitPublicadoEm,
    String? seed,
    DateTime? seedReveladoEm,
    String? snapshotSha256,
    DateTime? snapshotTiradoEm,
    String? entropia,
    String? entropiaFonte,
    DateTime? entropiaPublicadaEm,
    String? mensagem,
    String? hmacHex,
    int? n,
    String? restoDecimal,
    int? bilheteVencedor,
  }) =>
      VerificacaoDeSorteioProva(
        algoritmo: algoritmo ?? this.algoritmo,
        commitHash: commitHash ?? this.commitHash,
        commitPublicadoEm: commitPublicadoEm ?? this.commitPublicadoEm,
        seed: seed ?? this.seed,
        seedReveladoEm: seedReveladoEm ?? this.seedReveladoEm,
        snapshotSha256: snapshotSha256 ?? this.snapshotSha256,
        snapshotTiradoEm: snapshotTiradoEm ?? this.snapshotTiradoEm,
        entropia: entropia ?? this.entropia,
        entropiaFonte: entropiaFonte ?? this.entropiaFonte,
        entropiaPublicadaEm: entropiaPublicadaEm ?? this.entropiaPublicadaEm,
        mensagem: mensagem ?? this.mensagem,
        hmacHex: hmacHex ?? this.hmacHex,
        n: n ?? this.n,
        restoDecimal: restoDecimal ?? this.restoDecimal,
        bilheteVencedor: bilheteVencedor ?? this.bilheteVencedor,
      );
}

class VerificarOtp {
  const VerificarOtp({
    required this.documento,
    required this.codigo,
    required this.aparelho,
    required this.plataforma,
    required this.versaoApp,
    this.tokenPush,
  });

  final String documento;
  final String codigo;
  final String aparelho;
  final Plataforma plataforma;
  final String versaoApp;
  final String? tokenPush;

  factory VerificarOtp.deJson(Map<String, dynamic> json) => VerificarOtp(
        documento: json['documento'] as String,
        codigo: json['codigo'] as String,
        aparelho: json['aparelho'] as String,
        plataforma: Plataforma.deJson(json['plataforma'] as String),
        versaoApp: json['versaoApp'] as String,
        tokenPush: json['tokenPush'] == null ? null : json['tokenPush'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'documento': documento,
        'codigo': codigo,
        'aparelho': aparelho,
        'plataforma': plataforma.paraJson(),
        'versaoApp': versaoApp,
        'tokenPush': tokenPush == null ? null : tokenPush!,
      };

  VerificarOtp copiarCom({
    String? documento,
    String? codigo,
    String? aparelho,
    Plataforma? plataforma,
    String? versaoApp,
    String? tokenPush,
  }) =>
      VerificarOtp(
        documento: documento ?? this.documento,
        codigo: codigo ?? this.codigo,
        aparelho: aparelho ?? this.aparelho,
        plataforma: plataforma ?? this.plataforma,
        versaoApp: versaoApp ?? this.versaoApp,
        tokenPush: tokenPush ?? this.tokenPush,
      );
}

class VideoDoApp {
  const VideoDoApp({
    required this.id,
    required this.titulo,
    this.descricao,
    required this.categoria,
    required this.duracaoSegundos,
    this.capaUrl,
    required this.liberado,
    this.motivoDoBloqueio,
  });

  final String id;
  final String titulo;
  final String? descricao;
  final VideoDoAppCategoria categoria;
  final int duracaoSegundos;
  final String? capaUrl;
  final bool liberado;
  final String? motivoDoBloqueio;

  factory VideoDoApp.deJson(Map<String, dynamic> json) => VideoDoApp(
        id: json['id'] as String,
        titulo: json['titulo'] as String,
        descricao: json['descricao'] == null ? null : json['descricao'] as String,
        categoria: VideoDoAppCategoria.deJson(json['categoria'] as String),
        duracaoSegundos: (json['duracaoSegundos'] as num).toInt(),
        capaUrl: json['capaUrl'] == null ? null : json['capaUrl'] as String,
        liberado: json['liberado'] as bool,
        motivoDoBloqueio: json['motivoDoBloqueio'] == null ? null : json['motivoDoBloqueio'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'id': id,
        'titulo': titulo,
        'descricao': descricao == null ? null : descricao!,
        'categoria': categoria.paraJson(),
        'duracaoSegundos': duracaoSegundos,
        'capaUrl': capaUrl == null ? null : capaUrl!,
        'liberado': liberado,
        'motivoDoBloqueio': motivoDoBloqueio == null ? null : motivoDoBloqueio!,
      };

  VideoDoApp copiarCom({
    String? id,
    String? titulo,
    String? descricao,
    VideoDoAppCategoria? categoria,
    int? duracaoSegundos,
    String? capaUrl,
    bool? liberado,
    String? motivoDoBloqueio,
  }) =>
      VideoDoApp(
        id: id ?? this.id,
        titulo: titulo ?? this.titulo,
        descricao: descricao ?? this.descricao,
        categoria: categoria ?? this.categoria,
        duracaoSegundos: duracaoSegundos ?? this.duracaoSegundos,
        capaUrl: capaUrl ?? this.capaUrl,
        liberado: liberado ?? this.liberado,
        motivoDoBloqueio: motivoDoBloqueio ?? this.motivoDoBloqueio,
      );
}

class VitrineDePlanos {
  const VitrineDePlanos({
    required this.planos,
    this.meuPlano,
    required this.canalDoBotao,
    required this.urlDoSite,
  });

  final List<PlanoDaVitrine> planos;
  final String? meuPlano;
  final Canal canalDoBotao;
  final String urlDoSite;

  factory VitrineDePlanos.deJson(Map<String, dynamic> json) => VitrineDePlanos(
        planos: (json['planos'] as List<dynamic>).map((e) => PlanoDaVitrine.deJson(e as Map<String, dynamic>)).toList(),
        meuPlano: json['meuPlano'] == null ? null : json['meuPlano'] as String,
        canalDoBotao: Canal.deJson(json['canalDoBotao'] as String),
        urlDoSite: json['urlDoSite'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'planos': planos.map((e) => e.paraJson()).toList(),
        'meuPlano': meuPlano == null ? null : meuPlano!,
        'canalDoBotao': canalDoBotao.paraJson(),
        'urlDoSite': urlDoSite,
      };

  VitrineDePlanos copiarCom({
    List<PlanoDaVitrine>? planos,
    String? meuPlano,
    Canal? canalDoBotao,
    String? urlDoSite,
  }) =>
      VitrineDePlanos(
        planos: planos ?? this.planos,
        meuPlano: meuPlano ?? this.meuPlano,
        canalDoBotao: canalDoBotao ?? this.canalDoBotao,
        urlDoSite: urlDoSite ?? this.urlDoSite,
      );
}

class VotarNoArtigo {
  const VotarNoArtigo({
    required this.util,
    this.comentario,
  });

  final bool util;
  final String? comentario;

  factory VotarNoArtigo.deJson(Map<String, dynamic> json) => VotarNoArtigo(
        util: json['util'] as bool,
        comentario: json['comentario'] == null ? null : json['comentario'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'util': util,
        'comentario': comentario == null ? null : comentario!,
      };

  VotarNoArtigo copiarCom({
    bool? util,
    String? comentario,
  }) =>
      VotarNoArtigo(
        util: util ?? this.util,
        comentario: comentario ?? this.comentario,
      );
}

class WifiAtual {
  const WifiAtual({
    required this.redes,
    required this.simulado,
  });

  final List<RedeWifi> redes;
  final bool simulado;

  factory WifiAtual.deJson(Map<String, dynamic> json) => WifiAtual(
        redes: (json['redes'] as List<dynamic>).map((e) => RedeWifi.deJson(e as Map<String, dynamic>)).toList(),
        simulado: json['simulado'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'redes': redes.map((e) => e.paraJson()).toList(),
        'simulado': simulado,
      };

  WifiAtual copiarCom({
    List<RedeWifi>? redes,
    bool? simulado,
  }) =>
      WifiAtual(
        redes: redes ?? this.redes,
        simulado: simulado ?? this.simulado,
      );
}
