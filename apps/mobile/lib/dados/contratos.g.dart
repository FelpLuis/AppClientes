// GERADO POR scripts/gerar-modelos-dart.ts — NAO EDITE A MAO.
//
// Fonte: packages/contracts (schemas Zod). Para mudar um campo, mude o contrato e
// rode `pnpm gerar:modelos`. Editar aqui e como as duas pontas divergem.
//
// ignore_for_file: unnecessary_cast, prefer_const_constructors
// ignore_for_file: prefer_null_aware_operators, use_null_aware_elements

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
  });

  final String? customerId;
  final bool atendentes;

  factory EnvelopeDeEventoPara.deJson(Map<String, dynamic> json) => EnvelopeDeEventoPara(
        customerId: json['customerId'] == null ? null : json['customerId'] as String,
        atendentes: json['atendentes'] as bool,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'customerId': customerId == null ? null : customerId!,
        'atendentes': atendentes,
      };

  EnvelopeDeEventoPara copiarCom({
    String? customerId,
    bool? atendentes,
  }) =>
      EnvelopeDeEventoPara(
        customerId: customerId ?? this.customerId,
        atendentes: atendentes ?? this.atendentes,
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

class PedirUpload {
  const PedirUpload({
    required this.mime,
    required this.tamanhoBytes,
    this.nomeOriginal,
  });

  final PedirUploadMime mime;
  final int tamanhoBytes;
  final String? nomeOriginal;

  factory PedirUpload.deJson(Map<String, dynamic> json) => PedirUpload(
        mime: PedirUploadMime.deJson(json['mime'] as String),
        tamanhoBytes: (json['tamanhoBytes'] as num).toInt(),
        nomeOriginal: json['nomeOriginal'] == null ? null : json['nomeOriginal'] as String,
      );

  Map<String, dynamic> paraJson() => <String, dynamic>{
        'mime': mime.paraJson(),
        'tamanhoBytes': tamanhoBytes,
        'nomeOriginal': nomeOriginal == null ? null : nomeOriginal!,
      };

  PedirUpload copiarCom({
    PedirUploadMime? mime,
    int? tamanhoBytes,
    String? nomeOriginal,
  }) =>
      PedirUpload(
        mime: mime ?? this.mime,
        tamanhoBytes: tamanhoBytes ?? this.tamanhoBytes,
        nomeOriginal: nomeOriginal ?? this.nomeOriginal,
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
