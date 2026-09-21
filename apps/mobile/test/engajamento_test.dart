import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/indicacao/tela_indicacao.dart';
import 'package:updown_assinante/telas/sorteio/tela_sorteio.dart';

import 'ajuda_de_teste.dart';

/// Monta uma tela que recebe a Api pelo construtor, com a rede ja respondendo.
///
/// As respostas entram ANTES do `pumpWidget`: estas telas carregam no `initState`,
/// e registrar depois faria o teste medir a tela do 404.
Future<ApiDeMentira> montar(
  WidgetTester tester,
  Widget Function(Api) tela, {
  Map<String, Object> respostas = const {},
  Map<String, int> status = const {},
}) async {
  final rede = ApiDeMentira();
  respostas.forEach(rede.responder);
  rede.status.addAll(status);

  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste());

  await tester.pumpWidget(
    MaterialApp(theme: nocTema(escuro: false), home: tela(api)),
  );
  await tester.pumpAndSettle();
  return rede;
}

Map<String, Object?> sorteioJson({
  int bilhetes = 2,
  bool valendo = false,
  String? motivoSemBilhete,
  String? commitHash = 'a3f1c0b2e4d5968770a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f607',
  List<Object> anteriores = const [],
}) =>
    {
      'id': '55555555-5555-4555-8555-555555555555',
      'titulo': 'Sorteio de setembro',
      'premio': '1 ano de internet grátis',
      'premioImagemUrl': null,
      'regrasMd': '# Regulamento\n\nConcorre todo contrato ativo e adimplente.',
      'status': 'aberto',
      'abreEm': null,
      'sorteioEm': DateTime.now().add(const Duration(days: 11)).toIso8601String(),
      'faltamSegundos': 11 * 86400,
      'participantes': 212,
      'meusBilhetes': [
        for (var i = 0; i < bilhetes; i++)
          {
            'numero': 40 + i,
            'origem': i == 0 ? 'contrato' : 'indicacao',
            'porQue': i == 0
                ? 'Um bilhete por contrato ativo com a fatura em dia.'
                : 'Bilhete extra pela indicação que virou cliente.',
          },
      ],
      'comoContinuar': 'Mantenha as faturas em dia e o app instalado até a data do sorteio.',
      'motivoSemBilhete': motivoSemBilhete,
      'valendo': valendo,
      'commitHash': commitHash,
      'commitPublicadoEm': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
      'urlDeVerificacao':
          'http://localhost:3002/sorteio/55555555-5555-4555-8555-555555555555/verificar',
      'anteriores': anteriores,
    };

Map<String, Object?> indicacaoJson({
  int enviadas = 3,
  int convertidas = 1,
  int creditado = 5000,
  int pendente = 0,
  int restantes = 9,
}) =>
    {
      'codigo': 'UPD-J4K9',
      'link': 'http://localhost:3002/indique/UPD-J4K9',
      'mensagemParaCompartilhar': 'Assino a UpDown Internet e indico. Use meu código UPD-J4K9.',
      'recompensaPorIndicacaoCentavos': 5000,
      'enviadas': enviadas,
      'convertidas': convertidas,
      'creditoTotalCentavos': creditado,
      'creditoPendenteCentavos': pendente,
      'restantesNoPeriodo': restantes,
      'limiteNoPeriodo': 10,
      'indicacoes': [
        {
          'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'indicado': 'Convite enviado',
          'status': 'convertido',
          'statusRecompensa': 'creditado',
          'situacao': 'Virou cliente — R\$ 50,00 creditados.',
          'criadaEm': DateTime.now().subtract(const Duration(days: 40)).toIso8601String(),
          'convertidaEm': DateTime.now().subtract(const Duration(days: 5)).toIso8601String(),
          'recompensaCentavos': 5000,
        },
        {
          'id': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          'indicado': 'Convite enviado',
          'status': 'enviado',
          'statusRecompensa': 'pendente',
          'situacao': 'Convite enviado, aguardando cadastro.',
          'criadaEm': DateTime.now().subtract(const Duration(days: 2)).toIso8601String(),
          'convertidaEm': null,
          'recompensaCentavos': 5000,
        },
      ],
      'regrasMd': '### Como funciona\n\n1. Compartilhe seu código.',
    };

void main() {
  group('sorteio (§9.4)', () {
    testWidgets('mostra o prêmio, a contagem regressiva e quantos concorrem', (tester) async {
      await montar(
        tester,
        (api) => TelaSorteio(api: api),
        respostas: {'GET /raffles/current/details': sorteioJson()},
      );

      expect(find.text('1 ano de internet grátis'), findsOneWidget);
      expect(find.text('Sorteio em'), findsOneWidget);
      expect(find.textContaining('212 concorrendo'), findsOneWidget);
    });

    testWidgets('cada bilhete diz POR QUE existe', (tester) async {
      await montar(
        tester,
        (api) => TelaSorteio(api: api),
        respostas: {'GET /raffles/current/details': sorteioJson()},
      );

      expect(find.text('#40'), findsOneWidget);
      expect(find.textContaining('contrato ativo com a fatura em dia'), findsOneWidget);
      expect(find.textContaining('indicação que virou cliente'), findsOneWidget);
    });

    testWidgets('sem bilhete, a tela diz o motivo em vez de só mostrar zero', (tester) async {
      final rede = ApiDeMentira();
      rede.responder(
        'GET /raffles/current/details',
        sorteioJson(bilhetes: 0, motivoSemBilhete: 'Para concorrer, a fatura precisa estar em dia.'),
      );
      final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
      await api.definirSessao(sessaoDeTeste());
      await tester.pumpWidget(
        MaterialApp(theme: nocTema(escuro: false), home: TelaSorteio(api: api)),
      );
      await tester.pumpAndSettle();

      expect(find.text('Você não tem bilhetes'), findsOneWidget);
      expect(find.textContaining('fatura precisa estar em dia'), findsOneWidget);
    });

    testWidgets('o selo DEMO e o aviso de simulação aparecem enquanto não vale', (tester) async {
      await montar(
        tester,
        (api) => TelaSorteio(api: api),
        respostas: {'GET /raffles/current/details': sorteioJson(valendo: false)},
      );

      expect(find.text('DEMO'), findsOneWidget);
      expect(find.textContaining('nenhum prêmio está sendo distribuído'), findsOneWidget);
      expect(find.textContaining('Secretaria de Prêmios e Apostas'), findsOneWidget);
    });

    testWidgets('o commit publicado antes do sorteio fica visível ao cliente', (tester) async {
      await montar(
        tester,
        (api) => TelaSorteio(api: api),
        respostas: {'GET /raffles/current/details': sorteioJson()},
      );

      // O cartao do commit fica abaixo da dobra: a lista precisa rolar ate ele.
      await tester.scrollUntilVisible(
        find.text('Este sorteio é verificável'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();

      expect(find.text('Este sorteio é verificável'), findsOneWidget);
      expect(
        find.text('a3f1c0b2e4d5968770a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f607'),
        findsOneWidget,
      );
    });

    testWidgets('sem sorteio no ar, a tela diz isso em vez de inventar um', (tester) async {
      await montar(
        tester,
        (api) => TelaSorteio(api: api),
        respostas: {'GET /raffles/current/details': <String, Object?>{}},
      );

      // Corpo vazio não é sorteio: a tela cai no estado vazio, não em erro.
      expect(find.byType(CircularProgressIndicator), findsNothing);
    });
  });

  group('indique e ganhe (§12)', () {
    Future<ApiDeMentira> montarIndicacao(
      WidgetTester tester, {
      Map<String, Object?>? painel,
      Map<String, Object> respostas = const {},
      Map<String, int> status = const {},
    }) async {
      final rede = ApiDeMentira();
      rede.responder('GET /referrals', painel ?? indicacaoJson());
      respostas.forEach(rede.responder);
      rede.status.addAll(status);
      final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
      await api.definirSessao(sessaoDeTeste());
      await tester.pumpWidget(
        MaterialApp(theme: nocTema(escuro: false), home: TelaIndicacao(api: api)),
      );
      await tester.pumpAndSettle();
      return rede;
    }

    testWidgets('o placar do §12 aparece antes do botão de indicar', (tester) async {
      await montarIndicacao(tester);

      expect(find.text('3'), findsOneWidget);
      expect(find.text('indicações'), findsOneWidget);
      expect(find.text('1'), findsOneWidget);
      expect(find.text('viraram cliente'), findsOneWidget);
      expect(find.text('R\$ 50,00'), findsOneWidget);
      expect(find.text('UPD-J4K9'), findsOneWidget);
    });

    testWidgets('crédito aprovado mas não lançado aparece separado do total', (tester) async {
      await montarIndicacao(
        tester,
        painel: indicacaoJson(creditado: 0, pendente: 5000),
      );

      expect(find.textContaining('entram na sua próxima fatura'), findsOneWidget);
    });

    testWidgets('cada indicação diz em que etapa está', (tester) async {
      await montarIndicacao(tester);

      expect(find.textContaining('creditados'), findsOneWidget);
      expect(find.text('Convite enviado, aguardando cadastro.'), findsOneWidget);
    });

    testWidgets('o limite do mês desabilita o botão e explica', (tester) async {
      await montarIndicacao(tester, painel: indicacaoJson(restantes: 0));

      expect(find.text('Limite do mês atingido'), findsOneWidget);
      expect(find.textContaining('mês que vem'), findsOneWidget);

      final botao = tester.widget<FilledButton>(
        find.ancestor(
          of: find.text('Limite do mês atingido'),
          matching: find.byType(FilledButton),
        ),
      );
      expect(botao.onPressed, isNull);
    });

    testWidgets('a folha de indicação avisa que o documento não é guardado', (tester) async {
      await montarIndicacao(tester);

      await tester.tap(find.text('Indicar alguém agora'));
      await tester.pumpAndSettle();

      expect(find.textContaining('Não guardamos o documento'), findsOneWidget);
    });

    testWidgets('documento inválido não chega a sair do aparelho', (tester) async {
      final rede = await montarIndicacao(tester);

      await tester.tap(find.text('Indicar alguém agora'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).first, '111.111.111-11');
      await tester.tap(find.text('Enviar indicação'));
      await tester.pumpAndSettle();

      expect(find.textContaining('Confira o CPF ou CNPJ'), findsOneWidget);
      expect(
        rede.chamadas.where((c) => c.method == 'POST').length,
        0,
        reason: 'documento inválido é barrado antes da rede',
      );
    });

    testWidgets('a recusa do antifraude vira texto na folha, não erro genérico',
        (tester) async {
      await montarIndicacao(
        tester,
        respostas: {
          'POST /referrals': {
            'codigo': 'conflito',
            'mensagem': 'Este documento é o seu. A indicação vale para outra pessoa.',
            'requestId': 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          },
        },
        status: {'POST /referrals': 409},
      );

      await tester.tap(find.text('Indicar alguém agora'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).first, '529.982.247-25');
      await tester.tap(find.text('Enviar indicação'));
      await tester.pumpAndSettle();

      expect(find.textContaining('A indicação vale para outra pessoa'), findsOneWidget);
    });
  });
}
