import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/estado/conexao_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/rede/cartao_meu_wifi.dart';

import 'ajuda_de_teste.dart';

/// "Meu Wi-Fi": Wi-Fi ou 4G, e se o Wi-Fi é o da UpDown.
///
/// O que estes testes seguram: 4G é dito com todas as letras; "não sei" nunca vira
/// "não é a nossa rede"; e a resposta atrasada de uma rede antiga não pinta o cartão
/// da rede nova.

Future<(Api, ApiDeMentira)> _api() async {
  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste());
  return (api, rede);
}

Future<ApiDeMentira> _montar(
  WidgetTester tester, {
  List<ConnectivityResult> rede = const [ConnectivityResult.wifi],
  Object? origem,
  int? status,
}) async {
  final (api, http) = await _api();
  if (origem != null) http.responder('GET /velocidade/origem', origem);
  if (status != null) http.status['GET /velocidade/origem'] = status;
  final conexao = conexaoDeTeste(api, rede: rede);

  await tester.pumpWidget(
    ChangeNotifierProvider.value(
      value: conexao,
      child: MaterialApp(
        theme: nocTema(escuro: false),
        home: const Scaffold(body: CartaoMeuWifi()),
      ),
    ),
  );
  await conexao.iniciar();
  await tester.pumpAndSettle();
  return http;
}

void main() {
  group('classificar', () {
    test('Wi-Fi ganha dos dados móveis durante a troca', () {
      expect(
        ConexaoEstado.classificar(
          [ConnectivityResult.mobile, ConnectivityResult.wifi],
          naWeb: false,
        ),
        TipoDeConexao.wifi,
      );
    });

    test('só dados móveis é 4G', () {
      expect(ConexaoEstado.classificar([ConnectivityResult.mobile], naWeb: false), TipoDeConexao.movel);
    });

    test('nada é sem conexão', () {
      expect(ConexaoEstado.classificar([ConnectivityResult.none], naWeb: false), TipoDeConexao.semConexao);
      expect(ConexaoEstado.classificar([], naWeb: false), TipoDeConexao.semConexao);
    });

    test('no navegador o tipo não é confiável e não vira "Wi-Fi"', () {
      expect(ConexaoEstado.classificar([ConnectivityResult.wifi], naWeb: true), TipoDeConexao.desconhecido);
    });
  });

  group('cartão', () {
    testWidgets('no 4G diz 4G, oferece ver o aparelho e nem pergunta à API', (tester) async {
      final http = await _montar(tester, rede: [ConnectivityResult.mobile]);

      expect(find.text('Você está no 4G, não no Wi-Fi'), findsOneWidget);
      expect(find.text('Ver meu aparelho da UpDown'), findsOneWidget);
      expect(http.chamadas.where((c) => c.url.path == '/velocidade/origem'), isEmpty);
    });

    testWidgets('no Wi-Fi da UpDown diz que é o nosso', (tester) async {
      await _montar(tester, origem: {'naRedeDaUpdown': true});

      expect(find.text('Você está no Wi-Fi da UpDown'), findsOneWidget);
      expect(find.text('Ver meu aparelho da UpDown'), findsNothing);
    });

    testWidgets('no Wi-Fi de outra rede avisa para conectar no de casa', (tester) async {
      await _montar(tester, origem: {'naRedeDaUpdown': false});

      expect(find.text('Você está num Wi-Fi de outra rede'), findsOneWidget);
    });

    testWidgets('API sem as faixas configuradas: diz só "Wi-Fi"', (tester) async {
      await _montar(tester, origem: {'naRedeDaUpdown': null});

      expect(find.text('Você está no Wi-Fi'), findsOneWidget);
    });

    testWidgets('falha da API não vira "outra rede"', (tester) async {
      // Mandaria o cliente em casa procurar um defeito que não existe.
      await _montar(tester, origem: {'codigo': 'erro', 'mensagem': 'x'}, status: 503);

      expect(find.text('Você está no Wi-Fi'), findsOneWidget);
      expect(find.textContaining('outra rede'), findsNothing);
    });

    testWidgets('sem rede nenhuma manda conferir o aparelho', (tester) async {
      await _montar(tester, rede: [ConnectivityResult.none]);

      expect(find.text('Seu celular está sem internet'), findsOneWidget);
    });
  });

  test('a resposta atrasada do Wi-Fi não pinta o cartão depois da troca para o 4G', () async {
    final (api, http) = await _api();
    http.responder('GET /velocidade/origem', {'naRedeDaUpdown': true});
    http.segurar = true;
    final trocas = StreamController<List<ConnectivityResult>>();
    final conexao = conexaoDeTeste(api, mudancas: trocas.stream);

    final inicio = conexao.iniciar(); // Wi-Fi: pergunta à API, que demora
    trocas.add([ConnectivityResult.mobile]); // e o celular cai para o 4G no meio
    await inicio;
    await Future<void>.delayed(const Duration(milliseconds: 20));

    expect(conexao.tipo, TipoDeConexao.movel);
    expect(conexao.naRedeDaUpdown, isNull);
    expect(conexao.verificando, isFalse);
    await trocas.close();
    conexao.dispose();
  });
}
