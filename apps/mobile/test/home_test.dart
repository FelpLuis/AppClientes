import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/contratos.g.dart';
import 'package:updown_assinante/dados/fila_local.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/chamados_estado.dart';
import 'package:updown_assinante/estado/sessao_estado.dart';
import 'package:updown_assinante/nucleo/tema.dart';
import 'package:updown_assinante/telas/comum/widgets.dart';
import 'package:updown_assinante/telas/inicio/cartao_canal.dart';
import 'package:updown_assinante/telas/inicio/tela_inicio.dart';

import 'ajuda_de_teste.dart';

/// Monta a home com uma sessão já aberta e a rede de mentira.
Future<ApiDeMentira> montarHome(WidgetTester tester, {bool empresa = false}) async {
  final rede = ApiDeMentira();
  final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
  await api.definirSessao(sessaoDeTeste(empresa: empresa));

  final canal = CanalDeEventos();
  final sessao = SessaoEstado(api: api, armazenamento: ArmazenamentoEmMemoria(), canal: canal);
  sessao.sessao = api.sessao;
  sessao.estado = EstadoDaEntrada.dentro;

  rede.responder('GET /tickets', <Object>[]);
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
  testWidgets('mostra os seis canais de atendimento', (tester) async {
    await montarHome(tester);

    expect(find.byType(CartaoDeCanal), findsNWidgets(6));
    for (final rotulo in const [
      'Minha internet',
      'Financeiro',
      'Mudar de plano',
      'Fale com a diretoria',
      'Indique e ganhe',
      'Cancelar',
    ]) {
      expect(find.text(rotulo), findsOneWidget, reason: 'faltou o canal $rotulo');
    }
  });

  testWidgets('cancelamento não fica escondido', (tester) async {
    // Esconder cancelamento gera reclamação em órgão de defesa do consumidor.
    await montarHome(tester);
    expect(find.text('Cancelar'), findsOneWidget);
  });

  testWidgets('conta CNPJ mostra o selo empresarial', (tester) async {
    await montarHome(tester, empresa: true);
    expect(find.byType(SeloEmpresarial), findsOneWidget);
    expect(find.textContaining('Padaria Barbosa'), findsOneWidget);
  });

  testWidgets('conta CPF não mostra o selo empresarial', (tester) async {
    await montarHome(tester);
    expect(find.byType(SeloEmpresarial), findsNothing);
  });

  testWidgets('CNPJ destaca suporte e vendas, que são os canais prioritários', (tester) async {
    await montarHome(tester, empresa: true);

    final destacados = tester
        .widgetList<CartaoDeCanal>(find.byType(CartaoDeCanal))
        .where((c) => c.destaque)
        .map((c) => c.canal)
        .toSet();

    // A promessa do selo precisa bater com a regra do backend: CNPJ em vendas ou
    // suporte entra com priority = 1.
    expect(destacados, {Canal.suporte, Canal.vendas});
  });

  testWidgets('o documento nunca aparece inteiro na home', (tester) async {
    await montarHome(tester);
    expect(find.textContaining('***.995.778-**'), findsOneWidget);
    expect(find.textContaining('92999577893'), findsNothing);
  });

  testWidgets('dado vindo de adaptador falso aparece com o selo DEMO', (tester) async {
    await montarHome(tester);
    // Um diretor não pode confundir dado simulado com dado real.
    expect(find.byType(SeloDemo), findsWidgets);
  });

  testWidgets('o cartão do sorteio mostra os bilhetes do banco', (tester) async {
    await montarHome(tester);

    // O cartão fica abaixo dos seis canais: numa lista, o que está fora da tela
    // ainda não foi construído, então é preciso rolar até ele. Arrastamos a lista
    // externa direto —  não sabe escolher entre ela e a grade.
    await tester.drag(find.byType(ListView).first, const Offset(0, -700));
    await tester.pumpAndSettle();

    expect(find.text('Sorteio de setembro'), findsOneWidget);
    expect(find.text('2 bilhetes'), findsOneWidget);
  });
}
