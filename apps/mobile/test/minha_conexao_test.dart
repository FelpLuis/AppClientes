import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/detalhes_da_rede.dart';
import 'package:updown_assinante/estado/conexao_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/rede/tela_minha_conexao.dart';

import 'ajuda_de_teste.dart';

/// "Status da minha conexão": Wi-Fi ou dados móveis, e os dados da rede em uso.
///
/// O que estes testes seguram: cada tipo de rede mostra os seus dados (e não os do
/// outro); o nome do Wi-Fi sem permissão vira um pedido explícito, nunca um diálogo
/// do nada; e o que o sistema não contou fica de fora em vez de virar "0".

const DadosDoWifi _wifiDeCasa = (
  nome: '"UpDown-6666"',
  bssid: 'a4:2b:b0:11:22:33',
  ip: '192.168.1.23',
  gateway: '192.168.1.1',
  mascara: '255.255.255.0',
  ipv6: null,
);

LeitorDeRede _leitor({
  List<ConnectivityResult> rede = const [ConnectivityResult.wifi],
  DadosDoWifi wifi = _wifiDeCasa,
  Map<Object?, Object?>? nativo,
  bool permitida = true,
}) =>
    LeitorDeRede(
      consultarRede: () async => rede,
      lerWifi: () async => wifi,
      lerNativo: () async => nativo,
      ipPublico: () async => '203.0.113.7',
      localizacaoPermitida: () async => permitida,
      naWeb: false,
    );

Future<void> _montar(
  WidgetTester tester,
  LeitorDeRede leitor, {
  List<ConnectivityResult> rede = const [ConnectivityResult.wifi],
  Future<void> Function()? pedirLocalizacao,
}) async {
  tester.view.physicalSize = const Size(1000, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);

  final http = ApiDeMentira()..responder('GET /velocidade/origem', {'naRedeDaUpdown': true});
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: http);
  await api.definirSessao(sessaoDeTeste());

  await tester.pumpWidget(
    ChangeNotifierProvider<ConexaoEstado>(
      create: (_) => conexaoDeTeste(api, rede: rede),
      child: MaterialApp(
        theme: nocTema(escuro: false),
        home: TelaMinhaConexao(leitor: leitor, pedirLocalizacao: pedirLocalizacao),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('DetalhesDaRede', () {
    test('faixa e canal saem da frequência', () {
      expect(const DetalhesDaRede(tipo: TipoDeConexao.wifi, frequenciaMhz: 2437).faixa, '2,4 GHz');
      expect(const DetalhesDaRede(tipo: TipoDeConexao.wifi, frequenciaMhz: 2437).canal, 6);
      expect(const DetalhesDaRede(tipo: TipoDeConexao.wifi, frequenciaMhz: 5180).faixa, '5 GHz');
      expect(const DetalhesDaRede(tipo: TipoDeConexao.wifi, frequenciaMhz: 5180).canal, 36);
      expect(const DetalhesDaRede(tipo: TipoDeConexao.wifi).faixa, isNull);
    });

    test('o sinal vira palavra', () {
      expect(const DetalhesDaRede(tipo: TipoDeConexao.wifi, sinalWifiDbm: -50).qualidadeDoWifi, 'Excelente');
      expect(const DetalhesDaRede(tipo: TipoDeConexao.wifi, sinalWifiDbm: -80).qualidadeDoWifi, 'Fraco');
      expect(const DetalhesDaRede(tipo: TipoDeConexao.movel, nivelDoSinalMovel: 3).qualidadeDoMovel, 'Bom');
    });
  });

  testWidgets('no Wi-Fi mostra nome, sinal, faixa e endereços — e nada de operadora', (tester) async {
    await _montar(
      tester,
      _leitor(nativo: {'sinalWifiDbm': -61, 'frequenciaMhz': 5180, 'velocidadeDoLinkMbps': 866, 'operadora': 'Vivo'}),
    );

    expect(find.text('Você está no Wi-Fi da UpDown'), findsOneWidget);
    expect(find.text('Dados do Wi-Fi'), findsOneWidget);
    expect(find.text('UpDown-6666'), findsOneWidget);
    expect(find.text('Bom · -61 dBm'), findsOneWidget);
    expect(find.text('5 GHz · canal 36'), findsOneWidget);
    expect(find.text('866 Mbps'), findsOneWidget);
    expect(find.text('192.168.1.23'), findsOneWidget);
    expect(find.text('192.168.1.1'), findsOneWidget);
    expect(find.text('203.0.113.7'), findsOneWidget);
    expect(find.text('Operadora'), findsNothing);
    expect(find.text('IPv6'), findsNothing);
  });

  testWidgets('nos dados móveis mostra operadora, 4G/5G e sinal', (tester) async {
    await _montar(
      tester,
      _leitor(
        rede: [ConnectivityResult.mobile],
        nativo: {'operadora': 'Vivo', 'geracao': '5G', 'nivelDoSinalMovel': 3, 'sinalMovelDbm': -95, 'roaming': false, 'sinalWifiDbm': -40},
      ),
      rede: [ConnectivityResult.mobile],
    );

    expect(find.text('Você está no 4G, não no Wi-Fi'), findsOneWidget);
    expect(find.text('Dados móveis'), findsOneWidget);
    expect(find.text('Vivo'), findsOneWidget);
    expect(find.text('5G'), findsOneWidget);
    expect(find.text('Bom · 3 de 4 barras · -95 dBm'), findsOneWidget);
    expect(find.text('Não'), findsOneWidget);
    expect(find.text('Dados do Wi-Fi'), findsNothing);
    expect(find.text('Nome da rede'), findsNothing);
  });

  testWidgets('sem a permissão de localização, o nome do Wi-Fi vira um pedido com botão', (tester) async {
    var pediu = 0;
    var permitida = false;
    final leitor = LeitorDeRede(
      consultarRede: () async => const [ConnectivityResult.wifi],
      lerWifi: () async => permitida ? _wifiDeCasa : (nome: '<unknown ssid>', bssid: '02:00:00:00:00:00', ip: '192.168.1.23', gateway: null, mascara: null, ipv6: null),
      lerNativo: () async => null,
      ipPublico: () async => null,
      localizacaoPermitida: () async => permitida,
      naWeb: false,
    );
    await _montar(tester, leitor, pedirLocalizacao: () async {
      pediu++;
      permitida = true;
    });

    expect(pediu, 0, reason: 'abrir a tela não pode pedir permissão sozinho');
    expect(find.text('02:00:00:00:00:00'), findsNothing);
    await tester.tap(find.text('Permitir e ver o nome'));
    await tester.pumpAndSettle();

    expect(pediu, 1);
    expect(find.text('UpDown-6666'), findsOneWidget);
  });

  testWidgets('sinal fraco no Wi-Fi traz a dica de chegar perto do aparelho', (tester) async {
    await _montar(tester, _leitor(nativo: {'sinalWifiDbm': -80}));

    expect(find.textContaining('Sinal do Wi-Fi fraco'), findsOneWidget);
  });

  testWidgets('sem internet não inventa dados', (tester) async {
    await _montar(tester, _leitor(rede: [ConnectivityResult.none]), rede: [ConnectivityResult.none]);

    expect(find.text('Seu celular está sem internet'), findsOneWidget);
    expect(find.text('Dados do Wi-Fi'), findsNothing);
    expect(find.text('Dados móveis'), findsNothing);
  });
}
