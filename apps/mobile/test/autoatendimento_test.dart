import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/erros.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/autoatendimento_estado.dart';
import 'package:updown_assinante/estado/chamados_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/ferramentas/tela_autoatendimento.dart';

import 'ajuda_de_teste.dart';

const contratoId = '66666666-6666-4666-8666-666666666666';
const acaoId = '77777777-7777-4777-8777-777777777777';

/// Respostas de leitura da tela, com o cliente inadimplente — é ele que tem a
/// liberação de 48 h disponível, e é o caso que o negócio quer ver.
void prepararLeituras(ApiDeMentira rede, {bool podePedirLiberacao = true}) {
  rede.responder('GET /contracts', <Object>[
    {
      'id': contratoId,
      'plano': 'UpDown 500 Mega',
      'velocidadeDownMbps': 500,
      'velocidadeUpMbps': 250,
      'status': 'ativo',
      'enderecoResumido': 'Rua Silva, 284 - Jardim America',
      'inadimplente': true,
      'diasEmAtraso': 23,
      'simulado': true,
    },
  ]);
  rede.responder('GET /devices/$contratoId/status', {
    'online': true,
    'modelo': 'Huawei EG8145V5',
    'ssid': 'UpDown-6666',
    'sinalDbm': -58,
    'ultimaVezVistoEm': DateTime(2026, 9, 21, 9, 40).toIso8601String(),
    'simulado': true,
  });
  // Sem poder pedir, o caso interessante é o da carência: ainda sobram liberações,
  // mas não agora. É aí que o motivo precisa estar escrito na tela — com o limite do
  // ano esgotado, o próprio contador já diz tudo.
  rede.responder('GET /contracts/$contratoId/trust-release', {
    'podePedir': podePedirLiberacao,
    'restantesNoAno': 2,
    'limiteAnual': 3,
    'motivo': podePedirLiberacao
        ? null
        : 'A próxima liberação fica disponível em 30/09/2026.',
    'proximaLiberacaoEm':
        podePedirLiberacao ? null : DateTime(2026, 9, 30, 10).toIso8601String(),
    'ativaAte': null,
  });
  rede.responder('GET /devices/$contratoId/actions', <Object>[]);
}

Map<String, Object?> acaoEnfileirada({String status = 'queued'}) => {
      'id': acaoId,
      'acao': 'reboot',
      'status': status,
      'descricao': 'Reiniciar o aparelho',
      'pedidoEm': DateTime(2026, 9, 21, 9, 41).toIso8601String(),
      'concluidoEm': null,
      'erro': null,
    };

/// Monta a tela com a rede de mentira e a sessão já aberta.
///
/// A tela nasce alta: numa janela de celular o cartão da liberação fica abaixo da
/// dobra, e `ListView` não constrói o que não está na tela — o teste não acharia um
/// widget que o cliente acha rolando. Uma superfície alta evita rolar em cada `find`.
Future<(ApiDeMentira, AutoatendimentoEstado)> montarTela(
  WidgetTester tester, {
  bool podePedirLiberacao = true,
}) async {
  tester.view.physicalSize = const Size(1000, 2600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);

  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste());
  prepararLeituras(rede, podePedirLiberacao: podePedirLiberacao);

  final canal = CanalDeEventos();
  final estado = AutoatendimentoEstado(api: api);

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        Provider.value(value: api),
        Provider.value(value: canal),
        ChangeNotifierProvider(create: (_) => ChamadosEstado(api: api, canal: canal)),
        ChangeNotifierProvider.value(value: estado),
      ],
      child: MaterialApp(
        theme: nocTema(escuro: false),
        home: const TelaAutoatendimento(),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return (rede, estado);
}

void main() {
  testWidgets('mostra o aparelho, o plano e o saldo antes de o cliente pedir', (tester) async {
    await montarTela(tester);

    expect(find.text('Huawei EG8145V5'), findsOneWidget);
    expect(find.text('Aparelho conectado'), findsOneWidget);
    expect(find.textContaining('UpDown 500 Mega'), findsOneWidget);

    // §4.3: o contador aparece ANTES do pedido. Pedir e ouvir não vira chamado no
    // SAC, não economia.
    expect(find.textContaining('2 liberações restantes de 3'), findsOneWidget);
    expect(find.text('Liberar meu sinal agora'), findsOneWidget);
  });

  testWidgets('o motivo da recusa aparece escrito, sem botão para pedir', (tester) async {
    await montarTela(tester, podePedirLiberacao: false);

    // O saldo continua visível — o cliente precisa saber que ainda tem direito —
    // e o motivo de não ser agora vem escrito, não como botão cinza sem explicação.
    expect(find.textContaining('2 liberações restantes de 3'), findsOneWidget);
    expect(find.textContaining('fica disponível em 30/09/2026'), findsOneWidget);
    expect(find.textContaining('pode pedir de novo a partir de'), findsNothing);
    expect(find.text('Liberar meu sinal agora'), findsNothing);
  });

  testWidgets('reiniciar exige as duas etapas de confirmação', (tester) async {
    final (rede, estado) = await montarTela(tester);
    rede.responder('POST /devices/$contratoId/reboot', acaoEnfileirada());

    await tester.tap(find.text('Reiniciar o aparelho').first);
    await tester.pumpAndSettle();

    // Primeira etapa: só explica. Nada foi enviado ainda.
    expect(find.text('Reiniciar o aparelho?'), findsOneWidget);
    expect(rede.chamadas.where((c) => c.method == 'POST'), isEmpty);

    await tester.tap(find.text('Continuar'));
    await tester.pumpAndSettle();

    // Segunda etapa: o botão nasce desligado. Um "OK" no reflexo não derruba a
    // internet da casa.
    final botao = tester.widget<FilledButton>(
      find.ancestor(of: find.text('Reiniciar agora'), matching: find.byType(FilledButton)),
    );
    expect(botao.onPressed, isNull);

    await tester.tap(find.text('Entendi que a internet vai cair'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Reiniciar agora'));
    // `pump` e não `pumpAndSettle`: com o acompanhamento ligado a tela nunca fica
    // parada, e `pumpAndSettle` esperaria para sempre.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    final pedido = rede.chamadas.lastWhere((c) => c.method == 'POST');
    expect(pedido.url.path, '/devices/$contratoId/reboot');
    // A API recusa sem `confirmado` e sem chave; as duas saem daqui.
    expect((pedido as http.Request).body, contains('"confirmado":true'));
    expect(pedido.headers['idempotency-key'], isNotNull);

    // A tela consulta o andamento a cada 2 s enquanto a ação não termina. Sem
    // cancelar, o teste acaba com um timer vivo e o framework reclama — com razão:
    // um timer que sobrevive à tela é vazamento em produção também.
    estado.limparAcao();
  });

  testWidgets('senha óbvia não chega a sair do aparelho', (tester) async {
    final (rede, _) = await montarTela(tester);

    await tester.tap(find.text('Trocar a senha do Wi-Fi').first);
    await tester.pumpAndSettle();

    await tester.enterText(find.widgetWithText(TextField, 'Senha nova'), '12345678');
    await tester.enterText(find.widgetWithText(TextField, 'Repita a senha nova'), '12345678');
    await tester.tap(find.text('Entendi que os aparelhos conectados vão precisar da senha nova'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Trocar a senha'));
    await tester.pumpAndSettle();

    expect(find.textContaining('menos óbvia'), findsOneWidget);
    expect(rede.chamadas.where((c) => c.method == 'POST'), isEmpty);
  });

  group('chave de idempotência', () {
    late ApiDeMentira rede;
    late AutoatendimentoEstado estado;

    setUp(() async {
      rede = ApiDeMentira();
      final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
      await api.definirSessao(sessaoDeTeste());
      prepararLeituras(rede);
      estado = AutoatendimentoEstado(api: api);
      await estado.carregar();
    });

    test('a rede cair preserva a chave — a segunda tentativa é a mesma', () async {
      rede.semRede.add('POST /devices/$contratoId/reboot');
      await expectLater(estado.reiniciar(), throwsA(isA<ErroDaApi>()));

      rede.semRede.clear();
      rede.responder('POST /devices/$contratoId/reboot', acaoEnfileirada());
      await estado.reiniciar();

      final chaves = rede.chamadas
          .where((c) => c.method == 'POST')
          .map((c) => c.headers['idempotency-key'])
          .toList();
      expect(chaves, hasLength(2));
      // Mesma chave: se o servidor tiver executado a primeira, ele devolve a mesma
      // ação em vez de derrubar a internet do cliente duas vezes.
      expect(chaves.first, isNotNull);
      expect(chaves.first, chaves.last);
    });

    test('recusa do servidor gasta a chave — a próxima é um pedido novo', () async {
      rede.responder(
        'POST /devices/$contratoId/reboot',
        {'codigo': 'regra', 'mensagem': 'Você reiniciou o aparelho há pouco.'},
      );
      rede.status['POST /devices/$contratoId/reboot'] = 400;
      await expectLater(estado.reiniciar(), throwsA(isA<ErroDaApi>()));

      rede.status.remove('POST /devices/$contratoId/reboot');
      rede.responder('POST /devices/$contratoId/reboot', acaoEnfileirada());
      await estado.reiniciar();

      final chaves = rede.chamadas
          .where((c) => c.method == 'POST')
          .map((c) => c.headers['idempotency-key'])
          .toList();
      expect(chaves, hasLength(2));
      // O pedido chegou e foi recusado: nada executou, e repetir a chave faria o
      // servidor devolver a recusa antiga para sempre.
      expect(chaves.first, isNot(chaves.last));
    });
  });
}
