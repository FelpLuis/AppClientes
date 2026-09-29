import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/foundation.dart' show kIsWeb, visibleForTesting;
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';

/// O tipo do áudio pelo que foi gravado, não pelo que se esperava gravar.
///
/// O servidor confere a assinatura do arquivo e recusa quando o declarado não bate.
/// O app declarava `audio/ogg` sempre — e o Chrome grava WebM, o Firefox Ogg, o
/// Android MP4. Olhar os primeiros bytes acaba com o palpite.
@visibleForTesting
String? mimeDoAudio(Uint8List b) {
  if (b.length >= 4 && b[0] == 0x4f && b[1] == 0x67 && b[2] == 0x67 && b[3] == 0x53) {
    return 'audio/ogg';
  }
  if (b.length >= 4 && b[0] == 0x1a && b[1] == 0x45 && b[2] == 0xdf && b[3] == 0xa3) {
    return 'audio/webm';
  }
  if (b.length >= 8 && b[4] == 0x66 && b[5] == 0x74 && b[6] == 0x79 && b[7] == 0x70) {
    return 'audio/mp4'; // "ftyp": contêiner MP4/M4A
  }
  return null;
}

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

  /// O dedo saiu do botão enquanto a gravação ainda estava começando (o pedido de
  /// permissão aparece no meio do gesto). Aí não há o que enviar: a gravação é
  /// descartada assim que começar.
  bool _iniciando = false;
  bool _soltouAntes = false;

  void _avisar(String texto) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(texto)));
  }

  /// Onde e como gravar.
  ///
  /// No celular: AAC num arquivo `.m4a` da pasta temporária. A versão anterior
  /// gravava Opus com `path: ''` — no navegador o caminho é ignorado, mas no Android
  /// o gravador tentava abrir um arquivo sem nome e o app fechava. AAC existe em
  /// qualquer Android; Opus só a partir do 10.
  ///
  /// Nome fixo de propósito: os bytes são lidos logo depois de parar, e a gravação
  /// seguinte sobrescreve a anterior — a pasta não acumula áudio do cliente.
  Future<(RecordConfig, String)> _destinoDaGravacao() async {
    if (kIsWeb) return (const RecordConfig(encoder: AudioEncoder.opus), '');
    final pasta = await getTemporaryDirectory();
    return (
      const RecordConfig(encoder: AudioEncoder.aacLc, sampleRate: 44100, bitRate: 64000),
      '${pasta.path}/mensagem-de-voz.m4a',
    );
  }

  Future<void> _comecarAGravar() async {
    if (_gravando || _iniciando) return;
    _iniciando = true;
    _soltouAntes = false;
    try {
      if (!await _gravador.hasPermission()) {
        _avisar('Precisamos da permissão do microfone para gravar o áudio.');
        return;
      }
      final (config, caminho) = await _destinoDaGravacao();
      await _gravador.start(config, path: caminho);
    } catch (_) {
      // Microfone ocupado por outro app, aparelho sem o codificador, pasta sem
      // espaço: nenhum desses casos pode fechar o app no meio da conversa.
      _avisar('Não deu para gravar agora. Confira se outro app está usando o microfone.');
      return;
    } finally {
      _iniciando = false;
    }

    if (_soltouAntes || !mounted) {
      // O pedido de permissão tomou o gesto: o áudio começou depois de a pessoa soltar.
      await _gravador.cancel().catchError((_) {});
      if (_soltouAntes) _avisar('Segure o botão do microfone enquanto fala.');
      return;
    }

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
    if (_iniciando) {
      _soltouAntes = true;
      return;
    }
    if (!_gravando) return;
    _cronometro?.cancel();
    final duracao = _segundos;
    final cancelou = _vaiCancelar;

    setState(() {
      _gravando = false;
      _arrasto = 0;
      _vaiCancelar = false;
    });

    String? caminho;
    try {
      caminho = await _gravador.stop();
    } catch (_) {
      _avisar('Não deu para terminar a gravação. Tente de novo.');
      return;
    }

    // Cancelou arrastando, ou soltou rápido demais: quase sempre foi toque sem
    // querer, e enviar um áudio de meio segundo só gera constrangimento.
    if (cancelou || duracao < 1 || caminho == null) return;

    final bytes = await _lerGravacao(caminho);
    if (bytes == null || !mounted) return;
    final mime = mimeDoAudio(bytes);
    if (mime == null) {
      _avisar('A gravação saiu num formato que não conseguimos enviar. Tente de novo.');
      return;
    }
    widget.aoEnviarAnexo(bytes, mime, duracao);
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
      padding: const EdgeInsets.fromLTRB(8, 8, 10, 10),
      decoration: BoxDecoration(
        color: cores.surface,
        border: Border(top: BorderSide(color: cores.outline)),
        boxShadow: const [BoxShadow(color: Color(0x140B2A6F), blurRadius: 12, offset: Offset(0, -2))],
      ),
      // O botão do microfone fica no mesmo lugar da árvore durante a gravação. Se ele
      // sumisse junto com a barra normal, o GestureDetector seria descartado no meio
      // do gesto e o `onLongPressEnd` nunca chegaria: o áudio gravava e não enviava.
      child: SafeArea(
        top: false,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Expanded(child: _gravando ? _barraDeGravacao(cores) : _camposDeTexto()),
            const SizedBox(width: 6),
            if (temTexto && !_gravando) _botaoDeEnviar() else _botaoDeAudio(cores),
          ],
        ),
      ),
    );
  }

  Widget _camposDeTexto() {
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
            // Campo em pílula, como o "Digite sua mensagem…" do modelo.
            decoration: InputDecoration(
              // Curto: com os dois botões de foto ao lado, o campo tem ~150 dp.
              hintText: 'Mensagem…',
              contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
              fillColor: Theme.of(context).colorScheme.surfaceContainerHighest,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(24),
                borderSide: BorderSide.none,
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(24),
                borderSide: BorderSide.none,
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(24),
                borderSide: BorderSide(color: Theme.of(context).colorScheme.primary, width: 1.5),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _botaoDeEnviar() {
    return Semantics(
      key: const ValueKey('enviar'),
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
    );
  }

  Widget _botaoDeAudio(ColorScheme cores) {
    return Semantics(
      key: const ValueKey('microfone'),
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
          decoration: BoxDecoration(
            color: _vaiCancelar ? cores.error : cores.primary,
            shape: BoxShape.circle,
          ),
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
