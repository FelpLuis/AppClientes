import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';

import '../dados/api.dart';

/// Por onde o celular está saindo para a internet agora.
enum TipoDeConexao {
  wifi,
  cabo,

  /// Dados móveis — 4G, 5G ou 3G. O sistema não diz qual sem permissão de telefone,
  /// e para o que o cartão precisa responder ("não é o seu Wi-Fi") tanto faz.
  movel,

  semConexao,

  /// No navegador, ou atrás de VPN: o sistema não conta. Melhor dizer que não sabe
  /// do que afirmar Wi-Fi para quem está no 4G.
  desconhecido,
}

/// O "Meu Wi-Fi" da home: o cliente está mesmo no Wi-Fi de casa, ou no 4G?
///
/// É a primeira pergunta de todo atendimento de "internet lenta" — e boa parte das
/// vezes a resposta é que o celular largou o Wi-Fi sozinho e está no pacote de dados.
/// Duas fontes, porque cada uma sabe metade:
///
///  1. **O sistema** sabe se é Wi-Fi ou dados móveis (`connectivity_plus`). Sem
///     permissão de localização: o nome da rede (SSID) exigiria, e pedir localização
///     para um cartão da home é assustar o cliente por pouco.
///  2. **A API** sabe se o pedido saiu da rede da UpDown. É o que separa "Wi-Fi de
///     casa" de "Wi-Fi do vizinho" — e o nome da rede não separaria, porque o cliente
///     muda o nome.
class ConexaoEstado extends ChangeNotifier {
  ConexaoEstado({
    required this.api,
    Future<List<ConnectivityResult>> Function()? consultar,
    Stream<List<ConnectivityResult>>? mudancas,
    bool? naWeb,
  })  : _consultar = consultar ?? Connectivity().checkConnectivity,
        _mudancas = mudancas ?? Connectivity().onConnectivityChanged,
        _naWeb = naWeb ?? kIsWeb;

  final Api api;
  final Future<List<ConnectivityResult>> Function() _consultar;
  final Stream<List<ConnectivityResult>> _mudancas;
  final bool _naWeb;

  TipoDeConexao? tipo;

  /// `null` enquanto não se sabe — sem faixas configuradas na API, sem resposta dela
  /// ou no 4G, onde a pergunta nem se aplica.
  bool? naRedeDaUpdown;

  bool verificando = false;

  StreamSubscription<List<ConnectivityResult>>? _assinatura;

  /// Cada verificação ganha um número. A resposta da API que chega depois de uma
  /// troca de rede é da rede ANTERIOR — Wi-Fi para 4G com a resposta do Wi-Fi
  /// chegando atrasada diria "Wi-Fi da UpDown" para quem já está no 4G.
  int _rodada = 0;

  Future<void> iniciar() async {
    _assinatura ??= _mudancas.listen((r) => _verificar(r), onError: (_) {});
    await atualizar();
  }

  Future<void> atualizar() async {
    List<ConnectivityResult> resultado;
    try {
      resultado = await _consultar();
    } catch (_) {
      resultado = const [ConnectivityResult.other];
    }
    await _verificar(resultado);
  }

  Future<void> _verificar(List<ConnectivityResult> resultado) async {
    final rodada = ++_rodada;
    tipo = classificar(resultado, naWeb: _naWeb);
    naRedeDaUpdown = null;

    final perguntar = tipo != TipoDeConexao.movel && tipo != TipoDeConexao.semConexao;
    verificando = perguntar;
    notifyListeners();
    if (!perguntar) return;

    bool? naRede;
    try {
      naRede = (await api.origemDaConexao()).naRedeDaUpdown;
    } catch (_) {
      // Sem resposta, o cartão fica só com o que o sistema disse. "Não é a nossa
      // rede" por falha de consulta mandaria o cliente procurar o defeito errado.
      naRede = null;
    }
    if (rodada != _rodada) return;
    naRedeDaUpdown = naRede;
    verificando = false;
    notifyListeners();
  }

  /// Wi-Fi ganha de dados móveis: o Android relata os dois durante a troca, e o
  /// tráfego já está saindo pelo Wi-Fi. Também é a regra do diagnóstico do chamado
  /// (dados/diagnostico_do_aparelho.dart): o cartão e o atendente veem a mesma coisa.
  static TipoDeConexao classificar(List<ConnectivityResult> r, {required bool naWeb}) {
    // O navegador não expõe o tipo de rede (ou expõe um palpite): afirmar "Wi-Fi"
    // para o notebook no cabo, ou para o celular no 4G, é pior do que não dizer.
    if (naWeb) {
      return r.every((c) => c == ConnectivityResult.none)
          ? TipoDeConexao.semConexao
          : TipoDeConexao.desconhecido;
    }
    if (r.contains(ConnectivityResult.wifi)) return TipoDeConexao.wifi;
    if (r.contains(ConnectivityResult.ethernet)) return TipoDeConexao.cabo;
    if (r.contains(ConnectivityResult.mobile)) return TipoDeConexao.movel;
    if (r.isEmpty || r.every((c) => c == ConnectivityResult.none)) {
      return TipoDeConexao.semConexao;
    }
    return TipoDeConexao.desconhecido;
  }

  @override
  void dispose() {
    _assinatura?.cancel();
    super.dispose();
  }
}
