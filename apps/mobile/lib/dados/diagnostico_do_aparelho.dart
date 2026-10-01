import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:network_info_plus/network_info_plus.dart';

import '../estado/conexao_estado.dart';
import 'api.dart';
import 'contratos.g.dart';
import 'medidor_de_velocidade.dart';

/// Localização do celular, ou o motivo de ela não ter vindo.
typedef Localizado = ({DiagnosticoDoAparelhoLocalizacao? local, String? aviso});

/// O retrato da conexão que vai para o atendente quando o cliente abre um chamado de
/// suporte: velocidade contra o nosso servidor, Wi-Fi (com o nome da rede) ou dados
/// móveis (com a operadora), e onde o celular está.
///
/// É a primeira rodada de perguntas de todo atendimento de "internet lenta"; com isto
/// na tela do NOC, o atendente começa pela resposta. O cliente é avisado no formulário
/// antes de enviar (tela_nova_conversa.dart), e o sistema pede a permissão de
/// localização na primeira vez.
///
/// Cada pedaço falha sozinho: sem localização ainda vai a velocidade, sem teste ainda
/// vai a rede. O que faltou entra em `avisos`, para o atendente saber o porquê.
class ColetorDeDiagnostico {
  ColetorDeDiagnostico(
    this.api, {
    Future<List<ConnectivityResult>> Function()? consultarRede,
    Future<Localizado> Function()? localizar,
    Future<String?> Function()? nomeDoWifi,
    Future<String?> Function()? operadora,
    Future<ResultadoDoTeste?> Function({required bool noMovel})? medir,
    DateTime Function()? agora,
    bool? naWeb,
  })  : _consultarRede = consultarRede ?? Connectivity().checkConnectivity,
        _localizar = localizar ?? _localizarPeloSistema,
        _nomeDoWifi = nomeDoWifi ?? _nomeDoWifiPeloSistema,
        _operadora = operadora ?? _operadoraPeloSistema,
        _agora = agora ?? DateTime.now,
        _naWeb = naWeb ?? kIsWeb {
    _medir = medir ?? _medirDeVerdade;
  }

  final Api api;
  final Future<List<ConnectivityResult>> Function() _consultarRede;
  final Future<Localizado> Function() _localizar;
  final Future<String?> Function() _nomeDoWifi;
  final Future<String?> Function() _operadora;
  late final Future<ResultadoDoTeste?> Function({required bool noMovel}) _medir;
  final DateTime Function() _agora;
  final bool _naWeb;

  Future<DiagnosticoDoAparelho> coletar() async {
    // UTC de propósito: o contrato exige fuso no carimbo, e o `toIso8601String` de
    // um DateTime local sai sem nenhum.
    final medidoEm = _agora().toUtc();
    final avisos = <String>[];

    List<ConnectivityResult> rede;
    try {
      rede = await _consultarRede();
    } catch (_) {
      rede = const [ConnectivityResult.other];
    }
    final tipo = ConexaoEstado.classificar(rede, naWeb: _naWeb);

    // Localização antes do nome do Wi-Fi: o Android só entrega o SSID depois que a
    // permissão de localização foi dada, e é este passo que a pede.
    final onde = await _localizar();
    if (onde.aviso != null) avisos.add(onde.aviso!);

    String? redeWifi;
    if (tipo == TipoDeConexao.wifi && !_naWeb && onde.aviso != 'localizacao_negada') {
      redeWifi = limparNomeDoWifi(await _nomeDoWifi().catchError((_) => null));
    }

    String? operadora;
    if (tipo == TipoDeConexao.movel && !_naWeb) {
      operadora = _limitar(await _operadora().catchError((_) => null));
    }

    bool? naRedeDaUpdown;
    if (tipo != TipoDeConexao.movel && tipo != TipoDeConexao.semConexao) {
      try {
        naRedeDaUpdown = (await api.origemDaConexao()).naRedeDaUpdown;
      } catch (_) {
        naRedeDaUpdown = null;
      }
    }

    ResultadoDoTeste? teste;
    if (tipo == TipoDeConexao.semConexao) {
      avisos.add('teste_sem_conexao');
    } else {
      try {
        teste = await _medir(noMovel: tipo == TipoDeConexao.movel);
      } catch (_) {
        teste = null;
      }
      if (teste == null) avisos.add('teste_falhou');
    }

    return DiagnosticoDoAparelho(
      medidoEm: medidoEm,
      conexao: switch (tipo) {
        TipoDeConexao.wifi => DiagnosticoDoAparelhoConexao.wifi,
        TipoDeConexao.cabo => DiagnosticoDoAparelhoConexao.cabo,
        TipoDeConexao.movel => DiagnosticoDoAparelhoConexao.movel,
        TipoDeConexao.semConexao => DiagnosticoDoAparelhoConexao.semConexao,
        TipoDeConexao.desconhecido => DiagnosticoDoAparelhoConexao.desconhecida,
      },
      redeWifi: redeWifi,
      operadora: operadora,
      naRedeDaUpdown: naRedeDaUpdown,
      localizacao: onde.local,
      velocidade: teste == null
          ? null
          : DiagnosticoDoAparelhoVelocidade(
              downloadMbps: _arredondar(teste.downloadMbps),
              uploadMbps: _arredondar(teste.uploadMbps),
              pingMs: teste.pingMs,
              jitterMs: teste.jitterMs,
              servidor: teste.servidor,
            ),
      avisos: avisos,
    );
  }

  /// No 4G o teste é mais curto: cada segundo a 100 Mega são 12 MB da franquia do
  /// cliente, e quem abriu chamado não pediu para gastar o pacote de dados.
  Future<ResultadoDoTeste?> _medirDeVerdade({required bool noMovel}) {
    final medidor = noMovel
        ? MedidorDeVelocidade(
            api,
            duracaoDownload: const Duration(seconds: 4),
            duracaoUpload: const Duration(seconds: 3),
          )
        : MedidorDeVelocidade(api);
    return medidor.medir((_) {});
  }

  /// O Android devolve o nome entre aspas, e `<unknown ssid>` quando não pode dizer
  /// (sem permissão, localização desligada). Isso não é nome de rede de ninguém.
  @visibleForTesting
  static String? limparNomeDoWifi(String? bruto) {
    if (bruto == null) return null;
    var nome = bruto.trim();
    if (nome.length >= 2 && nome.startsWith('"') && nome.endsWith('"')) {
      nome = nome.substring(1, nome.length - 1);
    }
    if (nome.isEmpty || nome == '<unknown ssid>' || nome == '0x') return null;
    return _limitar(nome);
  }

  static String? _limitar(String? s) {
    final t = s?.trim() ?? '';
    if (t.isEmpty) return null;
    return t.length > 64 ? t.substring(0, 64) : t;
  }

  static double _arredondar(double mbps) => (mbps * 10).roundToDouble() / 10;

  static Future<Localizado> _localizarPeloSistema() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        return (local: null, aviso: 'localizacao_desligada');
      }
      var permissao = await Geolocator.checkPermission();
      if (permissao == LocationPermission.denied) {
        permissao = await Geolocator.requestPermission();
      }
      if (permissao == LocationPermission.denied || permissao == LocationPermission.deniedForever) {
        return (local: null, aviso: 'localizacao_negada');
      }
      Position? posicao;
      try {
        posicao = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.high,
            timeLimit: Duration(seconds: 15),
          ),
        );
      } catch (_) {
        // Dentro de casa o GPS pode não fixar em 15 s; a última posição conhecida
        // (de minutos atrás) ainda diz em que rua o cliente está.
        posicao = kIsWeb ? null : await Geolocator.getLastKnownPosition();
      }
      if (posicao == null) return (local: null, aviso: 'localizacao_sem_sinal');
      return (
        local: DiagnosticoDoAparelhoLocalizacao(
          latitude: posicao.latitude,
          longitude: posicao.longitude,
          precisaoMetros: posicao.accuracy.isFinite && posicao.accuracy >= 0 ? posicao.accuracy : 0,
        ),
        aviso: null,
      );
    } catch (_) {
      return (local: null, aviso: 'localizacao_sem_sinal');
    }
  }

  static Future<String?> _nomeDoWifiPeloSistema() => NetworkInfo().getWifiName();

  static const _canalDeRede = MethodChannel('br.com.updown/rede');

  /// MainActivity.kt. Fora do Android o canal não existe e a chamada falha — e aí
  /// a operadora só fica de fora.
  static Future<String?> _operadoraPeloSistema() => _canalDeRede.invokeMethod<String>('operadora');
}

/// Mede e manda o diagnóstico do chamado recém-aberto.
///
/// Vem pelo Provider (main.dart): a tela de nova conversa só dispara se ele existir,
/// e os testes de tela não ligam GPS nem teste de velocidade de verdade.
class Diagnosticador {
  const Diagnosticador(this.api, {this.aoMedir});

  final Api api;

  /// O teste feito aqui também vira o "último teste" da home.
  final void Function(ResultadoDoTeste)? aoMedir;

  /// Sem prender a tela: o cliente já está na conversa enquanto isto roda. Falha é
  /// silenciosa — o chamado está aberto e o atendente pergunta o que faltar, como
  /// sempre fez.
  Future<void> diagnosticar(String chamadoId) async {
    try {
      final diagnostico = await ColetorDeDiagnostico(api).coletar();
      final v = diagnostico.velocidade;
      if (v != null) {
        aoMedir?.call(ResultadoDoTeste(
          pingMs: v.pingMs,
          jitterMs: v.jitterMs,
          downloadMbps: v.downloadMbps,
          uploadMbps: v.uploadMbps,
          servidor: v.servidor,
          medidoEm: diagnostico.medidoEm.toLocal(),
        ));
      }
      await api.enviarDiagnostico(chamadoId, diagnostico);
    } catch (e) {
      debugPrint('diagnóstico do chamado $chamadoId não foi: $e');
    }
  }
}
