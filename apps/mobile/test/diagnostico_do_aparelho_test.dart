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
  String motivoSemNome = 'localizacao_aproximada',
}) => ColetorDeDiagnostico(
  api,
  consultarRede: () async => rede,
  localizar: () async => onde,
  nomeDoWifi: () async => wifi,
  motivoSemNomeDoWifi: () async => motivoSemNome,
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

  test('Wi-Fi sem nome com a localização liberada: diz o porquê ao atendente', () async {
    final (api, rede) = await _api();
    rede.responder('GET /velocidade/origem', {'naRedeDaUpdown': true});

    final d = await _coletor(api, wifi: '<unknown ssid>').coletar();

    expect(d.redeWifi, isNull);
    expect(d.avisos, ['localizacao_aproximada']);
  });

  test('localização desligada: o aviso dela já explica o nome que faltou', () async {
    final (api, rede) = await _api();
    rede.responder('GET /velocidade/origem', {'naRedeDaUpdown': true});

    final d = await _coletor(
      api,
      wifi: '<unknown ssid>',
      onde: (local: null, aviso: 'localizacao_desligada'),
    ).coletar();

    expect(d.avisos, ['localizacao_desligada']);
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

  group('leitura de 20 s', () {
    ColetorDeDiagnostico aoVivo(
      Api api, {
      required List<ConnectivityResult> rede,
      required void Function() pediuLocal,
      required List<String> medidas,
      DiagnosticoDoAparelhoLocalizacao? local = _aqui,
      String? wifi = '"CASA_5G"',
    }) => ColetorDeDiagnostico(
      api,
      consultarRede: () async => rede,
      localizar: () async {
        pediuLocal();
        return (local: null, aviso: null);
      },
      localizarSemPedir: () async => local,
      nomeDoWifi: () async => wifi,
      motivoSemNomeDoWifi: () async => 'localizacao_desligada',
      operadora: () async => 'TIM',
      medir: ({required bool noMovel}) async {
        medidas.add('abertura');
        return _teste;
      },
      medirAoVivo: () async {
        medidas.add('ao vivo');
        return _teste;
      },
      agora: () => DateTime.utc(2026, 10, 1, 12),
      naWeb: false,
    );

    test('no Wi-Fi: rede, local e teste curto, sem pedir permissão', () async {
      final (api, rede) = await _api();
      var pediuLocal = false;
      final medidas = <String>[];

      final c = await aoVivo(
        api,
        rede: const [ConnectivityResult.wifi],
        pediuLocal: () => pediuLocal = true,
        medidas: medidas,
      ).lerConexao();

      expect(c.conexao, ConexaoDoAparelhoConexao.wifi);
      expect(c.redeWifi, 'CASA_5G');
      expect(c.operadora, isNull);
      expect(c.localizacao?.latitude, -7.23);
      expect(c.velocidade?.downloadMbps, 312.5);
      expect(pediuLocal, isFalse, reason: 'diálogo de permissão no meio da conversa, não');
      expect(medidas, ['ao vivo'], reason: 'o teste curto, não o da abertura');
      expect(rede.chamadas, isEmpty, reason: 'a API decide a rede da UpDown pelo IP do envio');
    });

    test('no Wi-Fi sem nome: a leitura diz por quê', () async {
      final (api, _) = await _api();
      final c = await aoVivo(
        api,
        rede: const [ConnectivityResult.wifi],
        pediuLocal: () {},
        medidas: <String>[],
        wifi: '<unknown ssid>',
      ).lerConexao();
      expect(c.redeWifi, isNull);
      expect(c.avisos, ['localizacao_desligada']);
      expect(c.paraJson()['avisos'], ['localizacao_desligada']);
    });

    test('com o nome do Wi-Fi não vai aviso', () async {
      final (api, _) = await _api();
      final c = await aoVivo(api, rede: const [ConnectivityResult.wifi], pediuLocal: () {}, medidas: <String>[]).lerConexao();
      expect(c.avisos, isNull);
    });

    test('no 4G: operadora e local, sem teste de velocidade', () async {
      final (api, _) = await _api();
      final medidas = <String>[];
      final c = await aoVivo(
        api,
        rede: const [ConnectivityResult.mobile],
        pediuLocal: () {},
        medidas: medidas,
      ).lerConexao();
      expect(c.conexao, ConexaoDoAparelhoConexao.movel);
      expect(c.operadora, 'TIM');
      expect(c.redeWifi, isNull);
      expect(c.localizacao, isNotNull);
      expect(c.velocidade, isNull);
      expect(medidas, isEmpty, reason: 'não gasta o pacote de dados do cliente');
      expect(c.paraJson()['velocidade'], isNull);
    });

    test('sem permissão de local: a leitura vai sem ele', () async {
      final (api, _) = await _api();
      final c = await aoVivo(
        api,
        rede: const [ConnectivityResult.wifi],
        pediuLocal: () {},
        medidas: <String>[],
        local: null,
      ).lerConexao();
      expect(c.localizacao, isNull);
      expect(c.velocidade, isNotNull);
    });

    testWidgets('o vigia relê a cada 20 s e para quando mandam', (tester) async {
      final enviadas = <ConexaoDoAparelho>[];
      var tipo = ConexaoDoAparelhoConexao.wifi;
      final vigia = VigiaDeConexao(
        ler: () async => ConexaoDoAparelho(medidoEm: DateTime.utc(2026, 10, 1), conexao: tipo),
        enviar: (c) async => enviadas.add(c),
        seguirCicloDeVida: false,
      )..iniciar();

      await tester.pump();
      expect(enviadas, hasLength(1), reason: 'lê na hora em que a conversa abre');

      tipo = ConexaoDoAparelhoConexao.movel;
      await tester.pump(const Duration(seconds: 20));
      expect(enviadas, hasLength(2));
      expect(enviadas.last.conexao, ConexaoDoAparelhoConexao.movel);

      await tester.pump(const Duration(seconds: 19));
      expect(enviadas, hasLength(2), reason: 'nada antes dos 20 s');

      vigia.parar();
      await tester.pump(const Duration(seconds: 60));
      expect(enviadas, hasLength(2));
    });

    testWidgets('o pedido de permissão vem antes da primeira leitura, uma vez só', (tester) async {
      final ordem = <String>[];
      final vigia = VigiaDeConexao(
        ler: () async {
          ordem.add('leu');
          return ConexaoDoAparelho(medidoEm: DateTime.utc(2026, 10, 1), conexao: ConexaoDoAparelhoConexao.wifi);
        },
        enviar: (_) async {},
        preparar: () async => ordem.add('pediu'),
        seguirCicloDeVida: false,
      )..iniciar();

      await tester.pump();
      await tester.pump(const Duration(seconds: 40));
      expect(ordem, ['pediu', 'leu', 'leu', 'leu']);
      vigia.parar();
    });

    testWidgets('envio lento não empilha leituras', (tester) async {
      var leituras = 0;
      final vigia = VigiaDeConexao(
        ler: () async {
          leituras++;
          return ConexaoDoAparelho(medidoEm: DateTime.utc(2026, 10, 1), conexao: ConexaoDoAparelhoConexao.wifi);
        },
        enviar: (_) => Future<void>.delayed(const Duration(seconds: 45)),
        seguirCicloDeVida: false,
      )..iniciar();

      await tester.pump(const Duration(seconds: 41));
      expect(leituras, 1, reason: 'a rodada anterior ainda não terminou');
      await tester.pump(const Duration(seconds: 19));
      expect(leituras, 2);
      vigia.parar();
      await tester.pump(const Duration(seconds: 60));
    });
  });
}
