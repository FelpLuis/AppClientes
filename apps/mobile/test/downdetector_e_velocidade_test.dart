import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/erros.dart';
import 'package:updown_assinante/dados/fila_local.dart';
import 'package:updown_assinante/dados/medidor_de_velocidade.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/autoatendimento_estado.dart';
import 'package:updown_assinante/estado/chamados_estado.dart';
import 'package:updown_assinante/estado/conexao_estado.dart';
import 'package:updown_assinante/estado/servicos_estado.dart';
import 'package:updown_assinante/estado/sessao_estado.dart';
import 'package:updown_assinante/estado/velocidade_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/inicio/tela_inicio.dart';
import 'package:updown_assinante/telas/rede/cartoes_da_home.dart';
import 'package:updown_assinante/telas/rede/servicos_conhecidos.dart';
import 'package:updown_assinante/telas/rede/tela_servicos.dart';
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
  // Status instável ou fora do ar pulsa sem parar: `pumpAndSettle` nunca terminaria.
  bool assentar = true,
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
        ChangeNotifierProvider(create: (_) => ServicosEstado(api: api)..carregar()),
      ],
      child: MaterialApp(theme: nocTema(escuro: false), home: tela(api)),
    ),
  );
  if (assentar) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
  }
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
  _MedidorPronto(this.resultado, {super.variasConexoes});
  final ResultadoDoTeste resultado;

  @override
  Future<String?> consultarIp() async => '203.0.113.7';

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

/// A tela com o medidor pronto; guarda com quantas conexões cada teste foi pedido.
TelaVelocidade _tela(ResultadoDoTeste resultado, {List<bool>? pedidos}) => TelaVelocidade(
      fabrica: ({required variasConexoes}) {
        pedidos?.add(variasConexoes);
        return _MedidorPronto(resultado, variasConexoes: variasConexoes);
      },
    );

Future<void> _iniciar(WidgetTester tester) async {
  await tester.tap(find.text('INICIAR'));
  await tester.pumpAndSettle();
}

ResultadoDoTeste _resultado({double down = 290, double up = 140}) => ResultadoDoTeste(
      pingMs: 7,
      jitterMs: 1,
      downloadMbps: down,
      uploadMbps: up,
      servidor: 'speedtest.updowntelecom.com.br (Speedtest Ookla)',
      medidoEm: DateTime.now(),
      latenciaDownloadMs: 18,
      latenciaUploadMs: 31,
      ip: '203.0.113.7',
      serieDownload: [100, 250, 290],
      serieUpload: [80, 140],
    );

void main() {
  group('home', () {
    testWidgets('o atalho "Verificar Downdetector" abre o status dos apps', (tester) async {
      await _montar(tester, (_) => const Scaffold(body: TelaInicio()));

      await tester.tap(find.text('Verificar Downdetector'));
      await tester.pumpAndSettle();

      expect(find.byType(TelaServicos), findsOneWidget);
    });
  });

  group('Caiu para todo mundo? (status dos apps)', () {
    Map<String, Object?> status(String id, String nome, String situacao, {int? ms, String? detalhe}) => {
          'id': id,
          'nome': nome,
          'situacao': situacao,
          'fonte': 'checagem',
          'detalhe': detalhe,
          'latenciaMs': ms,
          'verificadoEm': DateTime.now().toIso8601String(),
        };

    Map<String, Object> painel(List<Object> servicos) => {
          'GET /services/status': {
            'servicos': servicos,
            'atualizadoEm': DateTime.now().toIso8601String(),
            'checagemComProblema': false,
          },
        };

    testWidgets('mostra cada app com o status que o servidor verificou', (tester) async {
      await _montar(
        tester,
        (_) => const TelaServicos(),
        extras: painel([
          status('whatsapp', 'WhatsApp', 'online', ms: 120),
          status('instagram', 'Instagram', 'fora', detalhe: 'Não respondeu nas últimas 3 verificações.'),
        ]),
        assentar: false,
      );

      expect(find.text('WhatsApp'), findsOneWidget);
      expect(find.text('Respondeu em 120 ms à UpDown'), findsOneWidget);
      // "Respondendo", nunca "Online": a checagem não desmente o Downdetector.
      expect(find.text('Respondendo'), findsOneWidget);
      expect(find.text('Online'), findsNothing);
      expect(find.text('Fora do ar'), findsOneWidget);
      // O resumo do topo responde a pergunta antes da lista.
      expect(find.text('Instagram está fora do ar'), findsOneWidget);
      // Quem não veio no painel aparece como "sem dados", nunca como verde.
      expect(find.text('Sem dados'), findsNWidgets(servicosConhecidos.length - 2));
    });

    testWidgets('sem a API, a lista continua lá com o caminho para as reclamações', (tester) async {
      await _montar(tester, (_) => const TelaServicos());

      expect(find.text('Status indisponível agora'), findsOneWidget);
      expect(find.text('Respondendo'), findsNothing);
      expect(find.text('Sem dados'), findsNWidgets(servicosConhecidos.length));
    });

    testWidgets('"Ver reclamações" abre o Downdetector no navegador do sistema, nunca em WebView', (tester) async {
      final pedidos = _interceptarNavegador();
      await _montar(tester, (_) => const TelaServicos());

      await tester.tap(find.text('WhatsApp'));
      await tester.pumpAndSettle();
      // O da folha do WhatsApp, não o botão geral da tela, que tem o mesmo texto.
      await tester.tap(find.descendant(of: find.byType(BottomSheet), matching: find.text('Ver reclamações no Downdetector')));
      await tester.pumpAndSettle();

      expect(pedidos, hasLength(1));
      expect(pedidos.single['url'], 'https://downdetector.com.br/fora-do-ar/whatsapp/');
      // WebView carregaria a página de fora junto com a sessão do app (§11).
      expect(pedidos.single['useWebView'], isFalse);
      expect(pedidos.single['useSafariVC'], isFalse);
    });

    testWidgets('o cartão da home resume o problema e abre a tela completa', (tester) async {
      await _montar(
        tester,
        (_) => const Scaffold(body: CartaoDoDowndetector()),
        extras: painel([status('youtube', 'YouTube', 'instavel')]),
        assentar: false,
      );

      expect(find.bySemanticsLabel(RegExp('YouTube: com instabilidade')), findsOneWidget);
      await tester.tap(find.byType(CartaoDoDowndetector));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.byType(TelaServicos), findsOneWidget);
    });

    test('todo link de reclamação aponta para o downdetector.com.br, em https', () {
      for (final s in servicosConhecidos) {
        expect(s.reclamacoes.scheme, 'https');
        expect(s.reclamacoes.host, 'downdetector.com.br');
        expect(s.reclamacoes.path, '/fora-do-ar/${s.caminho}/');
      }
    });
  });

  group('teste de velocidade', () {
    testWidgets('abre como o site: botão INICIAR, IP e servidor, sem medir sozinho', (tester) async {
      final pedidos = <bool>[];
      await _montar(tester, (_) => _tela(_resultado(), pedidos: pedidos));

      expect(find.text('INICIAR'), findsOneWidget);
      expect(find.text('203.0.113.7'), findsOneWidget);
      expect(find.text('UPDOWN TELECOM'), findsOneWidget);
      expect(find.text('Cubatão'), findsOneWidget);
      // Só a consulta do IP criou medidor; nenhum teste começou.
      expect(pedidos, [true]);
      expect(find.text('DOWNLOAD'), findsNothing);
    });

    testWidgets('depois do teste mostra ping, download, upload e as latências do site', (tester) async {
      await _montar(tester, (_) => _tela(_resultado()));
      await _iniciar(tester);

      expect(find.text('PING'), findsOneWidget);
      expect(find.text('DOWNLOAD'), findsOneWidget);
      expect(find.text('UPLOAD'), findsOneWidget);
      // Duas casas e vírgula, como o site mostra (com ponto).
      expect(find.text('290,00'), findsOneWidget);
      expect(find.text('140,00'), findsOneWidget);
      expect(find.text('18 ms'), findsOneWidget);
      expect(find.text('31 ms'), findsOneWidget);
      // O botão volta, para testar de novo.
      expect(find.text('INICIAR'), findsOneWidget);
    });

    testWidgets('"Uma" conexão chega ao medidor', (tester) async {
      final pedidos = <bool>[];
      await _montar(tester, (_) => _tela(_resultado(), pedidos: pedidos));

      await tester.tap(find.text('Uma'));
      await tester.pumpAndSettle();
      await _iniciar(tester);

      expect(pedidos.last, isFalse);
    });

    testWidgets('dentro do contratado diz que o plano está chegando', (tester) async {
      await _montar(tester, (_) => _tela(_resultado()));
      await _iniciar(tester);

      expect(find.text('A velocidade do seu plano está chegando'), findsOneWidget);
      expect(find.textContaining('290 de 300 Mega (97%)'), findsOneWidget);
      expect(find.text('Reiniciar o aparelho'), findsNothing);
    });

    testWidgets('abaixo do contratado explica o Wi-Fi e oferece reiniciar', (tester) async {
      await _montar(tester, (_) => _tela(_resultado(down: 120)));
      await _iniciar(tester);

      expect(find.text('Abaixo do que você contratou'), findsOneWidget);
      expect(find.textContaining('120 de 300 Mega (40%)'), findsOneWidget);
      expect(find.textContaining('pelo Wi-Fi é normal medir menos'), findsOneWidget);
      expect(find.text('Reiniciar o aparelho'), findsOneWidget);
    });

    testWidgets('o resultado fica guardado para a home, com as latências', (tester) async {
      await _montar(tester, (_) => _tela(_resultado()));
      await _iniciar(tester);

      final estado = tester.element(find.byType(TelaVelocidade)).read<VelocidadeEstado>();
      expect(estado.ultimo?.downloadMbps, 290);

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getString('velocidade.ultimo'), allOf(contains('"down":290'), contains('"pingDown":18')));
    });
  });

  group('medidor (protocolo do Speedtest)', () {
    MedidorDeVelocidade medidor(
      _OoklaDeMentira ookla, {
      Duration download = const Duration(milliseconds: 120),
      bool variasConexoes = true,
    }) =>
        MedidorDeVelocidade(
          servidor: Uri.parse('wss://speedtest.teste:8080/ws'),
          abrir: ookla.abrir,
          variasConexoes: variasConexoes,
          intervaloDaSonda: const Duration(milliseconds: 10),
          duracaoDownload: download,
          duracaoUpload: const Duration(milliseconds: 120),
          aquecimento: const Duration(milliseconds: 20),
          amostrasDePing: 3,
        );

    test('por padrão mede no servidor Speedtest da UpDown', () {
      expect(MedidorDeVelocidade().servidor.toString(), 'wss://speedtest.updowntelecom.com.br:8080/ws');
    });

    test('mede ping, download e upload em várias conexões e fecha todas no fim', () async {
      final ookla = _OoklaDeMentira();
      final fases = <FaseDoTeste>{};
      final resultado = await medidor(ookla).medir((p) => fases.add(p.fase));

      expect(resultado, isNotNull);
      expect(resultado!.downloadMbps, greaterThan(0));
      expect(resultado.uploadMbps, greaterThan(0));
      expect(resultado.servidor, 'speedtest.teste (Speedtest Ookla)');
      expect(fases, containsAll(FaseDoTeste.values));
      // O aperto de mão do protocolo vem antes de tudo, e só uma vez.
      expect(ookla.comandos.first, 'HI');
      expect(ookla.comandos.where((c) => c == 'HI'), hasLength(1));
      expect(ookla.comandos, containsAll(['PING', 'DOWNLOAD']));
      // Uma conexão só não enche um link rápido.
      expect(ookla.canais.length, greaterThan(1));
      expect(ookla.uploads, isNotEmpty);
      // Acima de ~4 MB o servidor da UpDown derruba a conexão.
      expect(ookla.uploads.every((n) => n <= 4 * 1024 * 1024), isTrue);
      expect(ookla.canais.every((c) => c.fechado), isTrue);
      // Os dados do site: IP, ping com a linha cheia e o gráfico de cada fase.
      expect(resultado.ip, '203.0.113.9');
      expect(resultado.latenciaDownloadMs, isNotNull);
      expect(resultado.latenciaUploadMs, isNotNull);
      expect(resultado.serieDownload, isNotEmpty);
      expect(resultado.serieUpload, isNotEmpty);
      expect(resultado.variasConexoes, isTrue);
    });

    test('"uma conexão" mede com uma só, além da do ping', () async {
      final ookla = _OoklaDeMentira();
      final resultado = await medidor(ookla, variasConexoes: false).medir((_) {});

      expect(resultado!.variasConexoes, isFalse);
      expect(ookla.canais, hasLength(2));
    });

    test('consulta o IP antes do teste e fecha a conexão', () async {
      final ookla = _OoklaDeMentira();
      expect(await medidor(ookla).consultarIp(), '203.0.113.9');
      expect(ookla.canais.single.fechado, isTrue);
    });

    test('cancelar para o teste sem resultado e fecha as conexões', () async {
      final ookla = _OoklaDeMentira();
      final m = medidor(ookla, download: const Duration(seconds: 30));
      final emCurso = m.medir((p) {
        if (p.fase == FaseDoTeste.download) m.cancelar();
      });
      expect(await emCurso.timeout(const Duration(seconds: 5)), isNull);
      expect(ookla.canais.every((c) => c.fechado), isTrue);
    });

    test('servidor que não fala Speedtest vira mensagem em português, não erro cru', () async {
      final ookla = _OoklaDeMentira(ola: 'HTTP/1.1 500 Internal Server Error');
      await expectLater(
        medidor(ookla).medir((_) {}),
        throwsA(isA<ErroDaApi>()
            .having((e) => e.codigo, 'codigo', 'servidor_do_teste')
            .having((e) => e.mensagem, 'mensagem', contains('servidor do teste de velocidade'))),
      );
      expect(ookla.canais.every((c) => c.fechado), isTrue);
    });
  });
}

/// Servidor Speedtest de mentira, com o protocolo da Ookla: `HI`, `PING`,
/// `DOWNLOAD <n>` (devolve n bytes) e `UPLOAD <n> 0` (o bloco inteiro, com o comando
/// no começo, tem n bytes; responde `OK`).
class _OoklaDeMentira {
  _OoklaDeMentira({this.ola = 'HELLO 2.11 (2.11.5) teste'});

  final String ola;
  final List<String> comandos = [];
  final List<int> uploads = [];
  final List<_CanalDeMentira> canais = [];

  Future<CanalDeMedida> abrir(Uri servidor) async {
    final canal = _CanalDeMentira(this);
    canais.add(canal);
    return canal;
  }
}

class _CanalDeMentira implements CanalDeMedida {
  _CanalDeMentira(this.servidor);

  final _OoklaDeMentira servidor;
  bool fechado = false;

  @override
  Future<Object> pedir(Object comando) async {
    await Future<void>.delayed(const Duration(milliseconds: 2));
    if (fechado) throw ErroDaApi.semRede(detalhe: 'fechada');
    if (comando is String) {
      final partes = comando.split(' ');
      servidor.comandos.add(partes.first);
      return switch (partes.first) {
        'HI' => servidor.ola,
        'GETIP' => 'YOURIP 203.0.113.9\n',
        'PING' => 'PONG ${partes[1]}\n',
        'DOWNLOAD' => Uint8List(int.parse(partes[1])),
        _ => throw StateError('comando desconhecido: $comando'),
      };
    }
    final bloco = comando as Uint8List;
    final cabecalho = String.fromCharCodes(bloco.take(32)).split('\n').first.split(' ');
    expect(cabecalho.first, 'UPLOAD');
    expect(int.parse(cabecalho[1]), bloco.length, reason: 'o tamanho anunciado inclui o comando');
    servidor.uploads.add(bloco.length);
    return 'OK ${bloco.length} 123\n';
  }

  @override
  void fechar() => fechado = true;
}
