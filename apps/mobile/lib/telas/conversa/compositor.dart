import 'dart:async';
import 'dart:typed_data';


import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:record/record.dart';

import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';

/// Barra de composição: texto, foto e **áudio segurando o botão** (§13.3).
///
/// A gravação segue o gesto: segura para gravar, arrasta para a esquerda para
/// cancelar, solta para enviar. É o gesto que a base de assinantes já conhece de
/// outros aplicativos — inventar um diferente aqui só geraria áudio enviado por engano.
class Compositor extends StatefulWidget {
  const Compositor({
    super.key,
    required this.aoEnviarTexto,
    required this.aoEnviarAnexo,
    required this.aoDigitar,
    this.habilitado = true,
  });

  final void Function(String texto) aoEnviarTexto;
  final void Function(Uint8List bytes, String mime, int? duracaoSegundos) aoEnviarAnexo;
  final void Function({required bool ativo}) aoDigitar;
  final bool habilitado;

  @override
  State<Compositor> createState() => _CompositorState();
}

class _CompositorState extends State<Compositor> {
  final _texto = TextEditingController();
  final _gravador = AudioRecorder();

  bool _gravando = false;
  bool _vaiCancelar = false;
  int _segundos = 0;
  double _arrasto = 0;
  Timer? _cronometro;
  Timer? _pararDeAvisar;

  @override
  void dispose() {
    _cronometro?.cancel();
    _pararDeAvisar?.cancel();
    _texto.dispose();
    _gravador.dispose();
    super.dispose();
  }

  void _aoMudarTexto(String v) {
    widget.aoDigitar(ativo: v.isNotEmpty);
    // Um aviso a cada tecla inundaria o socket. Depois de 2 s parado, avisamos que
    // parou — é o que o outro lado precisa saber.
    _pararDeAvisar?.cancel();
    _pararDeAvisar = Timer(const Duration(seconds: 2), () => widget.aoDigitar(ativo: false));
    setState(() {});
  }

  void _enviarTexto() {
    final t = _texto.text.trim();
    if (t.isEmpty) return;
    _texto.clear();
    widget.aoDigitar(ativo: false);
    widget.aoEnviarTexto(t);
    setState(() {});
  }

  Future<void> _escolherFoto(ImageSource origem) async {
    final selecionada = await ImagePicker().pickImage(
      source: origem,
      // Reduzir antes de sair do aparelho economiza dado do cliente e tempo de espera.
      // O servidor aceita até 25 MB, mas ninguém precisa mandar 25 MB de um roteador.
      maxWidth: 1600,
      imageQuality: 82,
    );
    if (selecionada == null) return;
    final bytes = await selecionada.readAsBytes();
    if (!mounted) return;
    widget.aoEnviarAnexo(bytes, _mimeDaFoto(selecionada.name), null);
  }

  String _mimeDaFoto(String nome) {
    final n = nome.toLowerCase();
    if (n.endsWith('.png')) return 'image/png';
    if (n.endsWith('.webp')) return 'image/webp';
    if (n.endsWith('.heic')) return 'image/heic';
    return 'image/jpeg';
  }

  Future<void> _comecarAGravar() async {
    if (!await _gravador.hasPermission()) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Precisamos da permissão do microfone para gravar o áudio.')),
      );
      return;
    }

    // Opus em contêiner Ogg/WebM: o que o navegador grava e o que o servidor aceita
    // depois da checagem por magic bytes.
    await _gravador.start(const RecordConfig(encoder: AudioEncoder.opus), path: '');
    setState(() {
      _gravando = true;
      _segundos = 0;
      _arrasto = 0;
      _vaiCancelar = false;
    });
    _cronometro = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() => _segundos++);
      if (_segundos >= 600) _soltar();
    });
  }

  Future<void> _soltar() async {
    if (!_gravando) return;
    _cronometro?.cancel();
    final duracao = _segundos;
    final cancelou = _vaiCancelar;

    setState(() {
      _gravando = false;
      _arrasto = 0;
      _vaiCancelar = false;
    });

    final caminho = await _gravador.stop();

    // Cancelou arrastando, ou soltou rápido demais: quase sempre foi toque sem
    // querer, e enviar um áudio de meio segundo só gera constrangimento.
    if (cancelou || duracao < 1 || caminho == null) return;

    final bytes = await _lerGravacao(caminho);
    if (bytes == null || !mounted) return;
    widget.aoEnviarAnexo(bytes, 'audio/ogg', duracao);
  }

  Future<Uint8List?> _lerGravacao(String caminho) async {
    try {
      // XFile resolve as duas plataformas: na web o `record` devolve um blob URL, em
      // aparelho devolve caminho de arquivo, e o XFile le os dois sem `dart:io` —
      // que nem existe na web.
      return await XFile(caminho).readAsBytes();
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final temTexto = _texto.text.trim().isNotEmpty;

    return Container(
      padding: const EdgeInsets.fromLTRB(8, 8, 8, 10),
      decoration: BoxDecoration(
        color: cores.surface,
        border: Border(top: BorderSide(color: cores.outline)),
      ),
      child: SafeArea(
        top: false,
        child: _gravando ? _barraDeGravacao(cores) : _barraNormal(cores, temTexto),
      ),
    );
  }

  Widget _barraNormal(ColorScheme cores, bool temTexto) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        IconButton(
          onPressed: widget.habilitado ? () => _escolherFoto(ImageSource.gallery) : null,
          icon: const Icon(Icons.photo_outlined),
          tooltip: 'Enviar foto da galeria',
          iconSize: 24,
          constraints: const BoxConstraints(
            minWidth: NocTokens.alvoMinimo,
            minHeight: NocTokens.alvoMinimo,
          ),
        ),
        IconButton(
          onPressed: widget.habilitado ? () => _escolherFoto(ImageSource.camera) : null,
          icon: const Icon(Icons.photo_camera_outlined),
          tooltip: 'Tirar foto',
          iconSize: 24,
          constraints: const BoxConstraints(
            minWidth: NocTokens.alvoMinimo,
            minHeight: NocTokens.alvoMinimo,
          ),
        ),
        Expanded(
          child: TextField(
            controller: _texto,
            enabled: widget.habilitado,
            minLines: 1,
            maxLines: 5,
            textCapitalization: TextCapitalization.sentences,
            onChanged: _aoMudarTexto,
            onSubmitted: (_) => _enviarTexto(),
            decoration: const InputDecoration(
              hintText: 'Escreva sua mensagem',
              contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            ),
          ),
        ),
        const SizedBox(width: 6),
        if (temTexto)
          Semantics(
            button: true,
            label: 'Enviar mensagem',
            onTap: widget.habilitado ? _enviarTexto : null,
            excludeSemantics: true,
            child: SizedBox(
              width: NocTokens.alvoMinimo,
              height: NocTokens.alvoMinimo,
              child: FilledButton(
                onPressed: widget.habilitado ? _enviarTexto : null,
                style: FilledButton.styleFrom(
                  padding: EdgeInsets.zero,
                  shape: const CircleBorder(),
                ),
                child: const Icon(Icons.send_rounded, size: 20),
              ),
            ),
          )
        else
          _botaoDeAudio(cores),
      ],
    );
  }

  Widget _botaoDeAudio(ColorScheme cores) {
    return Semantics(
      button: true,
      label: 'Gravar mensagem de voz. Segure para gravar, arraste para o lado para cancelar.',
      onLongPress: widget.habilitado ? _comecarAGravar : null,
      excludeSemantics: true,
      child: GestureDetector(
        onLongPressStart: (_) => widget.habilitado ? _comecarAGravar() : null,
        onLongPressEnd: (_) => _soltar(),
        onLongPressMoveUpdate: (detalhe) {
          // Arrastar para a esquerda cancela. O limiar é generoso: tremer a mão
          // segurando o botão não pode jogar fora o áudio que a pessoa acabou de gravar.
          final dx = detalhe.localOffsetFromOrigin.dx;
          setState(() {
            _arrasto = dx.clamp(-120, 0);
            _vaiCancelar = dx < -80;
          });
        },
        child: Container(
          width: NocTokens.alvoMinimo,
          height: NocTokens.alvoMinimo,
          decoration: BoxDecoration(color: cores.primary, shape: BoxShape.circle),
          child: const Icon(Icons.mic_rounded, color: Colors.white, size: 22),
        ),
      ),
    );
  }

  Widget _barraDeGravacao(ColorScheme cores) {
    return Container(
      height: NocTokens.alvoMinimo + 8,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(
        color: _vaiCancelar ? cores.errorContainer : cores.primaryContainer,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        children: [
          Icon(
            _vaiCancelar ? Icons.delete_outline_rounded : Icons.mic_rounded,
            color: _vaiCancelar ? cores.onErrorContainer : cores.primary,
          ),
          const SizedBox(width: 10),
          Text(
            Formatos.duracao(_segundos),
            style: TextStyle(
              fontWeight: FontWeight.w700,
              fontFeatures: const [FontFeature.tabularFigures()],
              color: _vaiCancelar ? cores.onErrorContainer : cores.onPrimaryContainer,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(child: _Onda(segundos: _segundos, cor: cores.primary, ativa: !_vaiCancelar)),
          const SizedBox(width: 12),
          Transform.translate(
            offset: Offset(_arrasto / 3, 0),
            child: Text(
              _vaiCancelar ? 'Solte para cancelar' : 'Arraste para cancelar',
              style: TextStyle(
                fontSize: 12,
                fontWeight: _vaiCancelar ? FontWeight.w700 : FontWeight.w400,
                color: _vaiCancelar ? cores.onErrorContainer : cores.onSurfaceVariant,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Visualização de onda durante a gravação (§13.3).
///
/// Não é o nível real do microfone: é um desenho que responde ao tempo. O que ela
/// precisa comunicar é "estamos gravando agora" — e para isso o desenho basta.
class _Onda extends StatelessWidget {
  const _Onda({required this.segundos, required this.cor, required this.ativa});

  final int segundos;
  final Color cor;
  final bool ativa;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 22,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: List.generate(18, (i) {
          final fase = (segundos * 3 + i) % 7;
          final altura = ativa ? 4.0 + fase * 2.6 : 4.0;
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 1.5),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 220),
              width: 3,
              height: altura,
              decoration: BoxDecoration(
                color: cor.withValues(alpha: ativa ? 0.9 : 0.3),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          );
        }),
      ),
    );
  }
}
