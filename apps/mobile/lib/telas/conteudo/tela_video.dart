import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';

import '../../dados/contratos.g.dart';

/// O vídeo, de verdade (§11).
///
/// O link vem da API já assinado e individual: emitido só para contrato ativo e
/// registrado por instalação. A marca d'água escreve essa instalação por cima da
/// imagem e troca de canto de tempos em tempos — gravar a tela e cortar a marca
/// num canto fixo não basta para tirá-la.
class TelaDoVideo extends StatefulWidget {
  const TelaDoVideo({super.key, required this.titulo, required this.acesso});

  final String titulo;
  final AcessoAoVideo acesso;

  @override
  State<TelaDoVideo> createState() => _TelaDoVideoState();
}

class _TelaDoVideoState extends State<TelaDoVideo> {
  late final VideoPlayerController _controle =
      VideoPlayerController.networkUrl(Uri.parse(widget.acesso.url));
  String? _erro;
  int _canto = 0;
  Timer? _trocaDeCanto;
  bool _controlesVisiveis = true;
  Timer? _esconderControles;

  static const _cantos = [
    Alignment.topLeft,
    Alignment.topRight,
    Alignment.bottomRight,
    Alignment.bottomLeft,
    Alignment.center,
  ];

  @override
  void initState() {
    super.initState();
    _controle.initialize().then((_) {
      if (!mounted) return;
      setState(() {});
      _controle.play();
      _agendarEsconder();
    }).catchError((Object _) {
      if (!mounted) return;
      setState(() => _erro = 'Não conseguimos abrir o vídeo agora. Confira a internet e tente de novo.');
    });
    _controle.addListener(_aoMudar);
    _trocaDeCanto = Timer.periodic(const Duration(seconds: 12), (_) {
      if (mounted) setState(() => _canto = (_canto + 1) % _cantos.length);
    });
  }

  void _aoMudar() {
    if (_controle.value.hasError && _erro == null && mounted) {
      setState(() => _erro = 'O vídeo parou de carregar. Confira a internet e tente de novo.');
    }
  }

  void _agendarEsconder() {
    _esconderControles?.cancel();
    _esconderControles = Timer(const Duration(seconds: 3), () {
      if (mounted && _controle.value.isPlaying) setState(() => _controlesVisiveis = false);
    });
  }

  void _alternarControles() {
    setState(() => _controlesVisiveis = !_controlesVisiveis);
    if (_controlesVisiveis) _agendarEsconder();
  }

  void _tocarOuPausar() {
    setState(() => _controle.value.isPlaying ? _controle.pause() : _controle.play());
    _agendarEsconder();
  }

  @override
  void dispose() {
    _trocaDeCanto?.cancel();
    _esconderControles?.cancel();
    _controle.removeListener(_aoMudar);
    _controle.dispose();
    // A tela pode ter ido para deitado; o resto do app é em pé.
    SystemChrome.setPreferredOrientations(DeviceOrientation.values);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    super.dispose();
  }

  Future<void> _telaCheia() async {
    final deitado = MediaQuery.of(context).orientation == Orientation.landscape;
    if (deitado) {
      await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
      await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    } else {
      await SystemChrome.setPreferredOrientations(
          [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]);
      await SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    }
  }

  String _tempo(Duration d) {
    final m = d.inMinutes;
    final s = d.inSeconds % 60;
    return '$m:${s.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final deitado = MediaQuery.of(context).orientation == Orientation.landscape;
    final pronto = _controle.value.isInitialized;

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: deitado
          ? null
          : AppBar(
              backgroundColor: Colors.black,
              foregroundColor: Colors.white,
              title: Text(widget.titulo, maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
      body: SafeArea(
        child: Center(
          child: _erro != null
              ? Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(_erro!, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white)),
                )
              : !pronto
                  ? const CircularProgressIndicator(color: Colors.white)
                  : GestureDetector(
                      onTap: _alternarControles,
                      child: AspectRatio(
                        aspectRatio: _controle.value.aspectRatio,
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            VideoPlayer(_controle),
                            // Marca d'água: a instalação que recebeu o link.
                            IgnorePointer(
                              child: AnimatedAlign(
                                duration: const Duration(milliseconds: 800),
                                alignment: _cantos[_canto],
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Text(
                                    widget.acesso.marcaDagua,
                                    style: TextStyle(
                                      color: Colors.white.withValues(alpha: 0.35),
                                      fontSize: 13,
                                      fontWeight: FontWeight.w700,
                                      letterSpacing: 1.5,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            if (_controlesVisiveis) _controles(),
                          ],
                        ),
                      ),
                    ),
        ),
      ),
    );
  }

  Widget _controles() {
    final v = _controle.value;
    return Container(
      color: Colors.black38,
      child: Column(
        children: [
          const Spacer(),
          IconButton(
            iconSize: 64,
            color: Colors.white,
            onPressed: _tocarOuPausar,
            tooltip: v.isPlaying ? 'Pausar' : 'Tocar',
            icon: Icon(v.isPlaying ? Icons.pause_circle_filled_rounded : Icons.play_circle_fill_rounded),
          ),
          const Spacer(),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 4, 6),
            child: Row(
              children: [
                Text(_tempo(v.position), style: const TextStyle(color: Colors.white, fontSize: 12)),
                const SizedBox(width: 8),
                Expanded(
                  child: VideoProgressIndicator(
                    _controle,
                    allowScrubbing: true,
                    colors: const VideoProgressColors(playedColor: Colors.white),
                  ),
                ),
                const SizedBox(width: 8),
                Text(_tempo(v.duration), style: const TextStyle(color: Colors.white, fontSize: 12)),
                IconButton(
                  color: Colors.white,
                  onPressed: _telaCheia,
                  tooltip: 'Tela cheia',
                  icon: const Icon(Icons.fullscreen_rounded),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
