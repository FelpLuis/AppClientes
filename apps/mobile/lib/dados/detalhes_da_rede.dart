import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:network_info_plus/network_info_plus.dart';

import '../estado/conexao_estado.dart';
import 'diagnostico_do_aparelho.dart';
import 'medidor_de_velocidade.dart';

/// O que o sistema conta do Wi-Fi (nome, endereços) via `network_info_plus`.
typedef DadosDoWifi = ({
  String? nome,
  String? bssid,
  String? ip,
  String? gateway,
  String? mascara,
  String? ipv6,
});

/// O retrato da rede em uso, para a tela "Status da minha conexão".
///
/// Tudo é opcional: cada aparelho conta uma parte (o nome do Wi-Fi exige a permissão
/// de localização, a geração 4G/5G só vem no Android 10+, o navegador não conta quase
/// nada). A tela mostra o que veio e omite o resto.
@immutable
class DetalhesDaRede {
  const DetalhesDaRede({
    required this.tipo,
    this.nomeDoWifi,
    this.bssid,
    this.ipLocal,
    this.gateway,
    this.mascara,
    this.ipv6,
    this.sinalWifiDbm,
    this.velocidadeDoLinkMbps,
    this.frequenciaMhz,
    this.operadora,
    this.geracao,
    this.nivelDoSinalMovel,
    this.sinalMovelDbm,
    this.roaming,
    this.ipPublico,
    this.localizacaoPermitida = true,
  });

  final TipoDeConexao tipo;

  final String? nomeDoWifi;
  final String? bssid;
  final String? ipLocal;
  final String? gateway;
  final String? mascara;
  final String? ipv6;
  final int? sinalWifiDbm;
  final int? velocidadeDoLinkMbps;
  final int? frequenciaMhz;

  final String? operadora;

  /// "5G", "4G", "3G" ou "2G".
  final String? geracao;

  /// 0 a 4, as barrinhas da barra de status.
  final int? nivelDoSinalMovel;
  final int? sinalMovelDbm;
  final bool? roaming;

  /// O endereço com que o celular sai para a internet, visto pelo servidor de teste
  /// de velocidade da UpDown.
  final String? ipPublico;

  /// Sem ela o Android não entrega o nome do Wi-Fi; a tela oferece pedir.
  final bool localizacaoPermitida;

  /// "2,4 GHz", "5 GHz" ou "6 GHz".
  String? get faixa => switch (frequenciaMhz) {
        null => null,
        final int f when f >= 2400 && f < 2500 => '2,4 GHz',
        final int f when f >= 4900 && f < 5925 => '5 GHz',
        final int f when f >= 5925 && f <= 7125 => '6 GHz',
        _ => null,
      };

  int? get canal => switch (frequenciaMhz) {
        null => null,
        2484 => 14,
        final int f when f >= 2412 && f < 2484 => (f - 2407) ~/ 5,
        final int f when f >= 4900 && f < 5925 => (f - 5000) ~/ 5,
        final int f when f >= 5925 && f <= 7125 => (f - 5950) ~/ 5,
        _ => null,
      };

  /// Em palavras, porque "-67 dBm" não diz nada a quem não é técnico.
  String? get qualidadeDoWifi => switch (sinalWifiDbm) {
        null => null,
        final int d when d >= -55 => 'Excelente',
        final int d when d >= -67 => 'Bom',
        final int d when d >= -75 => 'Regular',
        _ => 'Fraco',
      };

  String? get qualidadeDoMovel => switch (nivelDoSinalMovel) {
        null => null,
        final int n when n >= 4 => 'Excelente',
        3 => 'Bom',
        2 => 'Regular',
        1 => 'Fraco',
        _ => 'Sem sinal',
      };
}

/// Lê [DetalhesDaRede] do sistema. Nunca pede permissão sozinho: o pedido de
/// localização é um botão na tela, que o cliente toca se quiser ver o nome do Wi-Fi.
///
/// As fontes são injetáveis para os testes; cada uma que falha só deixa o seu pedaço
/// de fora.
class LeitorDeRede {
  LeitorDeRede({
    Future<List<ConnectivityResult>> Function()? consultarRede,
    Future<DadosDoWifi> Function()? lerWifi,
    Future<Map<Object?, Object?>?> Function()? lerNativo,
    Future<String?> Function()? ipPublico,
    Future<bool> Function()? localizacaoPermitida,
    bool? naWeb,
  })  : _consultarRede = consultarRede ?? Connectivity().checkConnectivity,
        _lerWifi = lerWifi ?? _lerWifiPeloSistema,
        _lerNativo = lerNativo ?? _lerNativoPeloSistema,
        _ipPublico = ipPublico ?? MedidorDeVelocidade().consultarIp,
        _localizacaoPermitida = localizacaoPermitida ?? _localizacaoPermitidaPeloSistema,
        _naWeb = naWeb ?? kIsWeb;

  final Future<List<ConnectivityResult>> Function() _consultarRede;
  final Future<DadosDoWifi> Function() _lerWifi;
  final Future<Map<Object?, Object?>?> Function() _lerNativo;
  final Future<String?> Function() _ipPublico;
  final Future<bool> Function() _localizacaoPermitida;
  final bool _naWeb;

  Future<DetalhesDaRede> ler() async {
    List<ConnectivityResult> rede;
    try {
      rede = await _consultarRede();
    } catch (_) {
      rede = const [ConnectivityResult.other];
    }
    final tipo = ConexaoEstado.classificar(rede, naWeb: _naWeb);
    if (tipo == TipoDeConexao.semConexao) return DetalhesDaRede(tipo: tipo);

    // O IP público vai e volta pelo servidor de teste: começa já, em paralelo.
    final publico = _ipPublico().catchError((_) => null);
    if (_naWeb) return DetalhesDaRede(tipo: tipo, ipPublico: await publico);

    final nativo = await _lerNativo().catchError((_) => null) ?? const {};
    final wifi = tipo == TipoDeConexao.wifi;
    final movel = tipo == TipoDeConexao.movel;

    DadosDoWifi? dados;
    var permitida = true;
    if (wifi) {
      permitida = await _localizacaoPermitida().catchError((_) => false);
      dados = await _lerWifi().catchError((_) => _semDados);
    }

    return DetalhesDaRede(
      tipo: tipo,
      nomeDoWifi: ColetorDeDiagnostico.limparNomeDoWifi(dados?.nome),
      bssid: _bssid(dados?.bssid),
      ipLocal: _texto(dados?.ip),
      gateway: _texto(dados?.gateway),
      mascara: _texto(dados?.mascara),
      ipv6: _texto(dados?.ipv6),
      sinalWifiDbm: wifi ? _inteiro(nativo['sinalWifiDbm']) : null,
      velocidadeDoLinkMbps: wifi ? _inteiro(nativo['velocidadeDoLinkMbps']) : null,
      frequenciaMhz: wifi ? _inteiro(nativo['frequenciaMhz']) : null,
      operadora: movel ? _texto(nativo['operadora']) : null,
      geracao: movel ? _texto(nativo['geracao']) : null,
      nivelDoSinalMovel: movel ? _inteiro(nativo['nivelDoSinalMovel']) : null,
      sinalMovelDbm: movel ? _inteiro(nativo['sinalMovelDbm']) : null,
      roaming: movel ? nativo['roaming'] as bool? : null,
      ipPublico: await publico,
      localizacaoPermitida: permitida,
    );
  }

  static const DadosDoWifi _semDados =
      (nome: null, bssid: null, ip: null, gateway: null, mascara: null, ipv6: null);

  static String? _texto(Object? v) {
    final t = v is String ? v.trim() : '';
    return t.isEmpty ? null : t;
  }

  static int? _inteiro(Object? v) => v is num ? v.toInt() : null;

  /// Sem permissão de localização o Android devolve este endereço falso.
  static String? _bssid(String? v) {
    final t = _texto(v);
    return t == null || t == '02:00:00:00:00:00' ? null : t;
  }

  static Future<DadosDoWifi> _lerWifiPeloSistema() async {
    final info = NetworkInfo();
    Future<String?> seguro(Future<String?> Function() f) => f().catchError((_) => null);
    return (
      nome: await seguro(info.getWifiName),
      bssid: await seguro(info.getWifiBSSID),
      ip: await seguro(info.getWifiIP),
      gateway: await seguro(info.getWifiGatewayIP),
      mascara: await seguro(info.getWifiSubmask),
      ipv6: await seguro(info.getWifiIPv6),
    );
  }

  static const _canalDeRede = MethodChannel('br.com.updown/rede');

  /// MainActivity.kt. Fora do Android o canal não existe e a chamada falha — e aí
  /// sinal, faixa e operadora só ficam de fora.
  static Future<Map<Object?, Object?>?> _lerNativoPeloSistema() =>
      _canalDeRede.invokeMethod<Map<Object?, Object?>>('detalhes');

  static Future<bool> _localizacaoPermitidaPeloSistema() async {
    final p = await Geolocator.checkPermission();
    return p == LocationPermission.always || p == LocationPermission.whileInUse;
  }
}
