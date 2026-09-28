import 'dart:async';
import 'dart:math';
import 'dart:typed_data';

import 'api.dart';

enum FaseDoTeste { ping, download, upload, concluido }

class ProgressoDoTeste {
  const ProgressoDoTeste({
    required this.fase,
    this.fracao = 0,
    this.mbpsAgora = 0,
    this.pingMs,
    this.downloadMbps,
  });

  final FaseDoTeste fase;

  /// Quanto da fase atual já passou, de 0 a 1.
  final double fracao;
  final double mbpsAgora;
  final int? pingMs;
  final double? downloadMbps;
}

class ResultadoDoTeste {
  const ResultadoDoTeste({
    required this.pingMs,
    required this.jitterMs,
    required this.downloadMbps,
    required this.uploadMbps,
    required this.servidor,
    required this.medidoEm,
  });

  final int pingMs;
  final int jitterMs;
  final double downloadMbps;
  final double uploadMbps;
  final String servidor;
  final DateTime medidoEm;
}

/// Teste de velocidade contra o servidor da UpDown.
///
/// Três escolhas que decidem se o número é honesto:
///
///  1. **Vários pedidos em paralelo.** Uma conexão TCP sozinha raramente enche um
///     link de 500 Mega; o cliente veria metade do que tem e abriria chamado à toa.
///  2. **O primeiro segundo é descartado.** É a partida lenta do TCP, não a velocidade
///     da linha. Contá-lo puxa a média para baixo em todo teste.
///  3. **O tamanho do pedido se ajusta.** Pedido pequeno numa linha rápida mede mais o
///     ida-e-volta do que a banda; pedido grande numa linha lenta deixa o teste
///     pendurado. Mira-se ~0,5 s por pedido.
class MedidorDeVelocidade {
  MedidorDeVelocidade(
    this.api, {
    this.duracaoDownload = const Duration(seconds: 8),
    this.duracaoUpload = const Duration(seconds: 7),
    this.aquecimento = const Duration(seconds: 1),
    this.amostrasDePing = 6,
  });

  final Api api;
  final Duration duracaoDownload;
  final Duration duracaoUpload;
  final Duration aquecimento;
  final int amostrasDePing;

  static const _paralelosDownload = 4;
  static const _paralelosUpload = 3;
  static const _menorPedido = 64 * 1024;

  bool _cancelado = false;
  bool get cancelado => _cancelado;

  /// Para o teste. Os pedidos em voo terminam, mas nenhum novo começa.
  void cancelar() => _cancelado = true;

  Future<ResultadoDoTeste?> medir(void Function(ProgressoDoTeste) aoProgredir) async {
    // O primeiro ping também renova o token, se for preciso: os pedidos brutos do
    // download não passam pela renovação.
    aoProgredir(const ProgressoDoTeste(fase: FaseDoTeste.ping));
    final servidor = await api.pingDeVelocidade();
    final amostras = <int>[];
    for (var i = 0; i < amostrasDePing && !_cancelado; i++) {
      final relogio = Stopwatch()..start();
      await api.pingDeVelocidade();
      amostras.add(relogio.elapsedMilliseconds);
      aoProgredir(ProgressoDoTeste(
        fase: FaseDoTeste.ping,
        fracao: (i + 1) / amostrasDePing,
        pingMs: _mediana(amostras),
      ));
    }
    if (_cancelado) return null;
    final ping = _mediana(amostras);
    final jitter = _jitter(amostras);

    final download = await _fase(
      duracao: duracaoDownload,
      paralelos: _paralelosDownload,
      inicial: 512 * 1024,
      maximo: servidor.maximoDownloadBytes,
      pedido: (tamanho, contar) => api.baixarParaMedir(tamanho, contar),
      aoProgredir: (mbps, fracao) => aoProgredir(ProgressoDoTeste(
        fase: FaseDoTeste.download,
        fracao: fracao,
        mbpsAgora: mbps,
        pingMs: ping,
      )),
    );
    if (_cancelado) return null;

    // Um bloco aleatório só, fatiado: sem aleatório, um proxy que comprime mostraria
    // um upload que a linha não tem.
    final maiorUpload = min(servidor.maximoUploadBytes, 8 * 1024 * 1024);
    final dados = _aleatorio(maiorUpload);
    final upload = await _fase(
      duracao: duracaoUpload,
      paralelos: _paralelosUpload,
      inicial: 256 * 1024,
      maximo: maiorUpload,
      pedido: (tamanho, contar) async {
        final enviados = await api.enviarParaMedir(Uint8List.sublistView(dados, 0, tamanho));
        contar(enviados);
        return enviados;
      },
      aoProgredir: (mbps, fracao) => aoProgredir(ProgressoDoTeste(
        fase: FaseDoTeste.upload,
        fracao: fracao,
        mbpsAgora: mbps,
        pingMs: ping,
        downloadMbps: download,
      )),
    );
    if (_cancelado) return null;

    final resultado = ResultadoDoTeste(
      pingMs: ping,
      jitterMs: jitter,
      downloadMbps: download,
      uploadMbps: upload,
      servidor: servidor.servidor,
      medidoEm: DateTime.now(),
    );
    aoProgredir(ProgressoDoTeste(
      fase: FaseDoTeste.concluido,
      fracao: 1,
      pingMs: ping,
      downloadMbps: download,
      mbpsAgora: upload,
    ));
    return resultado;
  }

  Future<double> _fase({
    required Duration duracao,
    required int paralelos,
    required int inicial,
    required int maximo,
    required Future<int> Function(int tamanho, void Function(int) contar) pedido,
    required void Function(double mbps, double fracao) aoProgredir,
  }) async {
    final relogio = Stopwatch()..start();
    var bytes = 0;
    int? bytesNoAquecimento;
    Duration? fimDoAquecimento;

    double mbps() {
      final agora = relogio.elapsed;
      final inicio = fimDoAquecimento;
      // Bits por microssegundo é, por coincidência feliz, megabits por segundo.
      if (inicio == null || agora - inicio < const Duration(milliseconds: 300)) {
        return agora.inMicroseconds == 0 ? 0 : bytes * 8 / agora.inMicroseconds;
      }
      return (bytes - bytesNoAquecimento!) * 8 / (agora - inicio).inMicroseconds;
    }

    var ultimoAviso = Duration.zero;
    void contar(int n) {
      bytes += n;
      final agora = relogio.elapsed;
      if (fimDoAquecimento == null && agora >= aquecimento) {
        fimDoAquecimento = agora;
        bytesNoAquecimento = bytes;
      }
      // Um aviso a cada 100 ms basta para o ponteiro andar liso; um por pedaço de
      // 16 KB redesenharia a tela milhares de vezes.
      if (agora - ultimoAviso >= const Duration(milliseconds: 100)) {
        ultimoAviso = agora;
        aoProgredir(mbps(), min(1, agora.inMicroseconds / duracao.inMicroseconds));
      }
    }

    Future<void> trabalhador() async {
      var tamanho = inicial;
      while (!_cancelado && relogio.elapsed < duracao) {
        final tempo = Stopwatch()..start();
        await pedido(tamanho, contar);
        final ms = tempo.elapsedMilliseconds;
        if (ms < 250) {
          tamanho = min(tamanho * 2, maximo);
        } else if (ms > 1500) {
          tamanho = max(tamanho ~/ 2, _menorPedido);
        }
      }
    }

    await Future.wait(List.generate(paralelos, (_) => trabalhador()));
    final resultado = mbps();
    aoProgredir(resultado, 1);
    return resultado;
  }

  static int _mediana(List<int> amostras) {
    if (amostras.isEmpty) return 0;
    final ordenadas = [...amostras]..sort();
    return ordenadas[ordenadas.length ~/ 2];
  }

  /// Variação média entre pings seguidos — é o que faz a chamada de vídeo engasgar
  /// mesmo com velocidade boa.
  static int _jitter(List<int> amostras) {
    if (amostras.length < 2) return 0;
    var soma = 0;
    for (var i = 1; i < amostras.length; i++) {
      soma += (amostras[i] - amostras[i - 1]).abs();
    }
    return (soma / (amostras.length - 1)).round();
  }

  static Uint8List _aleatorio(int tamanho) {
    final sorteio = Random();
    final dados = Uint8List(tamanho);
    // 4 bytes por sorteio: 8 MB viram 2 milhões de chamadas em vez de 8 milhões.
    final palavras = Uint32List.view(dados.buffer);
    for (var i = 0; i < palavras.length; i++) {
      // Literal e não `1 << 32`: no alvo web o deslocamento é de 32 bits e daria zero.
      palavras[i] = sorteio.nextInt(0x100000000);
    }
    return dados;
  }
}
