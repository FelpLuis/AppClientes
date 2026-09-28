import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/perfil/tela_trocar_senha.dart';

import 'ajuda_de_teste.dart';

/// Troca da senha de acesso (a da Central do Assinante).
///
/// O que estes testes seguram: senha fraca não sai do aparelho, a recusa do servidor
/// aparece em português na tela, e a chave de idempotência sobrevive à falha de rede
/// — é ela que impede o segundo toque de virar uma segunda gravação no IXC.
const _rota = 'POST /auth/password';

Future<ApiDeMentira> _montar(WidgetTester tester) async {
  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await tester.pumpWidget(MaterialApp(
    theme: nocTema(escuro: false),
    home: Builder(
      builder: (context) => Scaffold(
        body: Center(
          child: TextButton(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => TelaTrocarSenha(api: api)),
            ),
            child: const Text('abrir'),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('abrir'));
  await tester.pumpAndSettle();
  return rede;
}

Future<void> _preencher(WidgetTester tester, String atual, String nova, [String? repetida]) async {
  final campos = find.byType(TextField);
  await tester.enterText(campos.at(0), atual);
  await tester.enterText(campos.at(1), nova);
  await tester.enterText(campos.at(2), repetida ?? nova);
  await tester.tap(find.widgetWithText(FilledButton, 'Trocar senha'));
  await tester.pumpAndSettle();
}

Map<String, dynamic> _corpo(http.BaseRequest r) =>
    jsonDecode((r as http.Request).body) as Map<String, dynamic>;

void main() {
  testWidgets('senha óbvia é recusada sem ir ao servidor', (tester) async {
    final rede = await _montar(tester);

    await _preencher(tester, 'Atual2026x', '12345678a');

    expect(find.text('Escolha uma senha menos óbvia — esta é fácil de adivinhar.'), findsOneWidget);
    expect(rede.chamadas, isEmpty);
  });

  testWidgets('senhas novas diferentes não saem do aparelho', (tester) async {
    final rede = await _montar(tester);

    await _preencher(tester, 'Atual2026x', 'Nova2026yz', 'Nova2026yy');

    expect(find.text('As duas senhas novas não são iguais.'), findsOneWidget);
    expect(rede.chamadas, isEmpty);
  });

  testWidgets('troca, manda chave de idempotência e fecha a tela', (tester) async {
    final rede = await _montar(tester);
    rede.responder(_rota, {'trocadaEm': '2026-09-25T19:00:00.000Z', 'outrasSessoesEncerradas': 1});

    await _preencher(tester, 'Atual2026x', 'Nova2026yz');

    expect(rede.chamadas, hasLength(1));
    expect(_corpo(rede.chamadas.single), {'senhaAtual': 'Atual2026x', 'senhaNova': 'Nova2026yz'});
    expect(rede.chamadas.single.headers['idempotency-key'], isNotEmpty);
    expect(find.byType(TelaTrocarSenha), findsNothing);
    expect(find.textContaining('Saímos da sua conta em outro aparelho'), findsOneWidget);
  });

  testWidgets('senha atual errada aparece na tela e a próxima tentativa usa chave nova',
      (tester) async {
    final rede = await _montar(tester);
    rede.responder(_rota, {'codigo': 'proibido', 'mensagem': 'A senha atual não confere.'});
    rede.status[_rota] = 403;

    await _preencher(tester, 'Errada2026', 'Nova2026yz');
    expect(find.text('A senha atual não confere.'), findsOneWidget);
    expect(find.byType(TelaTrocarSenha), findsOneWidget);

    await tester.tap(find.widgetWithText(FilledButton, 'Trocar senha'));
    await tester.pumpAndSettle();

    expect(rede.chamadas, hasLength(2));
    expect(rede.chamadas[1].headers['idempotency-key'],
        isNot(rede.chamadas[0].headers['idempotency-key']));
  });

  testWidgets('sem rede, a nova tentativa repete a mesma chave', (tester) async {
    final rede = await _montar(tester);
    rede.semRede.add(_rota);

    await _preencher(tester, 'Atual2026x', 'Nova2026yz');
    await tester.tap(find.widgetWithText(FilledButton, 'Trocar senha'));
    await tester.pumpAndSettle();

    expect(rede.chamadas, hasLength(2));
    // Sem rede não dá para saber se o IXC gravou: a mesma chave deixa a API
    // devolver o resultado da primeira em vez de gravar de novo.
    expect(rede.chamadas[1].headers['idempotency-key'], rede.chamadas[0].headers['idempotency-key']);
  });
}
