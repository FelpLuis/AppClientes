import 'package:flutter/foundation.dart';

import '../dados/api.dart';
import '../dados/contratos.g.dart';
import '../dados/erros.dart';

/// O painel "Caiu para todo mundo?", compartilhado pela home e pela tela completa.
///
/// A API devolve o que o servidor verificou no último minuto; este estado só guarda a
/// última leitura. Sem ela (erro, sem rede), a tela ainda lista os apps com os links
/// para as reclamações — é quando o cliente mais precisa deles.
class ServicosEstado extends ChangeNotifier {
  ServicosEstado({required this.api});

  final Api api;

  PainelDeServicos? painel;
  String? erro;
  bool carregando = false;

  Future<void> carregar() async {
    if (carregando) return;
    carregando = true;
    notifyListeners();
    try {
      painel = await api.statusDosServicos();
      erro = null;
    } on ErroDaApi catch (e) {
      erro = e.semRede
          ? 'Sem conexão para consultar o status agora.'
          : 'Não conseguimos consultar o status agora.';
    } catch (_) {
      erro = 'Não conseguimos consultar o status agora.';
    } finally {
      carregando = false;
      notifyListeners();
    }
  }

  StatusDeServico? statusDe(String id) {
    for (final s in painel?.servicos ?? const <StatusDeServico>[]) {
      if (s.id == id) return s;
    }
    return null;
  }

  /// Os que precisam de atenção agora, na ordem da tela.
  List<StatusDeServico> get comProblema => (painel?.servicos ?? const <StatusDeServico>[])
      .where((s) => s.situacao == StatusDeServicoSituacao.instavel || s.situacao == StatusDeServicoSituacao.fora)
      .toList();
}
