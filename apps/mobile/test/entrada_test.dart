import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/sessao_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/entrada/tela_documento.dart';

import 'ajuda_de_teste.dart';

/// Entrada pela credencial da Central do Assinante.
///
/// O que estes testes seguram: a senha não vai para lugar nenhum além do corpo da
/// requisição, o botão não deixa enviar pela metade, e a recusa do servidor vira
/// aviso na tela — não erro de sistema nem tela em branco.
Future<(ApiDeMentira, SessaoEstado)> montarEntrada(WidgetTester tester) async {
  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  final sessao = SessaoEstado(
    api: api,
    armazenamento: ArmazenamentoEmMemoria(),
    canal: CanalDeEventos(),
  );

  await tester.pumpWidget(
    MultiProvider(
      providers: [ChangeNotifierProvider<SessaoEstado>.value(value: sessao)],
      child: MaterialApp(theme: nocTema(escuro: false), home: const TelaDocumento()),
    ),
  );
  return (rede, sessao);
}

void main() {
  testWidgets('a tela pede documento e senha, e diz de onde vem a senha', (tester) async {
    await montarEntrada(tester);

    expect(find.text('CPF ou CNPJ'), findsOneWidget);
    expect(find.text('Senha'), findsOneWidget);
    expect(find.text('A mesma da Central do Assinante'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Entrar'), findsOneWidget);
  });

  testWidgets('documento válido sem senha não habilita o botão', (tester) async {
    await montarEntrada(tester);

    await tester.enterText(find.byType(TextField).first, '97236681903');
    await tester.pump();

    final botao = tester.widget<FilledButton>(find.byType(FilledButton));
    expect(botao.onPressed, isNull, reason: 'sem senha, o toque não pode sair do aparelho');
  });

  testWidgets('entra com documento e senha, e a senha só viaja no corpo', (tester) async {
    final (rede, sessao) = await montarEntrada(tester);
    rede.responder('POST /auth/central', sessaoDeTeste().paraJson());

    await tester.enterText(find.byType(TextField).first, '97236681903');
    await tester.enterText(find.byType(TextField).last, 'central123');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Entrar'));
    await tester.pumpAndSettle();

    expect(sessao.autenticado, isTrue);

    final chamada = rede.chamadas.single;
    expect(chamada.url.path, '/auth/central');
    final corpo = jsonDecode((chamada as http.Request).body) as Map<String, dynamic>;
    expect(corpo['senha'], 'central123');
    // O documento vai só com dígitos: a máscara é da tela, não do contrato.
    expect(corpo['documento'], '97236681903');
    // A senha não pode sobrar em lugar nenhum além do corpo que acabou de sair.
    expect(chamada.url.query, isNot(contains('central123')));
    expect(sessao.documentoEmUso, '97236681903');
  });

  testWidgets('recusa do servidor vira aviso na tela, com a frase da API', (tester) async {
    final (rede, sessao) = await montarEntrada(tester);
    rede.status['POST /auth/central'] = 401;
    rede.responder('POST /auth/central', {
      'codigo': 'nao_autenticado',
      'mensagem': 'CPF/CNPJ ou senha nao conferem. Use os mesmos dados da Central do Assinante.',
    });

    await tester.enterText(find.byType(TextField).first, '97236681903');
    await tester.enterText(find.byType(TextField).last, 'errada');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Entrar'));
    await tester.pumpAndSettle();

    expect(sessao.autenticado, isFalse);
    expect(sessao.estado, EstadoDaEntrada.inicial);
    expect(find.textContaining('nao conferem'), findsOneWidget);
  });
}
