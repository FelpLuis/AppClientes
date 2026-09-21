import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../nucleo/ambiente.dart';
import 'armazenamento.dart';
import 'contratos.g.dart';
import 'erros.dart';

/// Cliente HTTP do app.
///
/// Três responsabilidades que não valem a pena espalhar pelas telas:
///  1. anexar o token e **renovar sozinho** quando ele expira (a cada 15 minutos);
///  2. gerar `Idempotency-Key` em toda escrita, para o duplo toque não abrir dois
///     chamados;
///  3. traduzir o envelope de erro da API para [ErroDaApi].
///
/// Os modelos são gerados de `packages/contracts` — ver `contratos.g.dart`.
class Api {
  Api({required Armazenamento armazenamento, http.Client? cliente})
      // O parametro e publico e o campo e privado: quem constroi o Api nao precisa
      // saber do nome interno.
      // ignore: prefer_initializing_formals
      : _armazenamento = armazenamento,
        _http = cliente ?? http.Client();

  final Armazenamento _armazenamento;
  final http.Client _http;

  Sessao? _sessao;
  Sessao? get sessao => _sessao;

  /// Chamado quando a sessão morre de vez (refresh recusado ou reuso detectado).
  void Function()? aoPerderSessao;

  /// Uma renovação por vez: se três requisições esbarrarem no 401 juntas, as três
  /// esperam a mesma renovação em vez de disparar três — o que queimaria os tokens
  /// umas das outras e derrubaria a família inteira por "reuso".
  Future<bool>? _renovacaoEmCurso;

  Future<Sessao?> restaurarSessao() async {
    final guardada = await _armazenamento.lerSessao();
    if (guardada == null) return null;
    try {
      _sessao = Sessao.deJson(guardada);
      return _sessao;
    } catch (_) {
      await _armazenamento.limparSessao();
      return null;
    }
  }

  Future<void> definirSessao(Sessao nova) async {
    _sessao = nova;
    await _armazenamento.salvarSessao(nova.paraJson());
  }

  Future<void> encerrarSessao() async {
    _sessao = null;
    await _armazenamento.limparSessao();
  }

  Uri _url(String caminho, [Map<String, dynamic>? consulta]) {
    final limpa = consulta?..removeWhere((_, v) => v == null);
    return Uri.parse('${Ambiente.apiUrl}$caminho').replace(
      queryParameters: limpa?.map((k, v) => MapEntry(k, '$v')),
    );
  }

  Map<String, String> _cabecalhos({bool comCorpo = false, String? idempotencia}) => {
        if (comCorpo) 'content-type': 'application/json',
        if (_sessao != null) 'authorization': 'Bearer ${_sessao!.accessToken}',
        'idempotency-key': ?idempotencia,
      };

  /// Ponte para a extensao de rotas: extension nao alcanca membro privado.
  Future<dynamic> _chamar(
    String metodo,
    String caminho, {
    Object? corpo,
    Map<String, dynamic>? consulta,
    String? idempotencia,
    bool comAutenticacao = true,
  }) =>
      _enviar(metodo, caminho,
          corpo: corpo,
          consulta: consulta,
          idempotencia: idempotencia,
          comAutenticacao: comAutenticacao);

  Future<dynamic> _enviar(
    String metodo,
    String caminho, {
    Object? corpo,
    Map<String, dynamic>? consulta,
    String? idempotencia,
    bool comAutenticacao = true,
    bool jaRenovou = false,
  }) async {
    late http.Response resposta;
    try {
      final url = _url(caminho, consulta);
      final cabecalhos = _cabecalhos(comCorpo: corpo != null, idempotencia: idempotencia);
      if (!comAutenticacao) cabecalhos.remove('authorization');
      final json = corpo == null ? null : jsonEncode(corpo);

      resposta = switch (metodo) {
        'GET' => await _http.get(url, headers: cabecalhos),
        'POST' => await _http.post(url, headers: cabecalhos, body: json),
        _ => throw ArgumentError('metodo $metodo nao suportado'),
      };
    } catch (_) {
      throw ErroDaApi.semRede();
    }

    if (resposta.statusCode == 401 && comAutenticacao && !jaRenovou && _sessao != null) {
      final renovou = await _renovar();
      if (renovou) {
        return _enviar(metodo, caminho,
            corpo: corpo, consulta: consulta, idempotencia: idempotencia, jaRenovou: true);
      }
    }

    if (resposta.statusCode >= 400) throw _erroDe(resposta);
    if (resposta.body.isEmpty) return null;
    return jsonDecode(utf8.decode(resposta.bodyBytes));
  }

  ErroDaApi _erroDe(http.Response resposta) {
    try {
      final j = jsonDecode(utf8.decode(resposta.bodyBytes)) as Map<String, dynamic>;
      final detalhes = (j['detalhes'] as List<dynamic>?) ?? const [];
      return ErroDaApi(
        codigo: j['codigo'] as String? ?? 'interno',
        mensagem: j['mensagem'] as String? ?? 'Não deu certo. Tente de novo.',
        requestId: j['requestId'] as String?,
        status: resposta.statusCode,
        campos: {
          for (final d in detalhes.cast<Map<String, dynamic>>())
            d['campo'] as String: d['problema'] as String,
        },
      );
    } catch (_) {
      return ErroDaApi(
        codigo: 'interno',
        mensagem: 'Tivemos um problema aqui do nosso lado. Tente de novo em instantes.',
        status: resposta.statusCode,
      );
    }
  }

  Future<bool> _renovar() {
    return _renovacaoEmCurso ??= _renovarDeVerdade().whenComplete(() {
      _renovacaoEmCurso = null;
    });
  }

  Future<bool> _renovarDeVerdade() async {
    final atual = _sessao;
    if (atual == null) return false;
    try {
      final j = await _enviar('POST', '/auth/refresh',
          corpo: {'refreshToken': atual.refreshToken}, comAutenticacao: false);
      await definirSessao(Sessao.deJson(j as Map<String, dynamic>));
      return true;
    } on ErroDaApi {
      // Refresh recusado significa sessão encerrada — inclusive o caso de reuso
      // detectado, em que o servidor derrubou a família toda de propósito.
      await encerrarSessao();
      aoPerderSessao?.call();
      return false;
    }
  }
}

/// Rotas do atendimento. Nomes em português, corpo e resposta tipados pelos
/// contratos gerados — nenhuma tela monta JSON na mão.
extension RotasDeAtendimento on Api {
  Future<RespostaPedirOtp> pedirCodigo({required String documento, required String aparelho}) async {
    final j = await _chamar('POST', '/auth/otp',
        corpo: {'documento': documento, 'aparelho': aparelho}, comAutenticacao: false);
    return RespostaPedirOtp.deJson(j as Map<String, dynamic>);
  }

  Future<Sessao> entrar({
    required String documento,
    required String codigo,
    required String aparelho,
    required String plataforma,
  }) async {
    final j = await _chamar('POST', '/auth/verify', comAutenticacao: false, corpo: {
      'documento': documento,
      'codigo': codigo,
      'aparelho': aparelho,
      'plataforma': plataforma,
      'versaoApp': Ambiente.versaoApp,
    });
    final nova = Sessao.deJson(j as Map<String, dynamic>);
    await definirSessao(nova);
    return nova;
  }

  Future<void> sair() async {
    try {
      await _chamar('POST', '/auth/logout');
    } on ErroDaApi {
      // Sair localmente vale mesmo se o servidor não responder: o cliente pediu
      // para sair e a tela tem que obedecer.
    }
    await encerrarSessao();
  }

  Future<List<Chamado>> chamados({String? status, int limite = 20}) async {
    final j = await _chamar('GET', '/tickets', consulta: {'limite': limite, 'status': status});
    return (j as List<dynamic>).map((e) => Chamado.deJson(e as Map<String, dynamic>)).toList();
  }

  Future<Chamado> abrirChamado({
    required String canal,
    String? assunto,
    String? subtipo,
    String? motivoCancelamento,
    String? primeiraMensagem,
    required String idempotencia,
  }) async {
    final j = await _chamar('POST', '/tickets', idempotencia: idempotencia, corpo: {
      'canal': canal,
      'assunto': ?assunto,
      'subtipo': ?subtipo,
      'motivoCancelamento': ?motivoCancelamento,
      'primeiraMensagem': ?primeiraMensagem,
    });
    return Chamado.deJson(j as Map<String, dynamic>);
  }

  Future<Chamado> fecharChamado(String id, {required bool porEmail}) async {
    final j = await _chamar('POST', '/tickets/$id/close',
        corpo: {'enviarConversaPorEmail': porEmail});
    return Chamado.deJson(j as Map<String, dynamic>);
  }

  Future<List<Mensagem>> mensagens(String chamadoId, {DateTime? desde, int limite = 50}) async {
    final j = await _chamar('GET', '/tickets/$chamadoId/messages',
        consulta: {'limite': limite, 'desde': desde?.toUtc().toIso8601String()});
    return (j as List<dynamic>).map((e) => Mensagem.deJson(e as Map<String, dynamic>)).toList();
  }

  Future<Mensagem> enviarMensagem(
    String chamadoId, {
    String? texto,
    List<String> midiaIds = const [],
    required String idNoApp,
  }) async {
    final j = await _chamar('POST', '/tickets/$chamadoId/messages',
        idempotencia: idNoApp,
        corpo: {
          if (texto != null && texto.isNotEmpty) 'texto': texto,
          'midiaIds': midiaIds,
          'idNoApp': idNoApp,
        });
    return Mensagem.deJson(j as Map<String, dynamic>);
  }

  Future<void> marcarLidas(String chamadoId, List<String> mensagemIds) async {
    if (mensagemIds.isEmpty) return;
    await _chamar('POST', '/tickets/$chamadoId/read', corpo: {'mensagemIds': mensagemIds});
  }

  /// Devolve null quando nao ha sorteio aberto — a home mostra isso em vez de
  /// inventar um.
  Future<SorteioNaHome?> sorteioAtual() async {
    final j = await _chamar('GET', '/raffles/current');
    if (j == null) return null;
    return SorteioNaHome.deJson(j as Map<String, dynamic>);
  }

  Future<UploadAutorizado> autorizarUpload({required String mime, required int bytes}) async {
    final j = await _chamar('POST', '/media/presign', corpo: {'mime': mime, 'tamanhoBytes': bytes});
    return UploadAutorizado.deJson(j as Map<String, dynamic>);
  }

  Future<MidiaConfirmada> confirmarUpload(String midiaId, {int? duracaoSegundos}) async {
    final j = await _chamar('POST', '/media/confirm', corpo: {
      'midiaId': midiaId,
      'duracaoSegundos': ?duracaoSegundos,
    });
    return MidiaConfirmada.deJson(j as Map<String, dynamic>);
  }
}
