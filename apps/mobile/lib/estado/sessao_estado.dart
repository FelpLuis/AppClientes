import 'dart:async';

import 'package:flutter/foundation.dart';

import '../dados/api.dart';
import '../dados/armazenamento.dart';
import '../dados/contratos.g.dart';
import '../dados/erros.dart';
import '../dados/notificacoes.dart';
import '../dados/ws.dart';
import '../nucleo/ambiente.dart';
import '../nucleo/documento.dart';

enum EstadoDaEntrada { inicial, entrando, dentro }

/// Quem está usando o app, e o caminho até chegar lá.
///
/// O login é o **mesmo da Central do Assinante**: documento e senha, os dois vindos
/// do cadastro do IXC. Quem já entra na central entra aqui sem decorar nada novo, e
/// o provedor não passa a ter uma segunda base de senha para manter.
///
/// O OTP por e-mail saiu da tela: ele autenticava por posse do e-mail cadastrado, e
/// o cadastro de e-mail no IXC nem sempre está em dia — cliente com e-mail velho
/// ficava de fora do app. A rota `/auth/otp` continua na API e é o caminho natural
/// para o "esqueci minha senha" quando ele existir.
class SessaoEstado extends ChangeNotifier {
  SessaoEstado({
    required this.api,
    required this.armazenamento,
    required this.canal,
    this.notificacoes,
  }) {
    api.aoPerderSessao = _quandoAsessaoCai;
  }

  final Api api;
  final Armazenamento armazenamento;
  final CanalDeEventos canal;

  /// Opcional para os testes de widget, que não têm os plugins nativos.
  final Notificacoes? notificacoes;

  /// Aviso no celular vale só com sessão: quem está dentro recebe a resposta do
  /// atendimento com o app fechado. Não espera — falha aqui não trava a entrada.
  void _ligarAvisos() => unawaited(notificacoes?.ativar(api.registrarPush));

  EstadoDaEntrada estado = EstadoDaEntrada.inicial;
  Sessao? sessao;
  String documentoEmUso = '';
  String? erro;
  String? avisoDeSessao;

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
      _ligarAvisos();
    }
    notifyListeners();
  }

  /// Entra com a credencial da Central do Assinante.
  ///
  /// A senha é **parâmetro**, nunca campo de estado: ela chega da folha de login,
  /// viaja no corpo e some com o frame. A mesma regra da senha do Wi-Fi na tela de
  /// autoatendimento — guardar "só para tentar de novo" é persistir senha no
  /// aparelho do cliente.
  Future<bool> entrar(
    String documentoDigitado,
    String senha, {
    required String plataforma,
  }) async {
    final documento = Documento.apenasDigitos(documentoDigitado);
    if (!Documento.valido(documento)) {
      erro = 'Confira o número: faltou algum dígito ou ele não é válido.';
      notifyListeners();
      return false;
    }
    if (senha.isEmpty) {
      erro = 'Informe a senha da Central do Assinante.';
      notifyListeners();
      return false;
    }

    erro = null;
    estado = EstadoDaEntrada.entrando;
    notifyListeners();

    try {
      final aparelho = await armazenamento.impressaoDoAparelho();
      sessao = await api.entrarComSenha(
        documento: documento,
        senha: senha,
        aparelho: aparelho,
        plataforma: plataforma,
      );
      documentoEmUso = documento;
      estado = EstadoDaEntrada.dentro;
      canal.conectar(sessao!.accessToken);
      _ligarAvisos();
      notifyListeners();
      return true;
    } on ErroDaApi catch (e) {
      // A API não distingue documento inexistente de senha errada, de propósito.
      // O app repete a frase dela em vez de inventar uma mais específica.
      erro = Ambiente.diagnostico && e.detalhe != null
          ? '${e.mensagem}\n\n[diagnóstico] ${e.detalhe}'
          : e.mensagem;
      estado = EstadoDaEntrada.inicial;
      notifyListeners();
      return false;
    } catch (e) {
      // O cofre do Android também falha (aparelho sem tela de bloqueio, Keystore
      // corrompido). Sem este ramo a tela ficava girando para sempre: o estado
      // nunca voltava de `entrando` e o cliente não tinha o que fazer.
      erro = Ambiente.diagnostico
          ? 'Não foi possível entrar agora. Tente de novo.\n\n[diagnóstico] $e'
          : 'Não foi possível entrar agora. Tente de novo.';
      estado = EstadoDaEntrada.inicial;
      notifyListeners();
      return false;
    }
  }

  Future<void> sair() async {
    canal.encerrar();
    await notificacoes?.desativar();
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
    unawaited(notificacoes?.desativar());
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
}
