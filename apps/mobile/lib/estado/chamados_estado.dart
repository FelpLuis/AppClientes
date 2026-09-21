import 'dart:async';

import 'package:flutter/foundation.dart';

import '../dados/api.dart';
import '../dados/contratos.g.dart';
import '../dados/erros.dart';
import '../dados/ws.dart';

/// Os chamados do cliente na home.
///
/// A API já limita aos últimos 90 dias (§13.4) — o app não repete essa regra, só
/// mostra o que vem. Duplicar a janela nos dois lados é como elas divergem.
class ChamadosEstado extends ChangeNotifier {
  ChamadosEstado({required this.api, required this.canal}) {
    _assinatura = canal.eventos.listen(_aoReceberEvento);
  }

  final Api api;
  final CanalDeEventos canal;
  late final StreamSubscription<EventoWs> _assinatura;

  List<Chamado> chamados = [];
  SorteioNaHome? sorteio;
  bool carregando = false;
  String? erro;

  List<Chamado> get abertos =>
      chamados.where((c) => c.status != StatusChamado.fechado).toList();

  int get naoLidas => chamados.fold(0, (soma, c) => soma + c.naoLidas);

  Future<void> carregar() async {
    carregando = true;
    notifyListeners();
    try {
      chamados = await api.chamados(limite: 50);
      // Em paralelo não: a segunda chamada reaproveita o token já renovado pela
      // primeira, em vez de as duas esbarrarem no 401 juntas.
      sorteio = await api.sorteioAtual();
      erro = null;

      // Assina as conversas abertas mesmo sem elas estarem na tela. Sem isso, o
      // contador de não lidas da home só mudava depois de o cliente abrir o chat —
      // e "estado sempre visível" (§13.1) deixava de valer justo onde ele olha primeiro.
      for (final c in abertos) {
        canal.assinar(c.id);
      }
    } on ErroDaApi catch (e) {
      erro = e.semRede ? null : e.mensagem;
    }
    carregando = false;
    notifyListeners();
  }

  Future<Chamado> abrir({
    required Canal canal,
    String? assunto,
    String? subtipo,
    String? motivoCancelamento,
    String? primeiraMensagem,
  }) async {
    // Uma chave por toque no botão: se o cliente tocar duas vezes, ou a resposta se
    // perder e o app repetir, o servidor devolve o mesmo chamado em vez de abrir dois.
    final idempotencia = 'abrir-${canal.valor}-${DateTime.now().microsecondsSinceEpoch}';

    final novo = await api.abrirChamado(
      canal: canal.valor,
      assunto: assunto,
      subtipo: subtipo,
      motivoCancelamento: motivoCancelamento,
      primeiraMensagem: primeiraMensagem,
      idempotencia: idempotencia,
    );
    chamados = [novo, ...chamados.where((c) => c.id != novo.id)];
    notifyListeners();
    return novo;
  }

  Future<void> fechar(String id, {required bool porEmail}) async {
    final fechado = await api.fecharChamado(id, porEmail: porEmail);
    chamados = chamados.map((c) => c.id == fechado.id ? fechado : c).toList();
    notifyListeners();
  }

  void _aoReceberEvento(EventoWs evento) {
    // Mensagem nova em qualquer chamado muda o contador da home. Recarregar a lista
    // inteira a cada mensagem seria desperdício; aqui só o contador sobe.
    if (evento is EventoWsMensagemNova) {
      final i = chamados.indexWhere((c) => c.id == evento.chamadoId);
      if (i < 0) return;
      final c = chamados[i];
      if (evento.mensagem.remetente == Remetente.customer) return;
      chamados[i] = c.copiarCom(
        naoLidas: c.naoLidas + 1,
        ultimaMensagem: evento.mensagem.texto ?? 'Anexo',
      );
      notifyListeners();
    } else if (evento is EventoWsChamadoAtualizado) {
      unawaited(carregar());
    }
  }

  @override
  void dispose() {
    _assinatura.cancel();
    super.dispose();
  }
}
