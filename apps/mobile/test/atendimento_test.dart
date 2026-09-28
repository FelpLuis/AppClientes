import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/contratos.g.dart';
import 'package:updown_assinante/dados/fila_local.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/chamados_estado.dart';
import 'package:updown_assinante/estado/sessao_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/atendimento/aba_atendimento.dart';

import 'ajuda_de_teste.dart';

const _id = '33333333-3333-4333-8333-333333333333';

/// A aba Atendimento com sessão aberta e a lista já carregada.
Future<(ApiDeMentira, ChamadosEstado)> montarAtendimento(
  WidgetTester tester, {
  List<Chamado> chamados = const [],
}) async {
  tester.view.physicalSize = const Size(1000, 2400);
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

  rede.responder('GET /tickets', chamados.map((c) => c.paraJson()).toList());
  rede.responder('GET /raffles/current', {
    'id': '55555555-5555-4555-8555-555555555555',
    'titulo': 'Sorteio de setembro',
    'premio': '1 ano de internet grátis',
    'sorteioEm': DateTime.now().add(const Duration(days: 11)).toIso8601String(),
    'bilhetes': 2,
    'valendo': false,
    'motivoSemBilhete': null,
  });
  rede.responder('GET /tickets/$_id/messages', <Object>[]);
  rede.responder('POST /tickets/$_id/read', {'marcadas': 0});

  final estado = ChamadosEstado(api: api, canal: canal);
  await estado.carregar();

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        Provider.value(value: api),
        Provider.value(value: canal),
        Provider(create: (_) => FilaLocal()),
        ChangeNotifierProvider.value(value: sessao),
        ChangeNotifierProvider.value(value: estado),
      ],
      child: MaterialApp(
        theme: nocTema(escuro: false),
        home: const AbaAtendimento(),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return (rede, estado);
}

List<http.BaseRequest> _aberturas(ApiDeMentira rede) =>
    rede.chamadas.where((c) => c.method == 'POST' && c.url.path == '/tickets').toList();

Map<String, dynamic> _corpo(http.BaseRequest r) =>
    jsonDecode((r as http.Request).body) as Map<String, dynamic>;

void main() {
  testWidgets('sem conversa, a aba explica e oferece começar uma', (tester) async {
    await montarAtendimento(tester);
    expect(find.text('Nenhuma conversa ainda'), findsOneWidget);

    await tester.tap(find.text('Começar uma conversa'));
    await tester.pumpAndSettle();
    expect(find.text('Sobre o que você quer falar?'), findsOneWidget);
    expect(find.text('Minha internet'), findsOneWidget);
  });

  testWidgets('abre a conversa no departamento do assunto, com a primeira mensagem', (tester) async {
    final (rede, _) = await montarAtendimento(tester);
    rede.responder('POST /tickets', chamadoDeTeste().paraJson());

    await tester.tap(find.text('Começar uma conversa'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Minha internet'));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), 'cai toda noite');
    await tester.pump();
    await tester.tap(find.text('Enviar e abrir conversa'));
    await tester.pumpAndSettle();

    final pedido = _aberturas(rede).single;
    // O canal é o que põe a conversa na fila certa do console.
    expect(_corpo(pedido)['canal'], 'suporte');
    expect(_corpo(pedido)['primeiraMensagem'], 'cai toda noite');
    expect(pedido.headers['idempotency-key'], isNotEmpty);

    // Já está na conversa, com o protocolo no topo.
    expect(find.text('20260921-000001'), findsOneWidget);
  });

  testWidgets('sem rede, "tentar de novo" repete a MESMA chave — não abre dois chamados',
      (tester) async {
    final (rede, _) = await montarAtendimento(tester);
    rede.semRede.add('POST /tickets');

    await tester.tap(find.text('Começar uma conversa'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Financeiro'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'paguei e não baixou');
    await tester.pump();
    await tester.tap(find.text('Enviar e abrir conversa'));
    await tester.pumpAndSettle();

    expect(find.textContaining('Você está sem conexão'), findsOneWidget);

    rede.semRede.clear();
    rede.responder('POST /tickets', chamadoDeTeste(canal: Canal.financeiro).paraJson());
    await tester.tap(find.text('Tentar de novo'));
    await tester.pumpAndSettle();

    final aberturas = _aberturas(rede);
    expect(aberturas, hasLength(2));
    expect(aberturas[1].headers['idempotency-key'], aberturas[0].headers['idempotency-key']);
  });

  testWidgets('elogio/sugestão/reclamação só envia depois de escolher o tipo', (tester) async {
    final (rede, _) = await montarAtendimento(tester);
    rede.responder('POST /tickets', chamadoDeTeste(canal: Canal.sac).paraJson());

    await tester.tap(find.text('Começar uma conversa'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Elogio, sugestão ou reclamação'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'o técnico foi ótimo');
    await tester.pump();

    expect(find.text('Escolha entre elogio, sugestão ou reclamação.'), findsOneWidget);
    await tester.tap(find.text('Enviar e abrir conversa'));
    await tester.pumpAndSettle();
    expect(_aberturas(rede), isEmpty);

    await tester.tap(find.text('Elogio'));
    await tester.pump();
    await tester.tap(find.text('Enviar e abrir conversa'));
    await tester.pumpAndSettle();
    expect(_corpo(_aberturas(rede).single)['subtipo'], 'elogio');
  });

  testWidgets('cancelamento exige o motivo e avisa que nada é cancelado sem confirmação',
      (tester) async {
    final (rede, _) = await montarAtendimento(tester);

    await tester.tap(find.text('Começar uma conversa'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancelar o serviço'));
    await tester.pumpAndSettle();

    expect(find.textContaining('sem a sua confirmação'), findsOneWidget);
    await tester.tap(find.text('Enviar e abrir conversa'));
    await tester.pumpAndSettle();
    expect(_aberturas(rede), isEmpty);
  });

  testWidgets('separa conversas em andamento das encerradas, com a situação', (tester) async {
    final aberta = chamadoDeTeste().copiarCom(naoLidas: 2, ultimaMensagem: 'Pode reiniciar?');
    final fechada = chamadoDeTeste(protocolo: '20260910-000009').copiarCom(
      id: '77777777-7777-4777-8777-777777777777',
      status: StatusChamado.fechado,
      assunto: 'Fatura de agosto',
    );
    await montarAtendimento(tester, chamados: [aberta, fechada]);

    expect(find.text('Em andamento'), findsOneWidget);
    expect(find.text('Encerradas'), findsOneWidget);
    expect(find.text('Na fila'), findsOneWidget);
    expect(find.text('Encerrada'), findsOneWidget);
    expect(find.text('Pode reiniciar?'), findsOneWidget);
    expect(find.text('2'), findsOneWidget);
  });

  testWidgets('abrir a conversa zera o contador de não lidas na hora', (tester) async {
    final aberta = chamadoDeTeste().copiarCom(naoLidas: 3);
    final (_, estado) = await montarAtendimento(tester, chamados: [aberta]);
    expect(estado.naoLidas, 3);

    await tester.tap(find.text('Internet caindo à noite'));
    await tester.pumpAndSettle();
    expect(estado.naoLidas, 0);
  });
}
