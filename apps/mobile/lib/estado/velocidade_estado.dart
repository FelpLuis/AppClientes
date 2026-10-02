import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../dados/medidor_de_velocidade.dart';

/// O último teste de velocidade, para a home mostrar sem medir de novo.
///
/// Fica só no aparelho: é a medida DESTE aparelho, nesta rede Wi-Fi. Não é dado que
/// o provedor precise guardar, e levá-lo ao servidor sem o cliente pedir seria coletar
/// mais do que o necessário.
class VelocidadeEstado extends ChangeNotifier {
  static const _chave = 'velocidade.ultimo';

  ResultadoDoTeste? ultimo;

  Future<void> carregar() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final bruto = prefs.getString(_chave);
      if (bruto == null) return;
      final j = jsonDecode(bruto) as Map<String, dynamic>;
      ultimo = ResultadoDoTeste(
        pingMs: j['ping'] as int,
        jitterMs: j['jitter'] as int,
        downloadMbps: (j['down'] as num).toDouble(),
        uploadMbps: (j['up'] as num).toDouble(),
        servidor: j['servidor'] as String,
        medidoEm: DateTime.parse(j['em'] as String),
        // Ausentes no que foi guardado antes da tela no formato do speedtest.net.
        latenciaDownloadMs: j['pingDown'] as int?,
        latenciaUploadMs: j['pingUp'] as int?,
        variasConexoes: j['varias'] as bool? ?? true,
      );
      notifyListeners();
    } catch (_) {
      // Preferência corrompida ou indisponível: a home só não mostra o último teste.
    }
  }

  Future<void> guardar(ResultadoDoTeste resultado) async {
    ultimo = resultado;
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        _chave,
        jsonEncode({
          'ping': resultado.pingMs,
          'jitter': resultado.jitterMs,
          'down': resultado.downloadMbps,
          'up': resultado.uploadMbps,
          'servidor': resultado.servidor,
          'em': resultado.medidoEm.toIso8601String(),
          'pingDown': resultado.latenciaDownloadMs,
          'pingUp': resultado.latenciaUploadMs,
          'varias': resultado.variasConexoes,
        }),
      );
    } catch (_) {
      // Sem armazenamento, o resultado vale enquanto o app estiver aberto.
    }
  }
}
