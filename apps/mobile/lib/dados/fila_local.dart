import 'dart:convert';
import 'dart:typed_data';

import 'package:shared_preferences/shared_preferences.dart';

/// Mensagem que o cliente escreveu e ainda não chegou ao servidor.
class MensagemPendente {
  MensagemPendente({
    required this.idNoApp,
    required this.chamadoId,
    required this.criadaEm,
    this.texto,
    this.anexoBytes,
    this.anexoMime,
    this.duracaoSegundos,
    this.tentativas = 0,
    this.ultimoErro,
  });

  final String idNoApp;
  final String chamadoId;
  final DateTime criadaEm;
  final String? texto;

  /// O arquivo vai junto, e não só o caminho: o cliente pode apagar a foto da
  /// galeria, ou o sistema limpar o cache, antes de a rede voltar. "O cliente nunca
  /// perde o áudio que gravou" (§13.1) só é verdade se os bytes estiverem guardados.
  final Uint8List? anexoBytes;
  final String? anexoMime;
  final int? duracaoSegundos;

  final int tentativas;
  final String? ultimoErro;

  bool get temAnexo => anexoBytes != null && anexoMime != null;

  MensagemPendente comFalha(String erro) => MensagemPendente(
        idNoApp: idNoApp,
        chamadoId: chamadoId,
        criadaEm: criadaEm,
        texto: texto,
        anexoBytes: anexoBytes,
        anexoMime: anexoMime,
        duracaoSegundos: duracaoSegundos,
        tentativas: tentativas + 1,
        ultimoErro: erro,
      );

  Map<String, dynamic> paraJson() => {
        'idNoApp': idNoApp,
        'chamadoId': chamadoId,
        'criadaEm': criadaEm.toIso8601String(),
        'texto': texto,
        'anexo': anexoBytes == null ? null : base64Encode(anexoBytes!),
        'anexoMime': anexoMime,
        'duracaoSegundos': duracaoSegundos,
        'tentativas': tentativas,
        'ultimoErro': ultimoErro,
      };

  factory MensagemPendente.deJson(Map<String, dynamic> j) => MensagemPendente(
        idNoApp: j['idNoApp'] as String,
        chamadoId: j['chamadoId'] as String,
        criadaEm: DateTime.parse(j['criadaEm'] as String),
        texto: j['texto'] as String?,
        anexoBytes: j['anexo'] == null ? null : base64Decode(j['anexo'] as String),
        anexoMime: j['anexoMime'] as String?,
        duracaoSegundos: j['duracaoSegundos'] as int?,
        tentativas: j['tentativas'] as int? ?? 0,
        ultimoErro: j['ultimoErro'] as String?,
      );
}

/// Fila local das mensagens que ainda não subiram.
///
/// Guardada em `SharedPreferences`, e não em Drift ou Isar: a fila tem unidades de
/// itens, não milhares, e não precisa de consulta nem de índice. Um banco embarcado
/// aqui traria geração de código e dependência nativa para ganhar nada — e
/// dependência nativa é justamente o que quebra o `flutter run -d chrome`.
///
/// A ordem de inserção é a ordem de envio: a conversa do cliente não pode chegar
/// embaralhada quando a rede voltar.
class FilaLocal {
  static const _chave = 'fila_de_mensagens';

  Future<List<MensagemPendente>> listar() async {
    final prefs = await SharedPreferences.getInstance();
    final bruto = prefs.getStringList(_chave) ?? const [];
    final itens = <MensagemPendente>[];
    for (final linha in bruto) {
      try {
        itens.add(MensagemPendente.deJson(jsonDecode(linha) as Map<String, dynamic>));
      } catch (_) {
        // Item corrompido não pode travar a fila inteira: descartamos só ele.
      }
    }
    return itens;
  }

  Future<void> _gravar(List<MensagemPendente> itens) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_chave, itens.map((m) => jsonEncode(m.paraJson())).toList());
  }

  Future<void> enfileirar(MensagemPendente m) async {
    final atuais = await listar();
    atuais.add(m);
    await _gravar(atuais);
  }

  Future<void> remover(String idNoApp) async {
    final atuais = await listar();
    atuais.removeWhere((m) => m.idNoApp == idNoApp);
    await _gravar(atuais);
  }

  Future<void> atualizar(MensagemPendente m) async {
    final atuais = await listar();
    final i = atuais.indexWhere((x) => x.idNoApp == m.idNoApp);
    if (i < 0) return;
    atuais[i] = m;
    await _gravar(atuais);
  }

  Future<List<MensagemPendente>> doChamado(String chamadoId) async =>
      (await listar()).where((m) => m.chamadoId == chamadoId).toList();
}
