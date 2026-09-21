import 'package:flutter/foundation.dart';

import '../dados/api.dart';
import '../dados/armazenamento.dart';
import '../dados/contratos.g.dart';
import '../dados/erros.dart';
import '../dados/ws.dart';
import '../nucleo/documento.dart';

enum EstadoDaEntrada { inicial, pedindoCodigo, aguardandoCodigo, entrando, dentro }

/// Quem está usando o app, e o caminho até chegar lá.
///
/// O login é documento + OTP. O fluxo antigo (telefone + CPF) foi removido, não
/// desativado: telefone e CPF circulam em vazamento, então aquilo identificava o
/// cliente sem autenticar ninguém. Deixar os dois convivendo seria manter a porta
/// fraca aberta ao lado da porta nova.
class SessaoEstado extends ChangeNotifier {
  SessaoEstado({required this.api, required this.armazenamento, required this.canal}) {
    api.aoPerderSessao = _quandoAsessaoCai;
  }

  final Api api;
  final Armazenamento armazenamento;
  final CanalDeEventos canal;

  EstadoDaEntrada estado = EstadoDaEntrada.inicial;
  Sessao? sessao;
  String documentoEmUso = '';
  String? erro;
  String? avisoDeSessao;
  int segundosParaReenviar = 0;

  bool get autenticado => sessao != null;
  bool get ehEmpresa => sessao?.cliente.ehEmpresa ?? false;
  String get primeiroNome {
    final nome = sessao?.cliente.nome.trim() ?? '';
    if (nome.isEmpty) return '';
    // Para empresa, o nome inteiro é a razão social — cortar no primeiro espaço
    // transformaria "Padaria Barbosa LTDA" em "Padaria".
    return ehEmpresa ? nome : nome.split(RegExp(r'\s+')).first;
  }

  Future<void> iniciar() async {
    final restaurada = await api.restaurarSessao();
    if (restaurada != null) {
      sessao = restaurada;
      estado = EstadoDaEntrada.dentro;
      canal.conectar(restaurada.accessToken);
    }
    notifyListeners();
  }

  Future<bool> pedirCodigo(String documentoDigitado) async {
    final documento = Documento.apenasDigitos(documentoDigitado);
    if (!Documento.valido(documento)) {
      erro = 'Confira o número: faltou algum dígito ou ele não é válido.';
      notifyListeners();
      return false;
    }

    erro = null;
    estado = EstadoDaEntrada.pedindoCodigo;
    notifyListeners();

    try {
      final aparelho = await armazenamento.impressaoDoAparelho();
      await api.pedirCodigo(documento: documento, aparelho: aparelho);
      documentoEmUso = documento;
      estado = EstadoDaEntrada.aguardandoCodigo;
      _iniciarContagem();
      notifyListeners();
      return true;
    } on ErroDaApi catch (e) {
      // A API responde igual para documento que existe e que não existe, de propósito
      // — então o app também não pode dizer "não encontramos esse documento" aqui.
      // Só erro de verdade (rede, limite) chega neste ponto.
      erro = e.mensagem;
      estado = EstadoDaEntrada.inicial;
      notifyListeners();
      return false;
    }
  }

  void _iniciarContagem() {
    segundosParaReenviar = 60;
    Future.doWhile(() async {
      await Future<void>.delayed(const Duration(seconds: 1));
      if (segundosParaReenviar <= 0) return false;
      segundosParaReenviar--;
      notifyListeners();
      return segundosParaReenviar > 0;
    });
  }

  Future<bool> confirmarCodigo(String codigo, {required String plataforma}) async {
    erro = null;
    estado = EstadoDaEntrada.entrando;
    notifyListeners();

    try {
      final aparelho = await armazenamento.impressaoDoAparelho();
      sessao = await api.entrar(
        documento: documentoEmUso,
        codigo: codigo,
        aparelho: aparelho,
        plataforma: plataforma,
      );
      estado = EstadoDaEntrada.dentro;
      canal.conectar(sessao!.accessToken);
      notifyListeners();
      return true;
    } on ErroDaApi catch (e) {
      erro = e.mensagem;
      estado = EstadoDaEntrada.aguardandoCodigo;
      notifyListeners();
      return false;
    }
  }

  Future<void> sair() async {
    canal.encerrar();
    await api.sair();
    sessao = null;
    estado = EstadoDaEntrada.inicial;
    documentoEmUso = '';
    notifyListeners();
  }

  /// A API avisa quando a sessão morre — inclusive no caso de reuso de token
  /// detectado, em que o servidor derrubou todas as sessões do aparelho.
  void _quandoAsessaoCai() {
    canal.encerrar();
    sessao = null;
    estado = EstadoDaEntrada.inicial;
    avisoDeSessao =
        'Sua sessão foi encerrada por segurança. Entre novamente para continuar.';
    notifyListeners();
  }

  void limparAviso() {
    avisoDeSessao = null;
    erro = null;
    notifyListeners();
  }

  void voltarParaDocumento() {
    estado = EstadoDaEntrada.inicial;
    erro = null;
    notifyListeners();
  }
}
