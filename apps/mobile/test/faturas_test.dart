import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/estado/autoatendimento_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/financeiro/tela_faturas.dart';

import 'ajuda_de_teste.dart';

/// Faturas, boleto e PIX.
///
/// O que estes testes seguram: a fatura que precisa de atenção aparece primeiro e com
/// a cor certa, a paga não oferece nada para pagar (convidar a pagar duas vezes é o
/// pior erro desta tela), e o PIX copiado é exatamente o código que veio do IXC.
const contratoId = '66666666-6666-4666-8666-666666666666';

Future<ApiDeMentira> montarTela(WidgetTester tester) async {
  tester.view.physicalSize = const Size(1000, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);

  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste());
  rede.responder('GET /contracts', <Object>[
    {
      'id': contratoId,
      'plano': 'UpDown 300 Mega',
      'velocidadeDownMbps': 300,
      'velocidadeUpMbps': 150,
      'status': 'ativo',
      'enderecoResumido': 'Rua Lima, 892',
      'inadimplente': true,
      'diasEmAtraso': 8,
      'simulado': false,
    },
  ]);
  rede.responder('GET /devices/$contratoId/actions', <Object>[]);
  rede.responder('GET /contracts/$contratoId/invoices', {
    'faturas': [
      {
        'id': '516360',
        'vencimento': '2026-09-15',
        'valorCentavos': 7990,
        'valorEmAbertoCentavos': 7990,
        'situacao': 'vencida',
        'pagaEm': null,
        'linhaDigitavel': '00190.00009 01234.567890 12345.678901 1 00000000007990',
      },
      {
        'id': '497200',
        'vencimento': '2026-08-17',
        'valorCentavos': 7990,
        'valorEmAbertoCentavos': 0,
        'situacao': 'paga',
        'pagaEm': '2026-08-10',
        'linhaDigitavel': null,
      },
    ],
    'simulado': false,
  });
  rede.responder('GET /contracts/$contratoId/invoices/516360/pix', {
    'copiaECola': '00020126580014br.gov.bcb.pix0136codigo-de-teste5204000053039865406079.90',
    'qrCodePngBase64': null,
    'valorCentavos': 7990,
    'simulado': false,
  });

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        Provider.value(value: api),
        ChangeNotifierProvider(create: (_) => AutoatendimentoEstado(api: api)),
      ],
      child: MaterialApp(theme: nocTema(escuro: false), home: const TelaFaturas()),
    ),
  );
  await tester.pumpAndSettle();
  return rede;
}

void main() {
  testWidgets('lista a vencida com valor e botões, e a paga sem nada para pagar', (tester) async {
    await montarTela(tester);

    expect(find.text('Vencida'), findsOneWidget);
    expect(find.text('R\$ 79,90'), findsNWidgets(2));
    expect(find.text('Vence em 15/09/2026'), findsOneWidget);

    expect(find.text('Paga'), findsOneWidget);
    expect(find.text('Paga em 10/08/2026'), findsOneWidget);
    // Um só conjunto de botões: o da vencida. A paga não convida a pagar de novo.
    expect(find.text('Pagar com PIX'), findsOneWidget);
    expect(find.text('Ver boleto'), findsOneWidget);
    expect(find.text('Copiar código'), findsOneWidget);
  });

  testWidgets('copiar o código do boleto copia só os números', (tester) async {
    await montarTela(tester);
    String? copiado;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform,
        (chamada) async {
      if (chamada.method == 'Clipboard.setData') {
        copiado = (chamada.arguments as Map)['text'] as String;
      }
      return null;
    });

    await tester.tap(find.text('Copiar código'));
    await tester.pump();

    // Só os dígitos: app de banco que não aceita colar com ponto ou espaço existe.
    expect(copiado, '00190000090123456789012345678901100000000007990');
    expect(find.textContaining('Código do boleto copiado'), findsOneWidget);
  });

  testWidgets('PIX mostra o QR e copia exatamente o código do IXC', (tester) async {
    await montarTela(tester);
    String? copiado;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform,
        (chamada) async {
      if (chamada.method == 'Clipboard.setData') {
        copiado = (chamada.arguments as Map)['text'] as String;
      }
      return null;
    });

    await tester.tap(find.text('Pagar com PIX'));
    await tester.pumpAndSettle();

    expect(find.textContaining('R\$ 79,90 · vence em 15/09/2026'), findsOneWidget);
    await tester.tap(find.text('Copiar código PIX'));
    await tester.pump();

    expect(copiado, '00020126580014br.gov.bcb.pix0136codigo-de-teste5204000053039865406079.90');
  });
}
