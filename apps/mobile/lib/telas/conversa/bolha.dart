import 'dart:async';

import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../dados/contratos.g.dart';
import '../../estado/conversa_estado.dart';
import '../../nucleo/ambiente.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';

/// Uma mensagem na conversa.
///
/// O estado do envio fica **visível** (§13.1, princípio 3): o cliente precisa saber
/// se a mensagem saiu. Pendente, enviando, enviada, entregue, lida — cada um com seu
/// ícone, e "falhou" com o toque para tentar de novo.
class Bolha extends StatelessWidget {
  const Bolha({super.key, required this.item, this.aoTentarDeNovo});

  final ItemDaConversa item;
  final VoidCallback? aoTentarDeNovo;

  @override
  Widget build(BuildContext context) {
    if (item.doSistema) return _BolhaDoSistema(item: item);

    final cores = Theme.of(context).colorScheme;
    final meu = item.doCliente;
    final falhou = item.estado == EstadoDeEnvio.falhou;
    // Quem responde pelo chat do NOC vem com nome: o cliente sabe com quem fala.
    final nome = meu ? null : item.mensagem?.remetenteNome;

    // Como no modelo: a mensagem do cliente em azul-claro à direita; a do atendente
    // em branco à esquerda, com o avatar da UpDown ao lado.
    final bolha = Container(
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.74),
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 8),
        decoration: BoxDecoration(
          color: falhou
              ? cores.errorContainer
              : meu
                  ? cores.primaryContainer
                  : cores.surface,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(18),
            topRight: const Radius.circular(18),
            bottomLeft: Radius.circular(meu ? 18 : 4),
            bottomRight: Radius.circular(meu ? 4 : 18),
          ),
          boxShadow: cores.brightness == Brightness.light ? NocTokens.sombraSuave : null,
          border: meu || cores.brightness == Brightness.light ? null : Border.all(color: cores.outline),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (nome != null && nome.isNotEmpty) ...[
              Text(
                nome,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: cores.primary,
                ),
              ),
              const SizedBox(height: 2),
            ],
            if (item.mensagem?.midias.isNotEmpty ?? false)
              _Anexos(midias: item.mensagem!.midias),
            if (item.pendente?.temAnexo ?? false) _AnexoPendente(item: item),
            if ((item.texto ?? '').isNotEmpty)
              Text(
                item.texto!,
                style: TextStyle(
                  color: falhou
                      ? cores.onErrorContainer
                      : meu
                          ? cores.onPrimaryContainer
                          : cores.onSurface,
                  height: 1.4,
                  fontSize: 15,
                ),
              ),
            const SizedBox(height: 4),
            Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                Text(
                  Formatos.hora(item.quando),
                  style: TextStyle(
                    fontSize: 11,
                    color: falhou ? cores.onErrorContainer : cores.onSurfaceVariant,
                  ),
                ),
                if (meu) ...[
                  const SizedBox(width: 5),
                  _MarcaDeEstado(estado: item.estado),
                ],
              ],
            ),
            if (falhou && aoTentarDeNovo != null) ...[
              const SizedBox(height: 4),
              InkWell(
                onTap: aoTentarDeNovo,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.refresh_rounded, size: 14, color: cores.onErrorContainer),
                    const SizedBox(width: 4),
                    Text(
                      'Tentar de novo',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: cores.onErrorContainer,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      );

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 12),
      child: Row(
        mainAxisAlignment: meu ? MainAxisAlignment.end : MainAxisAlignment.start,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          if (!meu) ...[
            ExcludeSemantics(
              child: CircleAvatar(
                radius: 15,
                backgroundColor: cores.primary,
                child: Icon(Icons.support_agent_rounded, size: 17, color: cores.onPrimary),
              ),
            ),
            const SizedBox(width: 8),
          ],
          Flexible(child: bolha),
        ],
      ),
    );
  }
}

class _MarcaDeEstado extends StatelessWidget {
  const _MarcaDeEstado({required this.estado});

  final EstadoDeEnvio estado;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final neutra = cores.onSurfaceVariant;
    final (icone, cor, rotulo) = switch (estado) {
      EstadoDeEnvio.pendente => (Icons.schedule_rounded, neutra, 'aguardando rede'),
      EstadoDeEnvio.enviando => (Icons.more_horiz_rounded, neutra, 'enviando'),
      EstadoDeEnvio.enviada => (Icons.check_rounded, neutra, 'enviada'),
      EstadoDeEnvio.entregue => (Icons.done_all_rounded, neutra, 'entregue'),
      EstadoDeEnvio.lida => (Icons.done_all_rounded, cores.primary, 'lida'),
      EstadoDeEnvio.falhou => (
          Icons.error_outline_rounded,
          Theme.of(context).colorScheme.onErrorContainer,
          'não enviada'
        ),
    };

    return Semantics(label: 'Mensagem $rotulo', child: Icon(icone, size: 14, color: cor));
  }
}

/// Mensagem do sistema em estilo distinto do atendente (§13.3) — centralizada e
/// discreta, para não parecer que uma pessoa escreveu.
class _BolhaDoSistema extends StatelessWidget {
  const _BolhaDoSistema({required this.item});

  final ItemDaConversa item;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 8, horizontal: 32),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
      decoration: BoxDecoration(
        color: cores.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: NocTokens.borda(cores)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.info_outline_rounded, size: 15, color: cores.onSurfaceVariant),
          const SizedBox(width: 8),
          Flexible(
            child: Text(
              item.texto ?? '',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant, height: 1.4),
            ),
          ),
        ],
      ),
    );
  }
}

class _Anexos extends StatelessWidget {
  const _Anexos({required this.midias});

  final List<MidiaDaMensagem> midias;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        for (final m in midias)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: _Anexo(midia: m),
          ),
      ],
    );
  }
}

class _Anexo extends StatelessWidget {
  const _Anexo({required this.midia});

  final MidiaDaMensagem midia;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    // Ainda em processamento: varredura, remoção de EXIF e miniatura acontecem em
    // worker. Mostrar o arquivo antes disso seria entregar a foto com a
    // geolocalização da casa do cliente ainda dentro dela.
    if (!midia.liberada) {
      return Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: cores.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(
              width: 14,
              height: 14,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
            const SizedBox(width: 10),
            Text(
              'Preparando o arquivo…',
              style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
            ),
          ],
        ),
      );
    }

    if (midia.mime.startsWith('audio/')) {
      return _Audio(url: midia.url);
    }

    if (midia.mime.startsWith('image/') && midia.url != null) {
      // Em rede móvel a miniatura basta; a imagem cheia só com toque (§13.5, modo
      // econômico). A miniatura é uma fração dos bytes do original.
      final endereco = midia.urlMiniatura ?? midia.url!;
      return ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 220),
          child: Image.network(
            endereco,
            fit: BoxFit.cover,
            semanticLabel: 'Foto enviada na conversa',
            errorBuilder: (_, _, _) => Container(
              padding: const EdgeInsets.all(12),
              color: cores.surfaceContainerHighest,
              child: Text(
                'Não deu para carregar a imagem.',
                style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
              ),
            ),
          ),
        ),
      );
    }

    return _Arquivo(midia: midia);
  }
}

/// PDF e vídeo (o atendente manda boleto, manual, vídeo de como ligar o cabo).
/// Abrem no aplicativo do sistema — nunca em WebView (§11).
class _Arquivo extends StatelessWidget {
  const _Arquivo({required this.midia});

  final MidiaDaMensagem midia;

  Future<void> _abrir(BuildContext context) async {
    final url = midia.url;
    final aberto = url != null &&
        await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication)
            .catchError((_) => false);
    if (aberto || !context.mounted) return;
    // A URL assinada vale 60 s: passado isso, recarregar a conversa traz uma nova.
    unawaited(context.read<ConversaEstado>().carregar());
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Não deu para abrir agora. Toque de novo em instantes.')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final pdf = midia.mime == 'application/pdf';
    final video = midia.mime.startsWith('video/');
    return Material(
      color: cores.surfaceContainerHighest.withValues(alpha: 0.6),
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: () => _abrir(context),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                pdf
                    ? Icons.picture_as_pdf_rounded
                    : video
                        ? Icons.play_circle_outline_rounded
                        : Icons.attach_file_rounded,
                color: cores.primary,
              ),
              const SizedBox(width: 10),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    pdf ? 'Documento PDF' : video ? 'Vídeo' : 'Arquivo',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                  ),
                  Text(
                    '${Formatos.tamanho(midia.tamanhoBytes)} · toque para abrir',
                    style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Mensagem de voz que toca de verdade. A versão anterior só desenhava o botão.
///
/// O arquivo só é baixado no primeiro toque (§13.5: em 4G nada pesado desce sozinho).
/// A URL assinada vale 60 s; se venceu, a conversa é recarregada e o próximo toque
/// já usa a nova.
class _Audio extends StatefulWidget {
  const _Audio({required this.url});

  final String? url;

  @override
  State<_Audio> createState() => _AudioState();
}

class _AudioState extends State<_Audio> {
  AudioPlayer? _player;
  String? _carregada;
  bool _falhou = false;

  @override
  void dispose() {
    _player?.dispose();
    super.dispose();
  }

  Future<void> _alternar() async {
    final url = widget.url;
    if (url == null) return;
    final player = _player ??= AudioPlayer();
    setState(() => _falhou = false);
    try {
      if (player.playing) {
        await player.pause();
        return;
      }
      if (_carregada != url) {
        await player.setUrl(url);
        _carregada = url;
      }
      if (player.processingState == ProcessingState.completed) {
        await player.seek(Duration.zero);
      }
      unawaited(player.play());
    } catch (_) {
      _carregada = null;
      if (!mounted) return;
      setState(() => _falhou = true);
      unawaited(context.read<ConversaEstado>().carregar());
    }
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final player = _player;

    return Container(
      width: 220,
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
      decoration: BoxDecoration(
        color: cores.surfaceContainerHighest.withValues(alpha: 0.6),
        borderRadius: BorderRadius.circular(10),
      ),
      child: StreamBuilder<PlayerState>(
        stream: player?.playerStateStream,
        builder: (context, estado) {
          final tocando = estado.data?.playing ?? false;
          final carregando = estado.data?.processingState == ProcessingState.loading ||
              estado.data?.processingState == ProcessingState.buffering;
          return Row(
            children: [
              IconButton(
                onPressed: _alternar,
                tooltip: tocando ? 'Pausar' : 'Ouvir mensagem de voz',
                icon: carregando
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Icon(
                        tocando ? Icons.pause_circle_filled_rounded : Icons.play_circle_fill_rounded,
                        size: 32,
                        color: cores.primary,
                      ),
              ),
              Expanded(
                child: StreamBuilder<Duration>(
                  stream: player?.positionStream,
                  builder: (context, posicao) {
                    final total = player?.duration ?? Duration.zero;
                    final agora = posicao.data ?? Duration.zero;
                    final fracao = total.inMilliseconds == 0
                        ? 0.0
                        : (agora.inMilliseconds / total.inMilliseconds).clamp(0.0, 1.0);
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        LinearProgressIndicator(
                          value: fracao,
                          minHeight: 3,
                          backgroundColor: cores.outline,
                        ),
                        const SizedBox(height: 6),
                        Text(
                          _falhou
                              ? 'Não deu para tocar. Toque de novo.'
                              : total == Duration.zero
                                  ? 'Mensagem de voz'
                                  : '${Formatos.duracao(agora.inSeconds)} / '
                                      '${Formatos.duracao(total.inSeconds)}',
                          style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant),
                        ),
                      ],
                    );
                  },
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

/// Anexo ainda na fila local: mostra que os bytes estão guardados e vão subir.
class _AnexoPendente extends StatelessWidget {
  const _AnexoPendente({required this.item});

  final ItemDaConversa item;

  @override
  Widget build(BuildContext context) {
    final pendente = item.pendente!;
    final ehAudio = pendente.anexoMime?.startsWith('audio/') ?? false;
    final tamanho = (pendente.anexoBytes!.length / 1024).round();
    // Fica dentro da bolha do cliente (azul-claro): a cor acompanha o texto dela.
    final cor = Theme.of(context).colorScheme.onPrimaryContainer;

    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: cor.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            ehAudio ? Icons.mic_rounded : Icons.photo_rounded,
            size: 18,
            color: cor,
          ),
          const SizedBox(width: 8),
          Text(
            ehAudio && pendente.duracaoSegundos != null
                ? 'Áudio · ${Formatos.duracao(pendente.duracaoSegundos!)}'
                : 'Foto · $tamanho KB',
            style: TextStyle(fontSize: 12, color: cor),
          ),
          if (tamanho * 1024 > Ambiente.limiteAutomaticoDeBytes) ...[
            const SizedBox(width: 8),
            Icon(Icons.cloud_upload_outlined, size: 14, color: cor.withValues(alpha: 0.7)),
          ],
        ],
      ),
    );
  }
}
