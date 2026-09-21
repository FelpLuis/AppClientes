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

/// Rotas do autoatendimento (§7).
///
/// Todas as escritas aqui são ações no mundo físico — derrubam a conexão do cliente
/// ou liberam sinal bloqueado. Por isso as três exigem `Idempotency-Key` **e**
/// `confirmado: true`: o servidor recusa sem qualquer um dos dois, e o app não tem
/// como "esquecer" de confirmar por engano.
extension RotasDeAutoatendimento on Api {
  /// Os contratos do assinante. Toda ação é endereçada ao contrato, e a sessão só
  /// carrega o cliente — sem esta chamada os botões não teriam para onde apontar.
  Future<List<ContratoDoCliente>> contratos() async {
    final j = await _chamar('GET', '/contracts');
    return (j as List<dynamic>)
        .map((e) => ContratoDoCliente.deJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<StatusDoAparelho> statusDoAparelho(String contratoId) async {
    final j = await _chamar('GET', '/devices/$contratoId/status');
    return StatusDoAparelho.deJson(j as Map<String, dynamic>);
  }

  Future<List<AcaoNoAparelho>> acoesNoAparelho(String contratoId) async {
    final j = await _chamar('GET', '/devices/$contratoId/actions');
    return (j as List<dynamic>)
        .map((e) => AcaoNoAparelho.deJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<AcaoNoAparelho> reiniciarAparelho(
    String contratoId, {
    String? chamadoId,
    required String idempotencia,
  }) async {
    final j = await _chamar('POST', '/devices/$contratoId/reboot',
        idempotencia: idempotencia,
        corpo: {'confirmado': true, 'chamadoId': ?chamadoId});
    return AcaoNoAparelho.deJson(j as Map<String, dynamic>);
  }

  /// A senha vai no corpo e não volta de lá: o app não a guarda em lugar nenhum,
  /// nem em campo de estado depois do envio (invariante 2).
  Future<AcaoNoAparelho> trocarSenhaDoWifi(
    String contratoId, {
    required String novaSenha,
    String? chamadoId,
    required String idempotencia,
  }) async {
    final j = await _chamar('POST', '/devices/$contratoId/wifi-password',
        idempotencia: idempotencia,
        corpo: {'novaSenha': novaSenha, 'confirmado': true, 'chamadoId': ?chamadoId});
    return AcaoNoAparelho.deJson(j as Map<String, dynamic>);
  }

  /// O saldo é consultado ANTES de o cliente pedir: pedir e ouvir não vira chamado
  /// no SAC, não economia.
  Future<SaldoDeLiberacao> saldoDeLiberacao(String contratoId) async {
    final j = await _chamar('GET', '/contracts/$contratoId/trust-release');
    return SaldoDeLiberacao.deJson(j as Map<String, dynamic>);
  }

  Future<LiberacaoConcedida> pedirLiberacao(
    String contratoId, {
    String? chamadoId,
    required String idempotencia,
  }) async {
    final j = await _chamar('POST', '/contracts/$contratoId/trust-release',
        idempotencia: idempotencia,
        corpo: {'confirmado': true, 'chamadoId': ?chamadoId});
    return LiberacaoConcedida.deJson(j as Map<String, dynamic>);
  }
}

/// Rotas do engajamento (§9, §10, §11, §12).
///
/// O que estas rotas têm em comum é serem o motivo de o cliente **abrir** o app sem
/// ter problema nenhum. Nenhuma delas é ação no mundo físico, então nenhuma exige
/// confirmação em duas etapas — mas o resgate manda `Idempotency-Key` mesmo assim,
/// porque duplo toque num cartão de oferta é o gesto mais natural que existe.
extension RotasDeEngajamento on Api {
  Future<List<OfertaDoClube>> ofertasDoClube({String? categoria, String? busca}) async {
    final j = await _chamar('GET', '/club/offers', consulta: {
      'categoria': categoria,
      'busca': busca,
    });
    return (j as List<dynamic>)
        .map((o) => OfertaDoClube.deJson(o as Map<String, dynamic>))
        .toList();
  }

  Future<List<Cupom>> meusCupons() async {
    final j = await _chamar('GET', '/club/coupons');
    return (j as List<dynamic>).map((c) => Cupom.deJson(c as Map<String, dynamic>)).toList();
  }

  Future<Cupom> resgatarCupom(String ofertaId, {required String idempotencia}) async {
    final j = await _chamar('POST', '/club/offers/$ofertaId/redeem',
        idempotencia: idempotencia, corpo: {'aceitoRegras': true});
    return Cupom.deJson(j as Map<String, dynamic>);
  }

  /// A tela do sorteio. Devolve null quando não há sorteio no ar — a tela mostra
  /// isso em vez de inventar um.
  Future<SorteioDetalhado?> sorteioDetalhado() async {
    final j = await _chamar('GET', '/raffles/current/details');
    if (j == null) return null;
    return SorteioDetalhado.deJson(j as Map<String, dynamic>);
  }

  Future<PainelDeIndicacao> painelDeIndicacao() async {
    final j = await _chamar('GET', '/referrals');
    return PainelDeIndicacao.deJson(j as Map<String, dynamic>);
  }

  /// O documento do indicado sobe no corpo e **não fica** no aparelho: ele é
  /// parâmetro de método, nunca campo de estado (a mesma regra da senha do Wi-Fi).
  Future<Indicacao> indicar({
    required String documento,
    String? endereco,
    required String idempotencia,
  }) async {
    final j = await _chamar('POST', '/referrals',
        idempotencia: idempotencia,
        corpo: {'documento': documento, 'endereco': ?endereco});
    return Indicacao.deJson(j as Map<String, dynamic>);
  }

  Future<VitrineDePlanos> planos() async {
    final j = await _chamar('GET', '/content/plans');
    return VitrineDePlanos.deJson(j as Map<String, dynamic>);
  }

  Future<Chamado> quero(String planoId, {String? observacao, required String idempotencia}) async {
    final j = await _chamar('POST', '/content/plans/interest',
        idempotencia: idempotencia,
        corpo: {'planoId': planoId, 'observacao': ?observacao});
    return Chamado.deJson(j as Map<String, dynamic>);
  }

  Future<List<VideoDoApp>> videos() async {
    final j = await _chamar('GET', '/content/videos');
    return (j as List<dynamic>).map((v) => VideoDoApp.deJson(v as Map<String, dynamic>)).toList();
  }

  Future<AcessoAoVideo> acessoAoVideo(String videoId) async {
    final j = await _chamar('POST', '/content/videos/$videoId/access');
    return AcessoAoVideo.deJson(j as Map<String, dynamic>);
  }

  Future<List<ArtigoDoManual>> manual({String? busca, String? categoria}) async {
    final j = await _chamar('GET', '/content/manual', consulta: {
      'busca': busca,
      'categoria': categoria,
    });
    return (j as List<dynamic>)
        .map((a) => ArtigoDoManual.deJson(a as Map<String, dynamic>))
        .toList();
  }

  Future<ArtigoDoManual> artigo(String slug) async {
    final j = await _chamar('GET', '/content/manual/$slug');
    return ArtigoDoManual.deJson(j as Map<String, dynamic>);
  }

  Future<ArtigoDoManual> votarNoArtigo(String slug, {required bool util, String? comentario}) async {
    final j = await _chamar('POST', '/content/manual/$slug/feedback',
        corpo: {'util': util, 'comentario': ?comentario});
    return ArtigoDoManual.deJson(j as Map<String, dynamic>);
  }

  Future<LinksDoApp> linksExternos() async {
    final j = await _chamar('GET', '/content/links');
    return LinksDoApp.deJson(j as Map<String, dynamic>);
  }
}
