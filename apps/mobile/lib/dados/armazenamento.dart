import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Onde a sessão do assinante fica guardada.
///
/// Interface, e não classe única, porque o `flutter_secure_storage` conversa com o
/// Keystore do Android por canal de plataforma — e canal de plataforma não existe em
/// teste de widget, onde a chamada simplesmente nunca responde.
abstract interface class Armazenamento {
  Future<Map<String, dynamic>?> lerSessao();
  Future<void> salvarSessao(Map<String, dynamic> sessao);
  Future<void> limparSessao();

  /// Identificador estável do aparelho, criado na primeira abertura.
  ///
  /// Não é o IMEI nem nada que identifique o aparelho de verdade: é um número
  /// aleatório que só serve para o servidor reconhecer "é a mesma instalação".
  /// É ele que sustenta o antifraude do sorteio — um bilhete por contrato, não por
  /// reinstalação.
  Future<String> impressaoDoAparelho();
}

/// Cofre do sistema: Keystore no Android, Keychain no iOS.
///
/// O refresh token vale 30 dias. Em `SharedPreferences`, qualquer backup do aparelho
/// levaria junto a sessão do assinante.
class ArmazenamentoSeguro implements Armazenamento {
  ArmazenamentoSeguro({FlutterSecureStorage? cofre})
      : _cofre = cofre ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
            );

  final FlutterSecureStorage _cofre;

  static const _chaveSessao = 'sessao';
  static const _chaveAparelho = 'impressao_do_aparelho';

  @override
  Future<Map<String, dynamic>?> lerSessao() async {
    final bruto = await _cofre.read(key: _chaveSessao);
    if (bruto == null) return null;
    try {
      return jsonDecode(bruto) as Map<String, dynamic>;
    } catch (_) {
      // Guardado por uma versão antiga com outro formato: melhor pedir login de novo
      // do que engasgar na abertura do app.
      await _cofre.delete(key: _chaveSessao);
      return null;
    }
  }

  @override
  Future<void> salvarSessao(Map<String, dynamic> sessao) =>
      _cofre.write(key: _chaveSessao, value: jsonEncode(sessao));

  @override
  Future<void> limparSessao() => _cofre.delete(key: _chaveSessao);

  @override
  Future<String> impressaoDoAparelho() async {
    final existente = await _cofre.read(key: _chaveAparelho);
    if (existente != null && existente.length >= 8) return existente;

    final nova = 'aparelho-${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}'
        '-${(DateTime.now().hashCode & 0xffffff).toRadixString(36)}';
    await _cofre.write(key: _chaveAparelho, value: nova);
    return nova;
  }
}

/// Só para teste: guarda na memória do processo e some ao fechar.
class ArmazenamentoEmMemoria implements Armazenamento {
  Map<String, dynamic>? _sessao;
  String? _aparelho;

  @override
  Future<Map<String, dynamic>?> lerSessao() async => _sessao;

  @override
  Future<void> salvarSessao(Map<String, dynamic> sessao) async => _sessao = sessao;

  @override
  Future<void> limparSessao() async => _sessao = null;

  @override
  Future<String> impressaoDoAparelho() async => _aparelho ??= 'aparelho-de-teste-0001';
}
