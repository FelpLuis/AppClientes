import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';

import 'dados/api.dart';
import 'dados/armazenamento.dart';
import 'dados/diagnostico_do_aparelho.dart';
import 'dados/fila_local.dart';
import 'dados/notificacoes.dart';
import 'dados/ws.dart';
import 'estado/autoatendimento_estado.dart';
import 'estado/chamados_estado.dart';
import 'estado/clube_estado.dart';
import 'estado/conexao_estado.dart';
import 'estado/servicos_estado.dart';
import 'estado/sessao_estado.dart';
import 'estado/velocidade_estado.dart';
import 'nucleo/tema.dart';
import 'telas/casco.dart';
import 'telas/entrada/tela_documento.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Sem isto, `DateFormat` com locale pt_BR estoura na primeira data formatada.
  await initializeDateFormatting('pt_BR');
  runApp(const AppDoAssinante());
}

/// StatefulWidget, e não Stateless: o cliente HTTP e o canal de eventos precisam
/// ser criados UMA VEZ.
///
/// Criá-los dentro do `build` parecia funcionar e não funcionava: cada reconstrução
/// fazia um canal novo, e quem assinava a conversa não era o mesmo que estava
/// conectado ao servidor. O socket abria, ninguém entrava na sala, e a resposta do
/// atendente simplesmente não chegava — sem erro nenhum na tela.
class AppDoAssinante extends StatefulWidget {
  const AppDoAssinante({super.key});

  @override
  State<AppDoAssinante> createState() => _AppDoAssinanteState();
}

class _AppDoAssinanteState extends State<AppDoAssinante> {
  late final Armazenamento _armazenamento = ArmazenamentoSeguro();
  late final Api _api = Api(armazenamento: _armazenamento);
  late final CanalDeEventos _canal = CanalDeEventos();
  late final FilaLocal _fila = FilaLocal();
  late final Notificacoes _notificacoes = Notificacoes()..iniciar();

  @override
  void dispose() {
    _canal.descartar();
    _notificacoes.descartar();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        Provider<Api>.value(value: _api),
        Provider<CanalDeEventos>.value(value: _canal),
        Provider<FilaLocal>.value(value: _fila),
        Provider<Notificacoes>.value(value: _notificacoes),
        ChangeNotifierProvider(
          create: (_) => SessaoEstado(
            api: _api,
            armazenamento: _armazenamento,
            canal: _canal,
            notificacoes: _notificacoes,
          )..iniciar(),
        ),
        ChangeNotifierProvider(
          create: (_) => ChamadosEstado(api: _api, canal: _canal, notificacoes: _notificacoes),
        ),
        ChangeNotifierProvider(create: (_) => AutoatendimentoEstado(api: _api)),
        ChangeNotifierProvider(create: (_) => ClubeEstado(api: _api)),
        ChangeNotifierProvider(create: (_) => VelocidadeEstado()),
        // Diagnóstico ao abrir chamado de suporte; o teste dele vira o "último" da home.
        Provider<Diagnosticador>(
          create: (ctx) => Diagnosticador(_api, aoMedir: ctx.read<VelocidadeEstado>().guardar),
        ),
        ChangeNotifierProvider(create: (_) => ConexaoEstado(api: _api)),
        ChangeNotifierProvider(create: (_) => ServicosEstado(api: _api)),
      ],
      child: MaterialApp(
        title: 'UpDown Internet',
        debugShowCheckedModeBanner: false,
        theme: nocTema(escuro: false),
        darkTheme: nocTema(escuro: true),
        // Segue o tema do sistema: quem usa o celular no escuro à noite não recebe
        // uma tela branca na cara ao abrir o app para ver por que a internet caiu.
        themeMode: ThemeMode.system,
        home: const _Porta(),
      ),
    );
  }
}

/// Decide entre login e app, conforme a sessão.
class _Porta extends StatelessWidget {
  const _Porta();

  @override
  Widget build(BuildContext context) {
    final sessao = context.watch<SessaoEstado>();
    return sessao.autenticado ? const Casco() : const TelaDocumento();
  }
}
