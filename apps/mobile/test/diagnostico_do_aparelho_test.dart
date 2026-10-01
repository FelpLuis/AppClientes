import 'dart:convert';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/contratos.g.dart';
import 'package:updown_assinante/dados/diagnostico_do_aparelho.dart';
import 'package:updown_assinante/dados/medidor_de_velocidade.dart';

import 'ajuda_de_teste.dart';

/// Diagnóstico que vai ao atendente ao abrir chamado de suporte.
///
/// O que estes testes seguram: cada pedaço falha sozinho e diz por quê; o nome do
/// Wi-Fi não sai sem permissão de localização; operadora só no 4G; no 4G o teste é o
/// curto; e o carimbo sai com fuso, que é o que a API exige.

Future<(Api, ApiDeMentira)> _api() async {
  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste());
  return (api, rede);
}

final _teste = ResultadoDoTeste(
  pingMs: 7,
  jitterMs: 2,
  downloadMbps: 312.46,
  uploadMbps: 151.94,
  servidor: 'app.updown.com.br',
  medidoEm: DateTime(2026, 10, 1, 9),
);

const _aqui = DiagnosticoDoAparelhoLocalizacao(latitude: -7.23, longitude: -35.88, precisaoMetros: 12);

ColetorDeDiagnostico _coletor(
  Api api, {
  List<ConnectivityResult> rede = const [ConnectivityResult.wifi],
  Localizado onde = (local: _aqui, aviso: null),
  String? wifi = '"CASA_5G"',
  String? operadora = 'TIM',
  ResultadoDoTeste? teste,
  List<bool>? medidas,
}) =>
    ColetorDeDiagnostico(
      api,
      consultarRede: () async => rede,
      localizar: () async => onde,
      nomeDoWifi: () async => wifi,
      operadora: () async => operadora,
      medir: ({required bool noMovel}) async {
        medidas?.add(noMovel);
        return teste ?? _teste;
      },
      agora: () => DateTime.utc(2026, 10, 1, 12),
      naWeb: false,
    );

void main() {
  test('no Wi-Fi: nome da rede sem aspas, rede da UpDown, velocidade e local', () async {
    final (api, rede) = await _api();
    rede.responder('GET /velocidade/origem', {'naRedeDaUpdown': true});
    final medidas = <bool>[];

    final d = await _coletor(api, medidas: medidas).coletar();

    expect(d.conexao, DiagnosticoDoAparelhoConexao.wifi);
    expect(d.redeWifi, 'CASA_5G');
    expect(d.operadora, isNull, reason: 'operadora é dos dados móveis');
    expect(d.naRedeDaUpdown, isTrue);
    expect(d.localizacao?.latitude, -7.23);
    expect(d.velocidade?.downloadMbps, 312.5);
    expect(d.velocidade?.pingMs, 7);
    expect(d.avisos, isEmpty);
    expect(medidas, [false], reason: 'no Wi-Fi o teste é o completo');
    expect(d.paraJson()['medidoEm'], '2026-10-01T12:00:00.000Z');
  });

  test('no 4G: operadora, teste curto, sem perguntar se é a rede da UpDown', () async {
    final (api, rede) = await _api();
    final medidas = <bool>[];

    final d = await _coletor(api, rede: const [ConnectivityResult.mobile], medidas: medidas).coletar();

    expect(d.conexao, DiagnosticoDoAparelhoConexao.movel);
    expect(d.operadora, 'TIM');
    expect(d.redeWifi, isNull);
    expect(d.naRedeDaUpdown, isNull);
    expect(medidas, [true]);
    expect(rede.chamadas.where((c) => c.url.path.endsWith('/velocidade/origem')), isEmpty);
  });

  test('localização negada: não tenta o nome do Wi-Fi e diz por quê', () async {
    final (api, rede) = await _api();
    rede.responder('GET /velocidade/origem', {'naRedeDaUpdown': null});

    final d = await _coletor(api, onde: (local: null, aviso: 'localizacao_negada')).coletar();

    expect(d.localizacao, isNull);
    expect(d.redeWifi, isNull);
    expect(d.avisos, ['localizacao_negada']);
    expect(d.velocidade, isNotNull, reason: 'sem localização a velocidade ainda vai');
  });

  test('sem conexão: não mede e avisa', () async {
    final (api, _) = await _api();
    final medidas = <bool>[];

    final d = await _coletor(api, rede: const [ConnectivityResult.none], medidas: medidas).coletar();

    expect(d.conexao, DiagnosticoDoAparelhoConexao.semConexao);
    expect(d.velocidade, isNull);
    expect(medidas, isEmpty);
    expect(d.avisos, contains('teste_sem_conexao'));
  });

  test('o nome que o Android dá quando não pode dizer não vira nome de rede', () {
    expect(ColetorDeDiagnostico.limparNomeDoWifi('<unknown ssid>'), isNull);
    expect(ColetorDeDiagnostico.limparNomeDoWifi('""'), isNull);
    expect(ColetorDeDiagnostico.limparNomeDoWifi(null), isNull);
    expect(ColetorDeDiagnostico.limparNomeDoWifi('"Rede do Zé"'), 'Rede do Zé');
    expect(ColetorDeDiagnostico.limparNomeDoWifi('x' * 80)!.length, 64);
  });

  test('a API recebe o diagnóstico no chamado', () async {
    final (api, rede) = await _api();
    rede.responder('GET /velocidade/origem', {'naRedeDaUpdown': true});
    rede.responder('POST /tickets/0190a0b0-0000-7000-8000-000000000001/diagnostico', <String, Object>{});
    final d = await _coletor(api).coletar();

    await api.enviarDiagnostico('0190a0b0-0000-7000-8000-000000000001', d);

    final envio = rede.chamadas.last as http.Request;
    expect(envio.method, 'POST');
    expect(envio.url.path, endsWith('/tickets/0190a0b0-0000-7000-8000-000000000001/diagnostico'));
    final corpo = jsonDecode(envio.body) as Map<String, dynamic>;
    expect(corpo['redeWifi'], 'CASA_5G');
    expect((corpo['localizacao'] as Map)['longitude'], -35.88);
  });
}
