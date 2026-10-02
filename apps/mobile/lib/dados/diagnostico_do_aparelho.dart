import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart' show AppLifecycleListener;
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
    Future<DiagnosticoDoAparelhoLocalizacao?> Function()? localizarSemPedir,
    Future<ResultadoDoTeste?> Function()? medirAoVivo,
    Future<String> Function()? motivoSemNomeDoWifi,
    Future<void> Function()? pedirLocalizacao,
    DateTime Function()? agora,
    bool? naWeb,
  }) : _consultarRede = consultarRede ?? Connectivity().checkConnectivity,
       _localizar = localizar ?? _localizarPeloSistema,
       _localizarSemPedir = localizarSemPedir ?? _localizarSemPedirPeloSistema,
       _medirAoVivo = medirAoVivo ?? _medirAoVivoDeVerdade,
       _motivoSemNomeDoWifi = motivoSemNomeDoWifi ?? _motivoSemNomeDoWifiPeloSistema,
       _pedirLocalizacao = pedirLocalizacao ?? _pedirLocalizacaoPeloSistema,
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
  final Future<DiagnosticoDoAparelhoLocalizacao?> Function() _localizarSemPedir;
  final Future<ResultadoDoTeste?> Function() _medirAoVivo;
  final Future<String> Function() _motivoSemNomeDoWifi;
  final Future<void> Function() _pedirLocalizacao;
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
      // Negada e desligada já estão nos avisos; sobra a permissão aproximada ou o
      // aparelho que não conta mesmo com tudo liberado.
      if (redeWifi == null && onde.aviso != 'localizacao_desligada') {
        avisos.add(await _motivoSemNomeDoWifi().catchError((_) => 'wifi_sem_nome'));
      }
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
      velocidade: teste == null ? null : _velocidadeDe(teste),
      avisos: avisos,
    );
  }

  /// A leitura que o [VigiaDeConexao] repete a cada 20 s: rede e operadora, onde o
  /// celular está e, no Wi-Fi ou no cabo, um teste de velocidade curto. No 4G não
  /// mede: um teste a cada 20 s acabaria com o pacote de dados do cliente.
  ///
  /// Nunca pede permissão: sem a de localização (negada na abertura), o local e o
  /// nome do Wi-Fi só ficam de fora.
  Future<ConexaoDoAparelho> lerConexao() async {
    final medidoEm = _agora().toUtc();
    List<ConnectivityResult> rede;
    try {
      rede = await _consultarRede();
    } catch (_) {
      rede = const [ConnectivityResult.other];
    }
    final tipo = ConexaoEstado.classificar(rede, naWeb: _naWeb);
    final wifi = tipo == TipoDeConexao.wifi && !_naWeb;
    final movel = tipo == TipoDeConexao.movel && !_naWeb;
    final mede = tipo == TipoDeConexao.wifi || tipo == TipoDeConexao.cabo;
    // GPS e teste ao mesmo tempo: em sequência a rodada passaria dos 20 s.
    final onde = _localizarSemPedir().catchError((_) => null);
    final teste = mede ? _medirAoVivo().catchError((_) => null) : Future<ResultadoDoTeste?>.value();
    final medido = await teste;
    final redeWifi = wifi ? limparNomeDoWifi(await _nomeDoWifi().catchError((_) => null)) : null;
    // Sem o nome, o atendente precisa saber se é algo que o cliente resolve
    // (ligar a localização, dar a precisa) ou se o aparelho não conta mesmo.
    final semNome = wifi && redeWifi == null ? await _motivoSemNomeDoWifi().catchError((_) => 'wifi_sem_nome') : null;
    return ConexaoDoAparelho(
      localizacao: await onde,
      velocidade: medido == null ? null : _velocidadeDe(medido),
      medidoEm: medidoEm,
      conexao: switch (tipo) {
        TipoDeConexao.wifi => ConexaoDoAparelhoConexao.wifi,
        TipoDeConexao.cabo => ConexaoDoAparelhoConexao.cabo,
        TipoDeConexao.movel => ConexaoDoAparelhoConexao.movel,
        TipoDeConexao.semConexao => ConexaoDoAparelhoConexao.semConexao,
        TipoDeConexao.desconhecido => ConexaoDoAparelhoConexao.desconhecida,
      },
      redeWifi: redeWifi,
      operadora: movel ? _limitar(await _operadora().catchError((_) => null)) : null,
      avisos: semNome == null ? null : [semNome],
    );
  }

  /// Uma vez, quando a conversa de suporte abre: a permissão de localização dada na
  /// abertura do chamado pode ter caído ("só desta vez" vale até o app ir para
  /// segundo plano), e sem ela o Android esconde o nome do Wi-Fi. Só pergunta se o
  /// sistema ainda deixa — negada de vez, ou com a localização desligada, não insiste.
  Future<void> pedirLocalizacaoSeCaiu() => _naWeb ? Future.value() : _pedirLocalizacao().catchError((_) {});

  /// No 4G o teste é mais curto: cada segundo a 100 Mega são 12 MB da franquia do
  /// cliente, e quem abriu chamado não pediu para gastar o pacote de dados.
  Future<ResultadoDoTeste?> _medirDeVerdade({required bool noMovel}) {
    final medidor = noMovel
        ? MedidorDeVelocidade(duracaoDownload: const Duration(seconds: 4), duracaoUpload: const Duration(seconds: 3))
        : MedidorDeVelocidade();
    return medidor.medir((_) {});
  }

  /// O teste que se repete com a conversa aberta: uns 6 s de linha cheia a cada 20,
  /// para sobrar banda ao que o cliente está fazendo. Continua com várias conexões —
  /// com uma só, um plano de 500 Mega apareceria pela metade para o atendente.
  static Future<ResultadoDoTeste?> _medirAoVivoDeVerdade() => MedidorDeVelocidade(
    duracaoDownload: const Duration(seconds: 3),
    duracaoUpload: const Duration(seconds: 2),
    amostrasDePing: 3,
  ).medir((_) {});

  static DiagnosticoDoAparelhoVelocidade _velocidadeDe(ResultadoDoTeste t) => DiagnosticoDoAparelhoVelocidade(
    downloadMbps: _arredondar(t.downloadMbps),
    uploadMbps: _arredondar(t.uploadMbps),
    pingMs: t.pingMs,
    jitterMs: t.jitterMs,
    servidor: t.servidor,
  );

  /// O Android devolve o nome entre aspas, e `<unknown ssid>` quando não pode dizer
  /// (sem permissão, localização desligada). Isso não é nome de rede de ninguém.
  /// Também usado pela tela "Status da minha conexão" (detalhes_da_rede.dart).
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
          locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)),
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

  /// A localização da releitura de 20 s: só com a permissão já dada (nada de diálogo
  /// no meio da conversa) e com prazo curto — sem fixar a tempo, vale a última
  /// posição conhecida.
  static Future<DiagnosticoDoAparelhoLocalizacao?> _localizarSemPedirPeloSistema() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return null;
      final permissao = await Geolocator.checkPermission();
      if (permissao != LocationPermission.always && permissao != LocationPermission.whileInUse) return null;
      Position? posicao;
      try {
        posicao = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 8)),
        );
      } catch (_) {
        posicao = kIsWeb ? null : await Geolocator.getLastKnownPosition();
      }
      if (posicao == null) return null;
      return DiagnosticoDoAparelhoLocalizacao(
        latitude: posicao.latitude,
        longitude: posicao.longitude,
        precisaoMetros: posicao.accuracy.isFinite && posicao.accuracy >= 0 ? posicao.accuracy : 0,
      );
    } catch (_) {
      return null;
    }
  }

  static Future<String?> _nomeDoWifiPeloSistema() => NetworkInfo().getWifiName();

  /// O Android só entrega o SSID com a localização ligada e a permissão PRECISA
  /// dada; a aproximada (Android 12+) também devolve `<unknown ssid>`.
  static Future<String> _motivoSemNomeDoWifiPeloSistema() async {
    if (!await Geolocator.isLocationServiceEnabled()) return 'localizacao_desligada';
    final permissao = await Geolocator.checkPermission();
    if (permissao == LocationPermission.denied || permissao == LocationPermission.deniedForever) {
      return 'localizacao_negada';
    }
    if (await Geolocator.getLocationAccuracy() == LocationAccuracyStatus.reduced) return 'localizacao_aproximada';
    return 'wifi_sem_nome';
  }

  static Future<void> _pedirLocalizacaoPeloSistema() async {
    if (!await Geolocator.isLocationServiceEnabled()) return;
    if (await Geolocator.checkPermission() == LocationPermission.denied) await Geolocator.requestPermission();
  }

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
        aoMedir?.call(
          ResultadoDoTeste(
            pingMs: v.pingMs,
            jitterMs: v.jitterMs,
            downloadMbps: v.downloadMbps,
            uploadMbps: v.uploadMbps,
            servidor: v.servidor,
            medidoEm: diagnostico.medidoEm.toLocal(),
          ),
        );
      }
      await api.enviarDiagnostico(chamadoId, diagnostico);
    } catch (e) {
      debugPrint('diagnóstico do chamado $chamadoId não foi: $e');
    }
  }

  /// Relê conexão, local e velocidade a cada 20 s enquanto a conversa estiver na
  /// tela. Quem chama guarda o vigia e chama `parar()` ao sair.
  VigiaDeConexao vigiarConexao(String chamadoId) {
    final coletor = ColetorDeDiagnostico(api);
    return VigiaDeConexao(
      ler: coletor.lerConexao,
      enviar: (leitura) => api.enviarConexao(chamadoId, leitura),
      preparar: coletor.pedirLocalizacaoSeCaiu,
    )..iniciar();
  }
}

/// A leitura repetida a cada 20 s com a conversa de suporte aberta: o atendente vê
/// na hora quando o celular larga o Wi-Fi e cai no 4G (ou troca de rede), que é
/// justamente o que costuma acontecer no meio de um "a internet está caindo", e
/// quanto a internet está entregando agora, não só na abertura do chamado.
///
/// Só com o app em primeiro plano: em segundo plano o cliente não está mais na
/// conversa, e o Android suspende o app de qualquer jeito. Ao voltar, lê na hora.
class VigiaDeConexao {
  VigiaDeConexao({
    required this.ler,
    required this.enviar,
    this.preparar,
    this.intervalo = const Duration(seconds: 20),
    this.seguirCicloDeVida = true,
  });

  final Future<ConexaoDoAparelho> Function() ler;
  final Future<void> Function(ConexaoDoAparelho) enviar;

  /// Roda uma vez, antes da primeira leitura (o pedido de permissão de localização):
  /// ao abrir a conversa, nunca no meio dela.
  final Future<void> Function()? preparar;
  final Duration intervalo;

  /// Desligado nos testes, que controlam o relógio sem um app em volta.
  final bool seguirCicloDeVida;

  Timer? _relogio;
  AppLifecycleListener? _ciclo;
  bool _lendo = false;
  bool _parado = false;

  void iniciar() {
    if (seguirCicloDeVida) {
      _ciclo = AppLifecycleListener(onResume: _retomar, onHide: _pausar);
    }
    final antes = preparar;
    if (antes == null) {
      _retomar();
      return;
    }
    unawaited(antes().catchError((_) {}).whenComplete(_retomar));
  }

  void _retomar() {
    if (_parado) return;
    _relogio?.cancel();
    _relogio = Timer.periodic(intervalo, (_) => _rodada());
    unawaited(_rodada());
  }

  void _pausar() {
    _relogio?.cancel();
    _relogio = null;
  }

  /// Uma rodada de cada vez: com a rede ruim, teste e envio podem passar de 20 s,
  /// e empilhar pedidos só pioraria a conexão que se está tentando observar.
  Future<void> _rodada() async {
    if (_lendo || _parado) return;
    _lendo = true;
    try {
      final leitura = await ler();
      if (!_parado) await enviar(leitura);
    } catch (e) {
      debugPrint('leitura de conexão não foi: $e');
    } finally {
      _lendo = false;
    }
  }

  void parar() {
    _parado = true;
    _pausar();
    _ciclo?.dispose();
    _ciclo = null;
  }
}
