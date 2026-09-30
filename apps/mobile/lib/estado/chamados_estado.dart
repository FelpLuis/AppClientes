import 'dart:async';

import 'package:flutter/foundation.dart';

import '../dados/api.dart';
import '../dados/contratos.g.dart';
import '../dados/erros.dart';
import '../dados/notificacoes.dart';
import '../dados/ws.dart';

/// Os chamados do cliente na home.
///
/// A API já limita aos últimos 90 dias (§13.4) — o app não repete essa regra, só
/// mostra o que vem. Duplicar a janela nos dois lados é como elas divergem.
class ChamadosEstado extends ChangeNotifier {
  ChamadosEstado({required this.api, required this.canal, this.notificacoes}) {
    _assinatura = canal.eventos.listen(_aoReceberEvento);
    notificacoes?.conversaNaTela = (id) => id == _naTela;
  }

  final Api api;
  final CanalDeEventos canal;
  final Notificacoes? notificacoes;
  late final StreamSubscription<EventoWs> _assinatura;

  List<Chamado> chamados = [];
  SorteioNaHome? sorteio;

  /// Cartão "Campanhas ativas" da home, alimentado pelo painel web.
  List<CampanhaDoApp> campanhas = [];
  bool carregando = false;
  String? erro;

  List<Chamado> get abertos =>
      chamados.where((c) => c.status != StatusChamado.fechado).toList();

  List<Chamado> get encerrados =>
      chamados.where((c) => c.status == StatusChamado.fechado).toList();

  int get naoLidas => chamados.fold(0, (soma, c) => soma + c.naoLidas);

  /// A versão mais recente de um chamado — o atendente pode ter encerrado a conversa
  /// que está na tela, e a tela precisa saber sem ser reaberta.
  Chamado? porId(String id) {
    for (final c in chamados) {
      if (c.id == id) return c;
    }
    return null;
  }

  /// Conversa que está na tela agora. Mensagem que chega nela já está sendo lida:
  /// contar como não lida acendia o selo da aba com o cliente olhando a resposta.
  String? _naTela;

  /// Mensagens já contadas (as mais recentes; `LinkedHashSet` mantém a ordem).
  final _vistas = <String>{};

  void entrouNaConversa(String id) {
    _naTela = id;
    notificacoes?.conversaAberta(id);
    final i = chamados.indexWhere((c) => c.id == id);
    if (i >= 0 && chamados[i].naoLidas > 0) {
      chamados[i] = chamados[i].copiarCom(naoLidas: 0);
      notifyListeners();
    }
  }

  void saiuDaConversa(String id) {
    if (_naTela == id) _naTela = null;
  }

  Future<void> carregar() async {
    carregando = true;
    notifyListeners();
    try {
      chamados = await api.chamados(limite: 50);
      // Em paralelo não: a segunda chamada reaproveita o token já renovado pela
      // primeira, em vez de as duas esbarrarem no 401 juntas.
      sorteio = await api.sorteioAtual();
      // Campanha é vitrine: se falhar, a home segue sem o cartão em vez de mostrar erro.
      campanhas = await api.campanhasAtivas().catchError((_) => <CampanhaDoApp>[]);
      erro = null;

      // Assina as conversas abertas mesmo sem elas estarem na tela. Sem isso, o
      // contador de não lidas da home só mudava depois de o cliente abrir o chat —
      // e "estado sempre visível" (§13.1) deixava de valer justo onde ele olha primeiro.
      for (final c in abertos) {
        canal.assinar(c.id);
      }
      // Encerrada não recebe mais nada; manter a sala só faria o console achar que o
      // cliente ainda está ali.
      for (final c in encerrados) {
        canal.desassinar(c.id);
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
    String? idempotencia,
  }) async {
    // A chave deve nascer com a TELA, não com o toque: quem passa a própria chave
    // repete a mesma em toda tentativa, e o servidor devolve o mesmo chamado em vez
    // de abrir dois quando a resposta se perde e o cliente toca de novo.
    final chave =
        idempotencia ?? 'abrir-${canal.valor}-${DateTime.now().microsecondsSinceEpoch}';

    final novo = await api.abrirChamado(
      canal: canal.valor,
      assunto: assunto,
      subtipo: subtipo,
      motivoCancelamento: motivoCancelamento,
      primeiraMensagem: primeiraMensagem,
      idempotencia: chave,
    );
    chamados = [novo, ...chamados.where((c) => c.id != novo.id)];
    this.canal.assinar(novo.id);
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
      // A mesma mensagem volta pelo socket quando o anexo dela é liberado (a URL só
      // existe depois da varredura). Contar de novo acenderia duas não lidas para uma.
      if (!_vistas.add(evento.mensagem.id)) return;
      if (_vistas.length > 500) _vistas.remove(_vistas.first);
      final c = chamados[i];
      final doCliente = evento.mensagem.remetente == Remetente.customer;
      final naTela = evento.chamadoId == _naTela;
      chamados[i] = c.copiarCom(
        naoLidas: doCliente || naTela ? c.naoLidas : c.naoLidas + 1,
        ultimaMensagem: evento.mensagem.texto ?? 'Anexo',
      );
      notifyListeners();
      if (!doCliente) {
        final nome = evento.mensagem.remetenteNome;
        notificacoes?.mensagemPeloSocket(
          chamadoId: evento.chamadoId,
          titulo: nome != null && nome.isNotEmpty ? '$nome · Atendimento UpDown' : 'Atendimento UpDown',
          texto: evento.mensagem.texto ?? 'Enviou um anexo. Toque para ver.',
        );
      }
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
