import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/fila_local.dart';
import 'package:updown_assinante/dados/medidor_de_velocidade.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/autoatendimento_estado.dart';
import 'package:updown_assinante/estado/chamados_estado.dart';
import 'package:updown_assinante/estado/conexao_estado.dart';
import 'package:updown_assinante/estado/sessao_estado.dart';
import 'package:updown_assinante/estado/velocidade_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/inicio/tela_inicio.dart';
import 'package:updown_assinante/telas/rede/cartoes_da_home.dart';
import 'package:updown_assinante/telas/rede/tela_velocidade.dart';

import 'ajuda_de_teste.dart';

/// Downdetector e teste de velocidade.
///
/// O que estes testes seguram: a home abre na ordem pedida; o Downdetector abre no
/// navegador do sistema (nunca em WebView) e no endereço certo; e o resultado da
/// velocidade vem sempre ao lado do contratado.

Future<void> _montar(
  WidgetTester tester,
  Widget Function(Api api) tela, {
  Map<String, Object> extras = const {},
}) async {
  tester.view.physicalSize = const Size(1000, 3600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({});

  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste());
  final canal = CanalDeEventos();
  final sessao = SessaoEstado(api: api, armazenamento: ArmazenamentoEmMemoria(), canal: canal);
  sessao.sessao = api.sessao;
  sessao.estado = EstadoDaEntrada.dentro;

  rede.responder('GET /tickets', <Object>[]);
  rede.responder('GET /contracts', [contratoDeTeste()]);
  rede.responder('GET /devices/$contratoDeTesteId/actions', <Object>[]);
  extras.forEach(rede.responder);

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        Provider.value(value: api),
        Provider.value(value: canal),
        Provider(create: (_) => FilaLocal()),
        ChangeNotifierProvider.value(value: sessao),
        ChangeNotifierProvider(create: (_) => ChamadosEstado(api: api, canal: canal)),
        ChangeNotifierProvider(create: (_) => AutoatendimentoEstado(api: api)),
        ChangeNotifierProvider(create: (_) => VelocidadeEstado()),
        ChangeNotifierProvider<ConexaoEstado>(create: (_) => conexaoDeTeste(api)),
      ],
      child: MaterialApp(theme: nocTema(escuro: false), home: tela(api)),
    ),
  );
  await tester.pumpAndSettle();
}

/// O que o app pediu ao plugin de abrir link. No teste não há navegador: o canal do
/// plugin é interceptado e cada pedido fica guardado aqui.
List<Map<Object?, Object?>> _interceptarNavegador() {
  final pedidos = <Map<Object?, Object?>>[];
  const canal = MethodChannel('plugins.flutter.io/url_launcher');
  final mensageiro = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  mensageiro.setMockMethodCallHandler(canal, (chamada) async {
    if (chamada.method == 'launch') pedidos.add(chamada.arguments as Map<Object?, Object?>);
    return true;
  });
  addTearDown(() => mensageiro.setMockMethodCallHandler(canal, null));
  return pedidos;
}

/// Medidor que devolve um resultado pronto: a tela é o que se testa aqui, não a rede.
class _MedidorPronto extends MedidorDeVelocidade {
  _MedidorPronto(super.api, this.resultado);
  final ResultadoDoTeste resultado;

  @override
  Future<ResultadoDoTeste?> medir(void Function(ProgressoDoTeste) aoProgredir) async {
    aoProgredir(ProgressoDoTeste(
      fase: FaseDoTeste.concluido,
      fracao: 1,
      pingMs: resultado.pingMs,
      downloadMbps: resultado.downloadMbps,
      mbpsAgora: resultado.uploadMbps,
    ));
    return resultado;
  }
}

ResultadoDoTeste _resultado({double down = 290, double up = 140}) => ResultadoDoTeste(
      pingMs: 7,
      jitterMs: 1,
      downloadMbps: down,
      uploadMbps: up,
      servidor: 'api.updown.com.br',
      medidoEm: DateTime.now(),
    );

void main() {
  group('home', () {
    testWidgets('abre na ordem pedida: Meu Wi-Fi, Downdetector, velocidade, resolver, faturas, sorteio', (tester) async {
      await _montar(tester, (_) => const Scaffold(body: TelaInicio()), extras: {
        'GET /raffles/current': {
          'id': '55555555-5555-4555-8555-555555555555',
          'titulo': 'Sorteio de setembro',
          'premio': '1 ano de internet grátis',
          'sorteioEm': DateTime.now().add(const Duration(days: 11)).toIso8601String(),
          'bilhetes': 2,
          'valendo': false,
          'motivoSemBilhete': null,
        },
      });

      final y = [
        find.text('MEU WI-FI'),
        find.text('Caiu para todo mundo?'),
        find.text('Teste de velocidade'),
        find.text('Resolver sozinho'),
        find.text('Faturas e pagamento'),
        find.text('Sorteio de setembro'),
      ].map((f) {
        expect(f, findsOneWidget);
        return tester.getTopLeft(f).dy;
      }).toList();

      for (var i = 1; i < y.length; i++) {
        expect(y[i], greaterThan(y[i - 1]), reason: 'fora de ordem na posição $i');
      }
    });
  });

  group('Downdetector', () {
    testWidgets('mostra os atalhos dos serviços mais confundidos com queda de internet', (tester) async {
      await _montar(tester, (_) => const Scaffold(body: CartaoDoDowndetector()));
      for (final nome in ['WhatsApp', 'Instagram', 'YouTube', 'Netflix', 'Google', 'TikTok', 'Pix', 'Free Fire']) {
        expect(find.widgetWithText(ActionChip, nome), findsOneWidget, reason: 'faltou $nome');
      }
    });

    testWidgets('o atalho abre a página do serviço no navegador do sistema, nunca em WebView', (tester) async {
      final pedidos = _interceptarNavegador();
      await _montar(tester, (_) => const Scaffold(body: CartaoDoDowndetector()));

      await tester.tap(find.widgetWithText(ActionChip, 'WhatsApp'));
      await tester.pumpAndSettle();

      expect(pedidos, hasLength(1));
      expect(pedidos.single['url'], 'https://downdetector.com.br/fora-do-ar/whatsapp/');
      // WebView carregaria a página de fora junto com a sessão do app (§11).
      expect(pedidos.single['useWebView'], isFalse);
      expect(pedidos.single['useSafariVC'], isFalse);
    });

    testWidgets('tocar no título abre a página inicial do Downdetector', (tester) async {
      final pedidos = _interceptarNavegador();
      await _montar(tester, (_) => const Scaffold(body: CartaoDoDowndetector()));

      await tester.tap(find.text('Caiu para todo mundo?'));
      await tester.pumpAndSettle();

      expect(pedidos.single['url'], 'https://downdetector.com.br/');
    });

    test('todo atalho aponta para o downdetector.com.br, em https', () {
      for (final s in CartaoDoDowndetector.servicos) {
        expect(s.endereco.scheme, 'https');
        expect(s.endereco.host, 'downdetector.com.br');
        expect(s.endereco.path, '/fora-do-ar/${s.caminho}/');
      }
    });
  });

  group('teste de velocidade', () {
    testWidgets('dentro do contratado diz que o plano está chegando', (tester) async {
      await _montar(tester, (api) => TelaVelocidade(medidor: _MedidorPronto(api, _resultado())));

      expect(find.text('A velocidade do seu plano está chegando'), findsOneWidget);
      expect(find.textContaining('290 de 300 Mega (97%)'), findsOneWidget);
      expect(find.text('Reiniciar o aparelho'), findsNothing);
    });

    testWidgets('abaixo do contratado explica o Wi-Fi e oferece reiniciar', (tester) async {
      await _montar(tester, (api) => TelaVelocidade(medidor: _MedidorPronto(api, _resultado(down: 120))));

      expect(find.text('Abaixo do que você contratou'), findsOneWidget);
      expect(find.textContaining('120 de 300 Mega (40%)'), findsOneWidget);
      expect(find.textContaining('pelo Wi-Fi é normal medir menos'), findsOneWidget);
      expect(find.text('Reiniciar o aparelho'), findsOneWidget);
    });

    testWidgets('o resultado fica guardado para a home', (tester) async {
      await _montar(tester, (api) => TelaVelocidade(medidor: _MedidorPronto(api, _resultado())));

      final estado = tester.element(find.byType(TelaVelocidade)).read<VelocidadeEstado>();
      expect(estado.ultimo?.downloadMbps, 290);

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getString('velocidade.ultimo'), contains('"down":290'));
    });
  });

  group('medidor', () {
    test('mede ping, download e upload contra o servidor', () async {
      final rede = _RedeDeVelocidade();
      final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
      await api.definirSessao(sessaoDeTeste());

      final fases = <FaseDoTeste>{};
      final resultado = await MedidorDeVelocidade(
        api,
        duracaoDownload: const Duration(milliseconds: 120),
        duracaoUpload: const Duration(milliseconds: 120),
        aquecimento: const Duration(milliseconds: 20),
        amostrasDePing: 3,
      ).medir((p) => fases.add(p.fase));

      expect(resultado, isNotNull);
      expect(resultado!.downloadMbps, greaterThan(0));
      expect(resultado.uploadMbps, greaterThan(0));
      expect(resultado.servidor, 'api.updown.com.br');
      expect(fases, containsAll(FaseDoTeste.values));
      // O upload manda bytes crus, não JSON — senão o servidor não conta nada.
      expect(
        rede.uploads.every((r) => r.headers['content-type'] == 'application/octet-stream'),
        isTrue,
      );
      expect(rede.uploads, isNotEmpty);
    });

    test('cancelar para o teste sem resultado', () async {
      final rede = _RedeDeVelocidade();
      final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
      await api.definirSessao(sessaoDeTeste());

      final medidor = MedidorDeVelocidade(
        api,
        duracaoDownload: const Duration(seconds: 30),
        aquecimento: const Duration(milliseconds: 10),
        amostrasDePing: 1,
      );
      final emCurso = medidor.medir((p) {
        if (p.fase == FaseDoTeste.download) medidor.cancelar();
      });
      expect(await emCurso.timeout(const Duration(seconds: 5)), isNull);
    });
  });
}

/// Servidor de velocidade de mentira: ping em JSON, download com os bytes pedidos
/// (em pedaços, como a rede entrega) e upload que conta o corpo.
class _RedeDeVelocidade extends http.BaseClient {
  final List<http.BaseRequest> uploads = [];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    await Future<void>.delayed(const Duration(milliseconds: 2));
    switch (request.url.path) {
      case '/velocidade/ping':
        return _json({
          'servidor': 'api.updown.com.br',
          'maximoDownloadBytes': 1 << 20,
          'maximoUploadBytes': 1 << 20,
        });
      case '/velocidade/download':
        final bytes = int.parse(request.url.queryParameters['bytes']!);
        return http.StreamedResponse(
          Stream.fromIterable([
            for (var i = 0; i < bytes; i += 16384) List<int>.filled((bytes - i).clamp(0, 16384), 0),
          ]),
          200,
        );
      case '/velocidade/upload':
        uploads.add(request);
        final corpo = await request.finalize().toBytes();
        return _json({'bytes': corpo.length});
    }
    return _json({'codigo': 'nao_encontrado', 'mensagem': 'rota'}, 404);
  }

  http.StreamedResponse _json(Object corpo, [int status = 200]) => http.StreamedResponse(
        Stream.value(utf8.encode(jsonEncode(corpo))),
        status,
        headers: {'content-type': 'application/json'},
      );
}
