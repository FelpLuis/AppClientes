import 'dart:async';

import 'package:google_fonts/google_fonts.dart';
import 'package:intl/date_symbol_data_local.dart';

/// Configuração comum de todos os testes de widget.
///
/// Duas coisas que o `main.dart` faz na partida e o teste também precisa:
///
/// 1. `google_fonts` baixa a fonte da rede na primeira vez. Em teste isso trava
///    esperando uma requisição que nunca completa, ou torna o resultado dependente
///    da internet da máquina. O que o teste verifica é comportamento, não tipografia.
/// 2. `DateFormat` com locale pt_BR precisa dos dados de localização carregados,
///    senão qualquer bolha da conversa estoura ao formatar a hora.
Future<void> testExecutable(FutureOr<void> Function() rodarTestes) async {
  GoogleFonts.config.allowRuntimeFetching = false;
  await initializeDateFormatting('pt_BR');
  await rodarTestes();
}
