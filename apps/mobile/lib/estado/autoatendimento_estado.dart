import 'dart:async';

import 'package:flutter/foundation.dart';

import '../dados/api.dart';
import '../dados/contratos.g.dart';
import '../dados/erros.dart';

/// O autoatendimento: contrato, aparelho e saldo de liberações.
///
/// Este é o estado da tese que sustenta o investimento — "o cliente resolve sozinho".
/// A API da sessão 4 já fazia tudo isto; o que faltava era o cliente ter onde tocar.
///
/// Três decisões que valem explicar:
///
///  1. **A ação é acompanhada por consulta, não por WebSocket.** O worker só empurra
///     evento quando a ação está amarrada a um chamado, e reiniciar o aparelho não
///     exige chamado nenhum. Consultar `GET /devices/:id/actions` a cada 2 s cobre os
///     dois casos com um código só; a mensagem no chat continua vindo pelo socket.
///
///  2. **A chave de idempotência vive enquanto a tentativa não conclui.** Se a rede
///     cair entre o pedido e a resposta, o app repete com a MESMA chave e o servidor
///     devolve a ação que já existe, em vez de derrubar a internet do cliente de novo.
///
///  3. **A senha do Wi-Fi atravessa este objeto sem parar nele** (invariante 2): ela é
///     parâmetro de método, nunca campo. Guardá-la "só para reenviar" seria persistir
///     senha no aparelho do cliente.
class AutoatendimentoEstado extends ChangeNotifier {
  AutoatendimentoEstado({required this.api});

  final Api api;

  ContratoDoCliente? contrato;
  StatusDoAparelho? aparelho;
  SaldoDeLiberacao? saldo;

  /// A ação em curso, enquanto ela não termina. É o que a tela mostra como progresso.
  AcaoNoAparelho? emAndamento;

  /// O chamado a que [emAndamento] foi amarrada, quando houve um.
  ///
  /// Vem daqui e não de "existe chamado aberto agora": o resultado vira mensagem na
  /// conversa apenas quando a ação foi pedida com o chamado junto. Quem pediu antes
  /// de abrir a conversa não pode ler na tela que o registro foi para lá — não foi.
  /// Fica nulo para ação retomada do servidor, porque `device_actions` não guarda o
  /// chamado: ele existe só no payload do outbox.
  String? chamadoDaAcao;

  bool carregando = false;

  /// Erro do carregamento da tela inteira.
  String? erro;

  /// Erro específico do aparelho — o adaptador falha de propósito em 10% das
  /// consultas. O resto da tela continua útil quando só isto falha.
  String? erroDoAparelho;

  Timer? _acompanhamento;
  final Map<String, String> _chaves = {};

  bool get temContrato => contrato != null;

  /// Outra ação no mesmo aparelho é bloqueada enquanto esta não termina: duas tarefas
  /// ao mesmo tempo é pedir para a segunda pegar o aparelho reiniciando.
  bool get ocupado =>
      emAndamento != null &&
      (emAndamento!.status == StatusDaAcao.queued ||
          emAndamento!.status == StatusDaAcao.running);

  Future<void> carregar() async {
    carregando = true;
    erro = null;
    notifyListeners();

    final anterior = contrato?.id;

    try {
      final contratos = await api.contratos();
      if (contratos.isEmpty) {
        contrato = null;
        erro = 'Não encontramos nenhum contrato na sua conta. '
            'Fale com a gente pelo suporte que resolvemos.';
        carregando = false;
        notifyListeners();
        return;
      }
      // Mais de um contrato é raro e a tela não escolhe sozinha entre dois ativos:
      // pega o primeiro ativo, que é o que o cliente quer mexer em quase todo caso.
      contrato = contratos.firstWhere(
        (c) => c.status == StatusContrato.ativo,
        orElse: () => contratos.first,
      );

      // Contrato diferente significa outra pessoa nesta tela — aparelho
      // compartilhado, ou a sessão anterior caiu e outro assinante entrou. O aviso
      // da ação anterior não pode sobreviver a essa troca. Numa recarga do mesmo
      // contrato ele fica, que é o que o cliente espera ao puxar a lista.
      if (anterior != null && anterior != contrato!.id) {
        _acompanhamento?.cancel();
        emAndamento = null;
        chamadoDaAcao = null;
        aparelho = null;
        saldo = null;
      }
    } on ErroDaApi catch (e) {
      erro = e.mensagem;
      carregando = false;
      notifyListeners();
      return;
    }

    carregando = false;
    notifyListeners();

    // Em sequência e não em paralelo: as três reaproveitam o token renovado pela
    // primeira, em vez de esbarrarem no 401 juntas.
    await recarregarAparelho();
    await recarregarSaldo();
    await _recarregarAcoes();
  }

  Future<void> recarregarAparelho() async {
    final id = contrato?.id;
    if (id == null) return;
    try {
      aparelho = await api.statusDoAparelho(id);
      erroDoAparelho = null;
    } on ErroDaApi catch (e) {
      // 503 aqui é o disjuntor ou o aparelho fora de alcance — informação, não
      // defeito. A tela diz isso e oferece tentar de novo.
      aparelho = null;
      erroDoAparelho = e.mensagem;
    } catch (_) {
      // Resposta que não bate com o contrato (API de outra versão). Sem este
      // catch a tela ficava em "verificando" para sempre.
      aparelho = null;
      erroDoAparelho = 'Não deu para consultar o aparelho agora.';
    }
    notifyListeners();
  }

  Future<void> recarregarSaldo() async {
    final id = contrato?.id;
    if (id == null) return;
    try {
      saldo = await api.saldoDeLiberacao(id);
    } on ErroDaApi {
      // O saldo é informação de apoio: sem ele a tela esconde o cartão de liberação
      // em vez de mostrar número errado.
      saldo = null;
    }
    notifyListeners();
  }

  Future<void> _recarregarAcoes() async {
    final id = contrato?.id;
    if (id == null) return;
    try {
      final acoes = await api.acoesNoAparelho(id);
      // A ação mais recente ainda em curso: o cliente pode ter fechado o app no meio
      // de um reboot e voltado — o progresso tem que estar lá quando ele volta.
      emAndamento = acoes
          .where((a) =>
              a.status == StatusDaAcao.queued || a.status == StatusDaAcao.running)
          .firstOrNull;
      chamadoDaAcao = null;
      if (emAndamento != null) _acompanhar();
      notifyListeners();
    } on ErroDaApi {
      // Sem o histórico a tela ainda funciona; não vale travar por causa disto.
    }
  }

  Future<AcaoNoAparelho> reiniciar({String? chamadoId}) async {
    final id = contrato!.id;
    final chave = _chave('reboot');
    try {
      final acao =
          await api.reiniciarAparelho(id, chamadoId: chamadoId, idempotencia: chave);
      _consumir('reboot', chave);
      emAndamento = acao;
      chamadoDaAcao = chamadoId;
      notifyListeners();
      _acompanhar();
      return acao;
    } on ErroDaApi catch (e) {
      _consumirSeChegouAoServidor('reboot', chave, e);
      rethrow;
    }
  }

  /// Nome e senha atuais. Devolvidos a quem pediu, **nunca** guardados aqui: a
  /// senha lida não pode sobreviver à folha que a mostrou (invariante 2).
  Future<WifiAtual> lerWifi() => api.wifiAtual(contrato!.id);

  /// [novaSenha] entra por parâmetro e sai deste método — não vira campo.
  Future<AcaoNoAparelho> configurarWifi({
    String? novaSenha,
    String? novoSsid24,
    String? novoSsid5,
    String? chamadoId,
  }) async {
    final id = contrato!.id;
    final chave = _chave('wifi');
    try {
      final acao = await api.configurarWifi(
        id,
        novaSenha: novaSenha,
        novoSsid24: novoSsid24,
        novoSsid5: novoSsid5,
        chamadoId: chamadoId,
        idempotencia: chave,
      );
      _consumir('wifi', chave);
      emAndamento = acao;
      chamadoDaAcao = chamadoId;
      notifyListeners();
      _acompanhar();
      return acao;
    } on ErroDaApi catch (e) {
      _consumirSeChegouAoServidor('wifi', chave, e);
      rethrow;
    }
  }

  Future<LiberacaoConcedida> pedirLiberacao({String? chamadoId}) async {
    final id = contrato!.id;
    final chave = _chave('liberacao');
    try {
      final concedida =
          await api.pedirLiberacao(id, chamadoId: chamadoId, idempotencia: chave);
      _consumir('liberacao', chave);
      await recarregarSaldo();
      return concedida;
    } on ErroDaApi catch (e) {
      _consumirSeChegouAoServidor('liberacao', chave, e);
      // A recusa também muda o que a tela mostra: pode ter virado "já está liberado".
      await recarregarSaldo();
      rethrow;
    }
  }

  /// Consulta o andamento até a ação terminar.
  ///
  /// O teto de 3 minutos existe porque um aparelho que não responde deixa a ação em
  /// `running` no banco até o worker desistir; sem o teto, o app consultaria para
  /// sempre com a tela aberta.
  void _acompanhar() {
    _acompanhamento?.cancel();
    final id = contrato?.id;
    if (id == null) return;
    final comecou = DateTime.now();

    _acompanhamento = Timer.periodic(const Duration(seconds: 2), (t) async {
      if (DateTime.now().difference(comecou) > const Duration(minutes: 3)) {
        t.cancel();
        return;
      }

      final alvo = emAndamento;
      if (alvo == null) {
        t.cancel();
        return;
      }

      try {
        final acoes = await api.acoesNoAparelho(id);
        final atual = acoes.where((a) => a.id == alvo.id).firstOrNull;
        if (atual == null) return;

        emAndamento = atual;
        notifyListeners();

        if (atual.status != StatusDaAcao.queued && atual.status != StatusDaAcao.running) {
          t.cancel();
          // O aparelho acabou de voltar (ou não): a tela precisa mostrar o estado de
          // agora, não o de antes do reinício.
          await recarregarAparelho();
        }
      } on ErroDaApi {
        // Uma consulta perdida não interrompe o acompanhamento: a próxima tenta de novo.
      }
    });
  }

  /// A ação terminada sai da tela quando o cliente fecha o aviso.
  void limparAcao() {
    _acompanhamento?.cancel();
    emAndamento = null;
    chamadoDaAcao = null;
    notifyListeners();
  }

  String _chave(String acao) => _chaves.putIfAbsent(
        acao,
        () => '$acao-${DateTime.now().microsecondsSinceEpoch}',
      );

  void _consumir(String acao, String chave) {
    if (_chaves[acao] == chave) _chaves.remove(acao);
  }

  /// Erro vindo do servidor significa que o pedido chegou e foi recusado — a próxima
  /// tentativa é um pedido novo, com chave nova. Só a falha de rede preserva a chave,
  /// porque aí não dá para saber se o servidor chegou a executar.
  void _consumirSeChegouAoServidor(String acao, String chave, ErroDaApi erro) {
    if (!erro.semRede) _consumir(acao, chave);
  }

  /// Chamado quando o cliente sai da conta: quem entrar depois não pode ver o
  /// contrato do anterior.
  void esquecer() {
    _acompanhamento?.cancel();
    contrato = null;
    aparelho = null;
    saldo = null;
    emAndamento = null;
    chamadoDaAcao = null;
    erro = null;
    erroDoAparelho = null;
    _chaves.clear();
    notifyListeners();
  }

  @override
  void dispose() {
    _acompanhamento?.cancel();
    super.dispose();
  }
}
