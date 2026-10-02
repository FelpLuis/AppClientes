import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/fila_local.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/autoatendimento_estado.dart';
import 'package:updown_assinante/estado/chamados_estado.dart';
import 'package:updown_assinante/estado/conexao_estado.dart';
import 'package:updown_assinante/estado/servicos_estado.dart';
import 'package:updown_assinante/estado/velocidade_estado.dart';
import 'package:updown_assinante/estado/sessao_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/comum/widgets.dart';
import 'package:updown_assinante/telas/inicio/tela_inicio.dart';

import 'ajuda_de_teste.dart';

/// Monta a home com uma sessão já aberta e a rede de mentira.
Future<ApiDeMentira> montarHome(
  WidgetTester tester, {
  bool empresa = false,
  List<Object>? campanhas,
  String? situacao = 'online',
  bool online = true,
}) async {
  // Alta o bastante para a home inteira ser construída: numa lista, o que está fora
  // da tela não existe para o `find`.
  tester.view.physicalSize = const Size(1000, 3600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({});

  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste(empresa: empresa));

  final canal = CanalDeEventos();
  final sessao = SessaoEstado(api: api, armazenamento: ArmazenamentoEmMemoria(), canal: canal);
  sessao.sessao = api.sessao;
  sessao.estado = EstadoDaEntrada.dentro;

  rede.responder('GET /tickets', <Object>[]);
  if (campanhas != null) rede.responder('GET /content/campaigns', campanhas);
  rede.responder('GET /contracts', [contratoDeTeste()]);
  rede.responder('GET /devices/$contratoDeTesteId/status', {
    'online': situacao == null ? online : situacao == 'online',
    'situacao': ?situacao,
    'modelo': 'ZTE F670L',
    'ssid': 'UpDown-6666',
    'sinalDbm': null,
    'ultimaVezVistoEm': DateTime(2026, 9, 21, 9, 40).toIso8601String(),
    'simulado': false,
  });
  rede.responder('GET /raffles/current', {
    'id': '55555555-5555-4555-8555-555555555555',
    'titulo': 'Sorteio de setembro',
    'premio': '1 ano de internet grátis',
    'sorteioEm': DateTime.now().add(const Duration(days: 11)).toIso8601String(),
    'bilhetes': 2,
    'valendo': false,
    'motivoSemBilhete': null,
  });

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        Provider.value(value: api),
        Provider.value(value: canal),
        Provider(create: (_) => FilaLocal()),
        ChangeNotifierProvider.value(value: sessao),
        ChangeNotifierProvider(create: (_) => ChamadosEstado(api: api, canal: canal)),
        ChangeNotifierProvider(create: (_) => VelocidadeEstado()),
        ChangeNotifierProvider<ConexaoEstado>(create: (_) => conexaoDeTeste(api)),
        ChangeNotifierProvider(create: (_) => AutoatendimentoEstado(api: api)),
        ChangeNotifierProvider(create: (_) => ServicosEstado(api: api)),
      ],
      child: MaterialApp(
        theme: nocTema(escuro: false),
        home: const Scaffold(body: TelaInicio()),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return rede;
}

void main() {
  testWidgets('conta CNPJ mostra o selo empresarial', (tester) async {
    await montarHome(tester, empresa: true);
    expect(find.byType(SeloEmpresarial), findsOneWidget);
    expect(find.textContaining('Padaria Barbosa'), findsOneWidget);
  });

  testWidgets('a home não oferece blocos para abrir conversa', (tester) async {
    await montarHome(tester);
    expect(find.text('Como podemos ajudar?'), findsNothing);
  });

  testWidgets('conta CPF não mostra o selo empresarial', (tester) async {
    await montarHome(tester);
    expect(find.byType(SeloEmpresarial), findsNothing);
  });

  testWidgets('o cabeçalho mostra a conexão e o plano, e não o documento', (tester) async {
    await montarHome(tester);
    expect(find.text('Conexão online'), findsOneWidget);
    expect(find.text('Plano UpDown 300 Mega'), findsOneWidget);
    expect(find.textContaining('***.995.778-**'), findsNothing);
    expect(find.textContaining('92999577893'), findsNothing);
  });

  testWidgets('API sem o campo situacao não trava em "verificando"', (tester) async {
    await montarHome(tester, situacao: null, online: true);
    expect(find.text('Conexão online'), findsOneWidget);
    expect(find.text('Verificando sua conexão...'), findsNothing);
  });

  testWidgets('diz LOS quando a fibra está sem sinal', (tester) async {
    await montarHome(tester, situacao: 'sem_sinal');
    expect(find.text('Sem sinal na fibra (LOS)'), findsOneWidget);
  });

  testWidgets('diz sem energia quando a ONU avisou que apagou', (tester) async {
    await montarHome(tester, situacao: 'sem_energia');
    expect(find.text('Aparelho sem energia'), findsOneWidget);
  });

  testWidgets('fora do ar sem motivo conhecido não chuta LOS nem energia', (tester) async {
    await montarHome(tester, situacao: 'offline');
    expect(find.text('Aparelho sem conexão'), findsOneWidget);
  });

  testWidgets('a home é só saudação, conexão e atalhos: sem ícone de usuário nem cartões', (tester) async {
    await montarHome(tester);

    expect(find.textContaining(', Nelson'), findsOneWidget);
    expect(find.text('Bem-vindo ao app da UpDown.'), findsOneWidget);
    expect(find.byIcon(Icons.person_rounded), findsNothing);
    expect(find.text('MEU WI-FI'), findsNothing);
    expect(find.text('Caiu para todo mundo?'), findsNothing);
    expect(find.text('Teste de velocidade'), findsNothing);
    expect(find.text('Sorteio de setembro'), findsNothing);
  });

  testWidgets('os atalhos de conexão e Downdetector estão na grade', (tester) async {
    await montarHome(tester);

    expect(find.text('Status da minha conexão'), findsOneWidget);
    expect(find.text('Verificar Downdetector'), findsOneWidget);
  });

  group('campanhas ativas', () {
    Map<String, Object?> campanha(String id, String tipo, String titulo, {String? subtitulo}) => {
          'id': id,
          'tipo': tipo,
          'titulo': titulo,
          'subtitulo': subtitulo,
          'imagemUrl': 'https://armazenamento.invalido/campanhas//imagem.png',
          'acao': 'nenhuma',
          'link': null,
          'terminaEm': null,
        };

    testWidgets('sem campanha no ar, o cartão não aparece', (tester) async {
      await montarHome(tester, campanhas: <Object>[]);
      expect(find.text('Campanhas ativas'), findsNothing);
    });

    testWidgets('mostra a campanha publicada pelo painel, com o tipo e a descrição', (tester) async {
      await montarHome(tester, campanhas: [
        campanha('11111111-1111-4111-8111-111111111111', 'manutencao', 'Manutenção no Centro',
            subtitulo: 'Terça, das 2h às 4h.'),
      ]);
      expect(find.text('Campanhas ativas'), findsOneWidget);
      expect(find.text('Manutenção'), findsOneWidget);
      expect(find.text('Terça, das 2h às 4h.'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Manutenção no Centro')), findsOneWidget);
    });

    testWidgets('com várias campanhas, conta a posição no carrossel', (tester) async {
      await montarHome(tester, campanhas: [
        campanha('11111111-1111-4111-8111-111111111111', 'sorteio', 'Sorteio de uma TV'),
        campanha('22222222-2222-4222-8222-222222222222', 'marketing', 'Upgrade para 1 Giga'),
      ]);
      expect(find.text('1 de 2'), findsOneWidget);
      // Desmonta a home para o carrossel parar de girar antes do fim do teste.
      await tester.pumpWidget(const SizedBox());
    });
  });
}
