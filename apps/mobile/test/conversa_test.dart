import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/contratos.g.dart';
import 'package:updown_assinante/dados/fila_local.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/chamados_estado.dart';
import 'package:updown_assinante/estado/conversa_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/conversa/compositor.dart';
import 'package:updown_assinante/telas/conversa/tela_conversa.dart';

import 'ajuda_de_teste.dart';

Future<ApiDeMentira> montarConversa(WidgetTester tester, {List<Object> historico = const []}) async {
  SharedPreferences.setMockInitialValues({});

  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste());
  final canal = CanalDeEventos();

  rede.responder('GET /tickets/33333333-3333-4333-8333-333333333333/messages', historico);
  rede.responder('POST /tickets/33333333-3333-4333-8333-333333333333/read', {'marcadas': 0});

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        Provider.value(value: api),
        Provider.value(value: canal),
        Provider(create: (_) => FilaLocal()),
        ChangeNotifierProvider(create: (_) => ChamadosEstado(api: api, canal: canal)),
      ],
      child: MaterialApp(
        theme: nocTema(escuro: false),
        home: TelaConversa(chamado: chamadoDeTeste()),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return rede;
}

void main() {
  testWidgets('mostra o protocolo no topo', (tester) async {
    await montarConversa(tester);
    // O protocolo é o número que o cliente repete em qualquer canal.
    expect(find.text('20260921-000001'), findsOneWidget);
  });

  testWidgets('conversa vazia explica o que fazer, não fica em branco', (tester) async {
    await montarConversa(tester);
    expect(find.textContaining('Escreva, mande uma foto ou grave um áudio'), findsOneWidget);
  });

  testWidgets('mensagem do sistema aparece em estilo distinto do atendente', (tester) async {
    await montarConversa(tester, historico: [
      mensagemDeTeste(
        texto: 'Seu aparelho foi reiniciado às 14:32.',
        de: Remetente.system,
      ).paraJson(),
    ]);

    expect(find.text('Seu aparelho foi reiniciado às 14:32.'), findsOneWidget);
    // A bolha do sistema é centralizada e discreta, sem marca de estado de envio.
    expect(find.byIcon(Icons.info_outline_rounded), findsOneWidget);
  });

  testWidgets('envio otimista: a bolha aparece antes da resposta do servidor', (tester) async {
    final rede = await montarConversa(tester);
    rede.responder(
      'POST /tickets/33333333-3333-4333-8333-333333333333/messages',
      mensagemDeTeste(texto: 'a internet caiu de novo').paraJson(),
    );

    await tester.enterText(find.byType(TextField).last, 'a internet caiu de novo');
    await tester.pump();
    await tester.tap(find.byIcon(Icons.send_rounded));

    // Um único pump: ainda não houve tempo de a rede responder, e a mensagem já
    // precisa estar na tela. É isso que faz o chat parecer instantâneo.
    await tester.pump();
    expect(find.text('a internet caiu de novo'), findsOneWidget);

    await tester.pumpAndSettle();
    expect(find.text('a internet caiu de novo'), findsOneWidget);
  });

  testWidgets('sem rede, a mensagem fica pendente em vez de sumir', (tester) async {
    // Nenhuma resposta cadastrada para o POST: a rede de mentira devolve 404, que o
    // cliente HTTP trata como falha. O cliente nunca perde o que escreveu.
    await montarConversa(tester);

    await tester.enterText(find.byType(TextField).last, 'mensagem sem rede');
    await tester.pump();
    await tester.tap(find.byIcon(Icons.send_rounded));
    await tester.pumpAndSettle();

    expect(find.text('mensagem sem rede'), findsOneWidget);
  });

  testWidgets('a mesma mensagem não duplica quando o envio é repetido', (tester) async {
    final rede = await montarConversa(tester);
    rede.responder(
      'POST /tickets/33333333-3333-4333-8333-333333333333/messages',
      mensagemDeTeste(texto: 'oi').paraJson(),
    );

    await tester.enterText(find.byType(TextField).last, 'oi');
    await tester.pump();
    await tester.tap(find.byIcon(Icons.send_rounded));
    await tester.pumpAndSettle();

    // Repete o despacho como faria a volta da rede: a fila é varrida de novo.
    final conversa = Provider.of<ConversaEstado>(
      tester.element(find.byType(Compositor)),
      listen: false,
    );
    await conversa.despacharFila();
    await tester.pumpAndSettle();

    // O servidor devolve a mesma mensagem para o mesmo idNoApp; a tela reconcilia
    // em vez de empilhar uma segunda bolha igual.
    expect(find.text('oi'), findsOneWidget);
  });

  testWidgets('o botão de enviar só aparece quando há texto', (tester) async {
    await montarConversa(tester);

    // Sem texto, o botão é o de gravar áudio — segurando para gravar.
    expect(find.byIcon(Icons.mic_rounded), findsOneWidget);
    expect(find.byIcon(Icons.send_rounded), findsNothing);

    await tester.enterText(find.byType(TextField).last, 'oi');
    await tester.pump();

    expect(find.byIcon(Icons.send_rounded), findsOneWidget);
    expect(find.byIcon(Icons.mic_rounded), findsNothing);
  });
}
