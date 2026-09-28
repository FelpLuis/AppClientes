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
void prepararLeituras(
  ApiDeMentira rede, {
  bool podePedirLiberacao = true,
  bool bloqueado = true,
}) {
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
    'situacao': 'online',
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
    'bloqueado': bloqueado,
    'simulado': true,
  });
  rede.responder('GET /devices/$contratoId/actions', <Object>[]);
  rede.responder('GET /devices/$contratoId/wifi', {
    'redes': [
      {'faixa': '2,4 GHz', 'ssid': 'Star Labs', 'senha': 'Girassol#26'},
      {'faixa': '5 GHz', 'ssid': 'Star Labs 5G', 'senha': 'Girassol#26'},
    ],
    'simulado': false,
  });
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
  bool bloqueado = true,
}) async {
  tester.view.physicalSize = const Size(1000, 2600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);

  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste());
  prepararLeituras(rede, podePedirLiberacao: podePedirLiberacao, bloqueado: bloqueado);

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

    // Sem contador de liberações: o limite é o do IXC, e um número do app que o IXC
    // não respeita só confunde.
    expect(find.textContaining('liberações restantes'), findsNothing);
    expect(find.text('Desbloquear meu sinal agora'), findsOneWidget);
  });

  testWidgets('contrato bloqueado aparece como bloqueado, com o botão', (tester) async {
    await montarTela(tester);

    expect(find.text('Contrato bloqueado'), findsOneWidget);
    expect(find.text('Desbloquear meu sinal agora'), findsOneWidget);
  });

  testWidgets('contrato ativo mostra internet liberada e não oferece desbloqueio', (tester) async {
    // Desbloquear contrato ativo gasta o desbloqueio de confiança do cliente no IXC
    // (visto no contrato 14277). A tela não pode nem oferecer.
    await montarTela(tester, podePedirLiberacao: false, bloqueado: false);

    expect(find.text('Internet liberada'), findsOneWidget);
    expect(find.text('Contrato bloqueado'), findsNothing);
    expect(find.text('Desbloquear meu sinal agora'), findsNothing);
  });

  testWidgets('o motivo da recusa aparece escrito, sem botão para pedir', (tester) async {
    await montarTela(tester, podePedirLiberacao: false);

    // O motivo de não ser agora vem escrito, não como botão cinza sem explicação.
    expect(find.textContaining('liberações restantes'), findsNothing);
    expect(find.textContaining('fica disponível em 30/09/2026'), findsOneWidget);
    expect(find.textContaining('pode pedir de novo a partir de'), findsNothing);
    expect(find.text('Desbloquear meu sinal agora'), findsNothing);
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

  const entendi = 'Entendi que os aparelhos conectados vão cair e precisar entrar de novo';

  testWidgets('senha óbvia não chega a sair do aparelho', (tester) async {
    final (rede, _) = await montarTela(tester);

    await tester.tap(find.text('Nome e senha do Wi-Fi').first);
    await tester.pumpAndSettle();

    await tester.enterText(find.widgetWithText(TextField, 'Senha nova'), '12345678');
    await tester.enterText(find.widgetWithText(TextField, 'Repita a senha nova'), '12345678');
    await tester.tap(find.text(entendi));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Salvar alterações'));
    await tester.pumpAndSettle();

    expect(find.textContaining('menos óbvia'), findsOneWidget);
    expect(rede.chamadas.where((c) => c.method == 'POST'), isEmpty);
  });

  testWidgets('mostra nome e senha atuais, com a senha escondida até pedir', (tester) async {
    await montarTela(tester);

    await tester.tap(find.text('Nome e senha do Wi-Fi').first);
    await tester.pumpAndSettle();

    expect(find.widgetWithText(TextField, 'Star Labs'), findsOneWidget);
    expect(find.widgetWithText(TextField, 'Star Labs 5G'), findsOneWidget);
    // Escondida por padrão: a tela pode estar à vista de quem não deveria.
    expect(find.text('Girassol#26'), findsNothing);
    expect(find.text('•' * 'Girassol#26'.length), findsOneWidget);

    await tester.tap(find.byTooltip('Mostrar a senha').first);
    await tester.pumpAndSettle();
    expect(find.text('Girassol#26'), findsOneWidget);
  });

  testWidgets('trocar só o nome manda só o nome, sem mexer na senha', (tester) async {
    final (rede, estado) = await montarTela(tester);
    rede.responder('POST /devices/$contratoId/wifi-password', acaoEnfileirada());

    await tester.tap(find.text('Nome e senha do Wi-Fi').first);
    await tester.pumpAndSettle();

    // Sem mudança nenhuma, não há o que salvar: mandar o mesmo nome derrubaria o
    // Wi-Fi da casa à toa.
    expect(find.text('Nada foi alterado'), findsOneWidget);

    await tester.enterText(find.widgetWithText(TextField, 'Star Labs'), 'Casa do Luis');
    await tester.tap(find.text(entendi));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Salvar alterações'));
    // `pump`, como no reinício: com o acompanhamento ligado a tela nunca assenta.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    final pedido = rede.chamadas.singleWhere((c) => c.method == 'POST') as http.Request;
    expect(pedido.body, contains('"novoSsid24":"Casa do Luis"'));
    expect(pedido.body, isNot(contains('novoSsid5')));
    expect(pedido.body, isNot(contains('novaSenha')));
    estado.limparAcao();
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
