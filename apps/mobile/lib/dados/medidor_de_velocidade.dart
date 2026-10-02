import 'dart:async';
import 'dart:math';
import 'dart:typed_data';

import 'package:web_socket_channel/web_socket_channel.dart';

import '../nucleo/ambiente.dart';
import 'erros.dart';

enum FaseDoTeste { ping, download, upload, concluido }

class ProgressoDoTeste {
  const ProgressoDoTeste({
    required this.fase,
    this.fracao = 0,
    this.mbpsAgora = 0,
    this.pingMs,
    this.jitterMs,
    this.downloadMbps,
    this.latenciaDownloadMs,
    this.latenciaUploadMs,
    this.serieDownload = const [],
    this.serieUpload = const [],
  });

  final FaseDoTeste fase;

  /// Quanto da fase atual já passou, de 0 a 1.
  final double fracao;
  final double mbpsAgora;
  final int? pingMs;
  final int? jitterMs;
  final double? downloadMbps;

  /// Tempo de resposta com a linha cheia — o que faz o jogo travar enquanto alguém
  /// baixa um arquivo. Ainda `null` enquanto a fase não juntou amostras.
  final int? latenciaDownloadMs;
  final int? latenciaUploadMs;

  /// A velocidade a cada 100 ms, para o gráfico da tela.
  final List<double> serieDownload;
  final List<double> serieUpload;
}

class ResultadoDoTeste {
  const ResultadoDoTeste({
    required this.pingMs,
    required this.jitterMs,
    required this.downloadMbps,
    required this.uploadMbps,
    required this.servidor,
    required this.medidoEm,
    this.latenciaDownloadMs,
    this.latenciaUploadMs,
    this.ip,
    this.variasConexoes = true,
    this.serieDownload = const [],
    this.serieUpload = const [],
  });

  final int pingMs;
  final int jitterMs;
  final double downloadMbps;
  final double uploadMbps;
  final String servidor;
  final DateTime medidoEm;
  final int? latenciaDownloadMs;
  final int? latenciaUploadMs;

  /// O IP com que o celular chegou ao servidor do teste (`GETIP`).
  final String? ip;
  final bool variasConexoes;
  final List<double> serieDownload;
  final List<double> serieUpload;
}

/// Uma conexão com o servidor do teste. O protocolo do Speedtest é pergunta e
/// resposta, um comando por vez em cada conexão.
abstract class CanalDeMedida {
  /// Manda [comando] (texto ou bytes) e devolve a mensagem seguinte do servidor.
  Future<Object> pedir(Object comando);

  void fechar();
}

typedef AbrirCanalDeMedida = Future<CanalDeMedida> Function(Uri servidor);

/// Teste de velocidade contra o servidor Speedtest (Ookla) da UpDown.
///
/// Fala o protocolo do próprio Speedtest, por WebSocket seguro — o mesmo que o
/// speedtest.net usa no navegador: `HI`, `GETIP`, `PING`, `DOWNLOAD <bytes>` (o
/// servidor devolve uma mensagem binária desse tamanho) e `UPLOAD <bytes> 0` (a
/// mensagem inteira, comando incluído, tem esse tamanho; o servidor responde `OK`).
/// O servidor não responde HTTP, então este é o único caminho que serve ao APK e ao
/// navegador.
///
/// Mede o mesmo que o speedtest.net mostra: ping e jitter com a linha parada,
/// download, upload, e o ping **durante** o download e o upload — medido por uma
/// conexão separada que segue pingando enquanto as outras enchem a linha.
///
/// Três escolhas que decidem se o número é honesto:
///
///  1. **Várias conexões em paralelo** (o "Multi" do site). Uma conexão TCP sozinha
///     raramente enche um link de 500 Mega; o cliente veria metade do que tem e
///     abriria chamado à toa. "Uma conexão" existe para quem quer comparar.
///  2. **O primeiro segundo é descartado.** É a partida lenta do TCP, não a velocidade
///     da linha. Contá-lo puxa a média para baixo em todo teste.
///  3. **O tamanho do pedido se ajusta.** Pedido pequeno numa linha rápida mede mais o
///     ida-e-volta do que a banda; pedido grande numa linha lenta deixa o teste
///     pendurado. Mira-se ~0,5 s por pedido.
class MedidorDeVelocidade {
  MedidorDeVelocidade({
    Uri? servidor,
    AbrirCanalDeMedida? abrir,
    this.variasConexoes = true,
    this.duracaoDownload = const Duration(seconds: 8),
    this.duracaoUpload = const Duration(seconds: 7),
    this.aquecimento = const Duration(seconds: 1),
    this.amostrasDePing = 6,
    this.intervaloDaSonda = const Duration(milliseconds: 200),
  })  : servidor = servidor ?? Uri.parse(Ambiente.speedtestUrl),
        _abrir = abrir ?? _CanalWebSocket.abrir;

  final Uri servidor;
  final AbrirCanalDeMedida _abrir;
  final bool variasConexoes;
  final Duration duracaoDownload;
  final Duration duracaoUpload;
  final Duration aquecimento;
  final int amostrasDePing;

  /// De quanto em quanto tempo a conexão de ping mede durante download e upload.
  final Duration intervaloDaSonda;

  static const _paralelosDownload = 6;
  static const _paralelosUpload = 4;
  static const _menorPedido = 64 * 1024;
  static const _maiorDownload = 25 * 1024 * 1024;

  /// O servidor da UpDown derruba a conexão com mensagem acima de ~4 MB (conferido em
  /// 01/10/2026: 4,19 MB passa, 8 MB não).
  static const _maiorUpload = 4 * 1024 * 1024;

  final List<CanalDeMedida> _abertos = [];
  bool _cancelado = false;
  bool get cancelado => _cancelado;

  /// Para o teste e fecha as conexões: nem o pedido em voo continua gastando banda.
  void cancelar() {
    _cancelado = true;
    _fecharTodos();
  }

  /// O IP com que o celular chega ao servidor do teste, para a tela mostrar antes
  /// de medir, como o site. `null` se o servidor não respondeu: é só informação.
  Future<String?> consultarIp() async {
    try {
      final canal = await _conectar();
      if (await canal.pedir('HI') case final String ola when ola.startsWith('HELLO')) {
        return _ipDe(await canal.pedir('GETIP'));
      }
      return null;
    } catch (_) {
      return null;
    } finally {
      _fecharTodos();
    }
  }

  Future<ResultadoDoTeste?> medir(void Function(ProgressoDoTeste) aoProgredir) async {
    try {
      return await _medir(aoProgredir);
    } catch (e) {
      // Fechar as conexões no cancelamento derruba os pedidos em voo; isso não é falha.
      if (_cancelado) return null;
      if (e is ErroDaApi) rethrow;
      throw ErroDaApi.semRede(detalhe: '$e');
    } finally {
      _fecharTodos();
    }
  }

  Future<ResultadoDoTeste?> _medir(void Function(ProgressoDoTeste) aoProgredir) async {
    aoProgredir(const ProgressoDoTeste(fase: FaseDoTeste.ping));
    // A primeira conexão é a do ping: mede com a linha parada e segue medindo,
    // sozinha, enquanto as outras fazem download e upload.
    final sonda = await _conectar();
    final ola = await sonda.pedir('HI');
    if (ola is! String || !ola.startsWith('HELLO')) {
      throw _servidorFora('resposta inesperada ao HI: $ola');
    }
    final ip = _ipDe(await sonda.pedir('GETIP'));

    final amostras = <int>[];
    for (var i = 0; i < amostrasDePing && !_cancelado; i++) {
      amostras.add(await _pingar(sonda));
      aoProgredir(ProgressoDoTeste(
        fase: FaseDoTeste.ping,
        fracao: (i + 1) / amostrasDePing,
        pingMs: _mediana(amostras),
        jitterMs: _jitter(amostras),
      ));
    }
    if (_cancelado) return null;
    final ping = _mediana(amostras);
    final jitter = _jitter(amostras);

    // As conexões abrem antes do relógio: o aperto de mão TLS não é velocidade da linha.
    final canais = await _conectarVarios(variasConexoes ? _paralelosDownload : 1);
    if (_cancelado) return null;
    if (canais.isEmpty) throw _servidorFora('nenhuma conexão de medida abriu');

    final serieDownload = <double>[];
    final latenciasDownload = <int>[];
    final download = await _fase(
      duracao: duracaoDownload,
      canais: canais,
      sonda: sonda,
      latencias: latenciasDownload,
      serie: serieDownload,
      inicial: 512 * 1024,
      maximo: _maiorDownload,
      pedido: (canal, tamanho) async {
        final resposta = await canal.pedir('DOWNLOAD $tamanho');
        final recebidos = _tamanhoBinario(resposta);
        if (recebidos == null) throw _servidorFora('resposta inesperada ao DOWNLOAD: $resposta');
        return recebidos;
      },
      aoProgredir: (mbps, fracao) => aoProgredir(ProgressoDoTeste(
        fase: FaseDoTeste.download,
        fracao: fracao,
        mbpsAgora: mbps,
        pingMs: ping,
        jitterMs: jitter,
        latenciaDownloadMs: _medianaOuNulo(latenciasDownload),
        serieDownload: List.of(serieDownload),
      )),
    );
    if (_cancelado) return null;
    final latenciaDownload = _medianaOuNulo(latenciasDownload);

    // Um bloco aleatório só, copiado para cada conexão: sem aleatório, um proxy que
    // comprime mostraria um upload que a linha não tem. A cópia é por conexão porque
    // o comando vai escrito no começo do próprio bloco.
    final aleatorio = _aleatorio(_maiorUpload);
    final canaisUpload = canais.take(variasConexoes ? _paralelosUpload : 1).toList();
    final blocos = {for (final c in canaisUpload) c: Uint8List.fromList(aleatorio)};
    final serieUpload = <double>[];
    final latenciasUpload = <int>[];
    final upload = await _fase(
      duracao: duracaoUpload,
      canais: canaisUpload,
      sonda: sonda,
      latencias: latenciasUpload,
      serie: serieUpload,
      inicial: 256 * 1024,
      maximo: _maiorUpload,
      pedido: (canal, tamanho) async {
        final bloco = blocos[canal]!;
        bloco.setAll(0, 'UPLOAD $tamanho 0\n'.codeUnits);
        final resposta = await canal.pedir(Uint8List.sublistView(bloco, 0, tamanho));
        if (resposta is! String || !resposta.startsWith('OK')) {
          throw _servidorFora('resposta inesperada ao UPLOAD: $resposta');
        }
        return tamanho;
      },
      aoProgredir: (mbps, fracao) => aoProgredir(ProgressoDoTeste(
        fase: FaseDoTeste.upload,
        fracao: fracao,
        mbpsAgora: mbps,
        pingMs: ping,
        jitterMs: jitter,
        downloadMbps: download,
        latenciaDownloadMs: latenciaDownload,
        latenciaUploadMs: _medianaOuNulo(latenciasUpload),
        serieDownload: serieDownload,
        serieUpload: List.of(serieUpload),
      )),
    );
    if (_cancelado) return null;
    final latenciaUpload = _medianaOuNulo(latenciasUpload);

    final resultado = ResultadoDoTeste(
      pingMs: ping,
      jitterMs: jitter,
      downloadMbps: download,
      uploadMbps: upload,
      servidor: '${servidor.host} (Speedtest Ookla)',
      medidoEm: DateTime.now(),
      latenciaDownloadMs: latenciaDownload,
      latenciaUploadMs: latenciaUpload,
      ip: ip,
      variasConexoes: variasConexoes,
      serieDownload: serieDownload,
      serieUpload: serieUpload,
    );
    aoProgredir(ProgressoDoTeste(
      fase: FaseDoTeste.concluido,
      fracao: 1,
      mbpsAgora: upload,
      pingMs: ping,
      jitterMs: jitter,
      downloadMbps: download,
      latenciaDownloadMs: latenciaDownload,
      latenciaUploadMs: latenciaUpload,
      serieDownload: serieDownload,
      serieUpload: serieUpload,
    ));
    return resultado;
  }

  Future<int> _pingar(CanalDeMedida canal) async {
    final relogio = Stopwatch()..start();
    final pong = await canal.pedir('PING ${DateTime.now().millisecondsSinceEpoch}');
    if (pong is! String || !pong.startsWith('PONG')) {
      throw _servidorFora('resposta inesperada ao PING: $pong');
    }
    return relogio.elapsedMilliseconds;
  }

  Future<CanalDeMedida> _conectar() async {
    final canal = await _abrir(servidor);
    _abertos.add(canal);
    // Cancelado durante o aperto de mão: o `cancelar` já passou e não viu este canal.
    if (_cancelado) canal.fechar();
    return canal;
  }

  Future<List<CanalDeMedida>> _conectarVarios(int quantos) async {
    final canais = <CanalDeMedida>[];
    for (final tentativa in await Future.wait(
      List.generate(quantos, (_) => _conectar().then<CanalDeMedida?>((c) => c, onError: (Object _) => null)),
    )) {
      if (tentativa != null) canais.add(tentativa);
    }
    // Conexão extra que não abriu só deixa o teste com menos paralelos; a do ping já
    // provou que o servidor está lá.
    return canais;
  }

  void _fecharTodos() {
    for (final canal in _abertos) {
      canal.fechar();
    }
    _abertos.clear();
  }

  Future<double> _fase({
    required Duration duracao,
    required List<CanalDeMedida> canais,
    required CanalDeMedida sonda,
    required List<int> latencias,
    required List<double> serie,
    required int inicial,
    required int maximo,
    required Future<int> Function(CanalDeMedida canal, int tamanho) pedido,
    required void Function(double mbps, double fracao) aoProgredir,
  }) async {
    final relogio = Stopwatch()..start();
    var bytes = 0;
    int? bytesNoAquecimento;
    Duration? fimDoAquecimento;
    var acabou = false;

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
      // Um aviso a cada 100 ms basta para o ponteiro andar liso.
      if (agora - ultimoAviso >= const Duration(milliseconds: 100)) {
        ultimoAviso = agora;
        serie.add(mbps());
        aoProgredir(mbps(), min(1, agora.inMicroseconds / duracao.inMicroseconds));
      }
    }

    Future<void> trabalhador(CanalDeMedida canal) async {
      var tamanho = inicial;
      while (!_cancelado && relogio.elapsed < duracao) {
        final tempo = Stopwatch()..start();
        contar(await pedido(canal, tamanho));
        final ms = tempo.elapsedMilliseconds;
        if (ms < 250) {
          tamanho = min(tamanho * 2, maximo);
        } else if (ms > 1500) {
          tamanho = max(tamanho ~/ 2, _menorPedido);
        }
      }
    }

    // A latência com a linha cheia é complemento: se a sonda falhar, a fase segue e
    // a tela só não mostra esse número.
    Future<void> sondar() async {
      try {
        while (!_cancelado && !acabou) {
          latencias.add(await _pingar(sonda));
          await Future<void>.delayed(intervaloDaSonda);
        }
      } catch (_) {}
    }

    final sondando = sondar();
    try {
      await Future.wait(canais.map(trabalhador));
    } finally {
      acabou = true;
    }
    await sondando;
    final resultado = mbps();
    serie.add(resultado);
    aoProgredir(resultado, 1);
    return resultado;
  }

  static String? _ipDe(Object resposta) {
    if (resposta is! String || !resposta.startsWith('YOURIP ')) return null;
    final ip = resposta.substring(7).trim();
    return ip.isEmpty ? null : ip;
  }

  static int? _tamanhoBinario(Object resposta) => switch (resposta) {
        List<int> b => b.length,
        ByteBuffer b => b.lengthInBytes,
        _ => null,
      };

  static ErroDaApi _servidorFora(String detalhe) => ErroDaApi(
        codigo: 'servidor_do_teste',
        mensagem: 'Não conseguimos falar com o servidor do teste de velocidade. '
            'Confira se a internet está funcionando e tente de novo em alguns minutos.',
        detalhe: detalhe,
      );

  static int _mediana(List<int> amostras) {
    if (amostras.isEmpty) return 0;
    final ordenadas = [...amostras]..sort();
    return ordenadas[ordenadas.length ~/ 2];
  }

  static int? _medianaOuNulo(List<int> amostras) => amostras.isEmpty ? null : _mediana(amostras);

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
    // 4 bytes por sorteio: 4 MB viram 1 milhão de chamadas em vez de 4 milhões.
    final palavras = Uint32List.view(dados.buffer);
    for (var i = 0; i < palavras.length; i++) {
      // Literal e não `1 << 32`: no alvo web o deslocamento é de 32 bits e daria zero.
      palavras[i] = sorteio.nextInt(0x100000000);
    }
    return dados;
  }
}

/// O [CanalDeMedida] de verdade, por WebSocket. `web_socket_channel` escolhe sozinho
/// `dart:io` no aparelho e o WebSocket do navegador na web — e os dois mandam
/// `User-Agent`, sem o qual o servidor da Ookla recusa o aperto de mão.
class _CanalWebSocket implements CanalDeMedida {
  _CanalWebSocket(this._canal) {
    _canal.stream.listen(
      _chegou,
      onError: (Object e) => _cair('$e'),
      onDone: () => _cair('o servidor fechou a conexão'),
    );
  }

  final WebSocketChannel _canal;
  Completer<Object>? _esperando;
  String? _caiu;

  static Future<CanalDeMedida> abrir(Uri servidor) async {
    final canal = WebSocketChannel.connect(servidor);
    try {
      await canal.ready.timeout(const Duration(seconds: 10));
    } catch (e) {
      unawaited(canal.sink.close().catchError((Object _) {}));
      throw MedidorDeVelocidade._servidorFora('$e');
    }
    return _CanalWebSocket(canal);
  }

  @override
  Future<Object> pedir(Object comando) {
    final caiu = _caiu;
    if (caiu != null) return Future.error(ErroDaApi.semRede(detalhe: caiu));
    final esperando = _esperando = Completer<Object>();
    _canal.sink.add(comando);
    // O tamanho se ajusta para ~0,5 s por pedido; 15 s sem resposta é linha parada.
    return esperando.future.timeout(const Duration(seconds: 15), onTimeout: () {
      _esperando = null;
      fechar();
      throw ErroDaApi.semRede(detalhe: 'o servidor do teste parou de responder');
    });
  }

  void _chegou(dynamic mensagem) {
    final esperando = _esperando;
    _esperando = null;
    esperando?.complete(mensagem as Object);
  }

  void _cair(String motivo) {
    _caiu ??= motivo;
    final esperando = _esperando;
    _esperando = null;
    esperando?.completeError(ErroDaApi.semRede(detalhe: motivo));
  }

  @override
  void fechar() {
    _cair('conexão fechada pelo app');
    unawaited(_canal.sink.close().catchError((Object _) {}));
  }
}
