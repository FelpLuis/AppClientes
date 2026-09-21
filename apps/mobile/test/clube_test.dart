import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/estado/clube_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/clube/aba_clube.dart';

import 'ajuda_de_teste.dart';

Map<String, Object?> ofertaJson({
  String id = '66666666-6666-4666-8666-666666666666',
  String parceiro = 'Pizzaria Dom Vito',
  bool podeResgatar = true,
  String? impedimento,
  int? restantes = 42,
  String cupomId = '',
}) =>
    {
      'id': id,
      'parceiroId': '77777777-7777-4777-8777-777777777777',
      'parceiro': parceiro,
      'categoria': 'alimentacao',
      'logoUrl': null,
      'siteUrl': null,
      'titulo': 'Pizza grande com 25% de desconto',
      'regrasMd': 'Válido de segunda a quinta. Não acumula com outras promoções.',
      'tipoDesconto': 'percentual',
      'valorDesconto': 25,
      'selo': '25% OFF',
      'terminaEm': DateTime.now().add(const Duration(days: 30)).toIso8601String(),
      'restantes': restantes,
      'podeResgatar': podeResgatar,
      'impedimento': impedimento,
      'cupomId': cupomId.isEmpty ? null : cupomId,
    };

Map<String, Object?> cupomJson({
  String id = '88888888-8888-4888-8888-888888888888',
  String codigo = 'UPD-7XFT-G4N1-QM',
  String? resgatadoEm,
}) =>
    {
      'id': id,
      'ofertaId': '66666666-6666-4666-8666-666666666666',
      'oferta': 'Pizza grande com 25% de desconto',
      'parceiro': 'Pizzaria Dom Vito',
      'categoria': 'alimentacao',
      'codigo': codigo,
      'qr': codigo,
      'selo': '25% OFF',
      'regrasMd': 'Válido de segunda a quinta.',
      'emitidoEm': DateTime.now().toIso8601String(),
      'expiraEm': DateTime.now().add(const Duration(days: 30)).toIso8601String(),
      'resgatadoEm': resgatadoEm,
      'resgatadoPor': null,
    };

/// Monta a aba do clube com a rede ja respondendo.
///
/// As respostas entram ANTES do `pumpWidget`: a tela carrega no primeiro quadro, e
/// registrar depois faria o teste medir a tela do 404, nao a da oferta.
Future<({ApiDeMentira rede, ClubeEstado estado})> montarClube(
  WidgetTester tester, {
  List<Object> ofertas = const [],
  List<Object> cupons = const [],
  Map<String, Object> respostas = const {},
  Map<String, int> status = const {},
}) async {
  final rede = ApiDeMentira();
  rede.responder('GET /club/offers', ofertas);
  rede.responder('GET /club/coupons', cupons);
  respostas.forEach(rede.responder);
  rede.status.addAll(status);

  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste());
  final estado = ClubeEstado(api: api);

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        Provider<Api>.value(value: api),
        ChangeNotifierProvider<ClubeEstado>.value(value: estado),
      ],
      child: MaterialApp(
        theme: nocTema(escuro: false),
        home: const Scaffold(body: AbaClube()),
      ),
    ),
  );
  return (rede: rede, estado: estado);
}

void main() {
  testWidgets('a oferta mostra o selo, a validade e quantos cupons restam', (tester) async {
    await montarClube(tester, ofertas: [ofertaJson()]);
    await tester.pumpAndSettle();

    expect(find.text('Pizzaria Dom Vito'), findsOneWidget);
    expect(find.text('25% OFF'), findsOneWidget);
    expect(find.textContaining('restam 42'), findsOneWidget);
    expect(find.text('Resgatar cupom'), findsOneWidget);
  });

  testWidgets('cota baixa aparece em destaque — é o que faz resgatar hoje', (tester) async {
    await montarClube(tester, ofertas: [ofertaJson(restantes: 3)]);
    await tester.pumpAndSettle();

    expect(find.textContaining('restam 3'), findsOneWidget);
  });

  testWidgets('oferta sem cota total não inventa um número', (tester) async {
    await montarClube(tester, ofertas: [ofertaJson(restantes: null)]);
    await tester.pumpAndSettle();

    expect(find.textContaining('restam'), findsNothing);
    expect(find.textContaining('esgotado'), findsNothing);
  });

  testWidgets('a cota esgotada diz o motivo, não some com o cartão', (tester) async {
    await montarClube(tester, ofertas: [
      ofertaJson(podeResgatar: false, impedimento: 'cota_esgotada', restantes: 0),
    ]);
    await tester.pumpAndSettle();

    expect(find.text('Pizzaria Dom Vito'), findsOneWidget);
    expect(find.text('Cupons esgotados'), findsOneWidget);
    expect(find.text('Resgatar cupom'), findsNothing);
  });

  testWidgets('quem já resgatou vê o caminho para o próprio cupom', (tester) async {
    await montarClube(
      tester,
      ofertas: [
        ofertaJson(
          podeResgatar: false,
          impedimento: 'ja_resgatou',
          cupomId: '88888888-8888-4888-8888-888888888888',
        ),
      ],
      cupons: [cupomJson()],
    );
    await tester.pumpAndSettle();

    expect(find.text('Ver meu cupom'), findsOneWidget);
  });

  testWidgets('as regras aparecem ANTES do resgate, não depois', (tester) async {
    final m = await montarClube(
      tester,
      ofertas: [ofertaJson()],
      respostas: {'POST /club/offers/66666666-6666-4666-8666-666666666666/redeem': cupomJson()},
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Resgatar cupom'));
    await tester.pumpAndSettle();

    // A folha de regras abriu, e nenhum cupom foi pedido ainda.
    expect(find.text('Regras desta oferta'), findsOneWidget);
    expect(find.textContaining('Não acumula'), findsOneWidget);
    expect(
      m.rede.chamadas.where((c) => c.method == 'POST').length,
      0,
      reason: 'o resgate não pode sair antes do aceite das regras',
    );
  });

  testWidgets('aceitar as regras resgata e mostra o QR com o código', (tester) async {
    await montarClube(
      tester,
      ofertas: [ofertaJson()],
      respostas: {'POST /club/offers/66666666-6666-4666-8666-666666666666/redeem': cupomJson()},
      status: {'POST /club/offers/66666666-6666-4666-8666-666666666666/redeem': 201},
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Resgatar cupom'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Li e quero o cupom'));
    await tester.pumpAndSettle();

    expect(find.text('UPD-7XFT-G4N1-QM'), findsOneWidget);
    expect(find.text('ou informe o código'), findsOneWidget);
  });

  testWidgets('o resgate vai com Idempotency-Key — duplo toque não gasta duas cotas',
      (tester) async {
    final m = await montarClube(
      tester,
      ofertas: [ofertaJson()],
      respostas: {'POST /club/offers/66666666-6666-4666-8666-666666666666/redeem': cupomJson()},
      status: {'POST /club/offers/66666666-6666-4666-8666-666666666666/redeem': 201},
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Resgatar cupom'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Li e quero o cupom'));
    await tester.pumpAndSettle();

    final post = m.rede.chamadas.firstWhere((c) => c.method == 'POST');
    expect(post.headers['idempotency-key'], isNotNull);
    expect(post.headers['idempotency-key'], isNotEmpty);
  });

  testWidgets('a recusa por cota vira aviso na tela, não erro de sistema', (tester) async {
    await montarClube(
      tester,
      ofertas: [ofertaJson()],
      respostas: {
        'POST /club/offers/66666666-6666-4666-8666-666666666666/redeem': {
          'codigo': 'conflito',
          'mensagem': 'Os cupons desta oferta acabaram. Novos lotes aparecem aqui.',
          'requestId': '99999999-9999-4999-8999-999999999999',
        },
      },
      status: {'POST /club/offers/66666666-6666-4666-8666-666666666666/redeem': 409},
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Resgatar cupom'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Li e quero o cupom'));
    await tester.pumpAndSettle();

    expect(find.textContaining('cupons desta oferta acabaram'), findsOneWidget);
  });

  testWidgets('a folha do cupom conta ao cliente o que o parceiro vê', (tester) async {
    await montarClube(tester, cupons: [cupomJson()]);
    await tester.pumpAndSettle();

    await tester.tap(find.text('Meus cupons (1)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pizzaria Dom Vito'));
    await tester.pumpAndSettle();

    expect(
      find.textContaining('apenas seu primeiro nome e este código'),
      findsOneWidget,
    );
  });

  testWidgets('cupom já usado não mostra QR — ele não vale mais nada', (tester) async {
    await montarClube(tester, cupons: [
      cupomJson(resgatadoEm: DateTime.now().toIso8601String()),
    ]);
    await tester.pumpAndSettle();

    await tester.tap(find.text('Meus cupons'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pizzaria Dom Vito'));
    await tester.pumpAndSettle();

    expect(find.text('Cupom já usado'), findsOneWidget);
    expect(find.text('ou informe o código'), findsNothing);
  });

  testWidgets('o clube inteiro carrega com o selo DEMO visível', (tester) async {
    await montarClube(tester, ofertas: [ofertaJson()]);
    await tester.pumpAndSettle();

    expect(find.text('DEMO'), findsOneWidget);
  });
}
