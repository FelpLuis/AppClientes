import 'package:flutter/material.dart';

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

    return Align(
      alignment: meu ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
        margin: const EdgeInsets.symmetric(vertical: 3, horizontal: 12),
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 8),
        decoration: BoxDecoration(
          color: falhou
              ? cores.errorContainer
              : meu
                  ? cores.primary
                  : cores.surface,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(16),
            topRight: const Radius.circular(16),
            bottomLeft: Radius.circular(meu ? 16 : 4),
            bottomRight: Radius.circular(meu ? 4 : 16),
          ),
          border: meu ? null : Border.all(color: cores.outline),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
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
                          ? Colors.white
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
                    color: falhou
                        ? cores.onErrorContainer
                        : meu
                            ? Colors.white.withValues(alpha: 0.75)
                            : cores.onSurfaceVariant,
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
      ),
    );
  }
}

class _MarcaDeEstado extends StatelessWidget {
  const _MarcaDeEstado({required this.estado});

  final EstadoDeEnvio estado;

  @override
  Widget build(BuildContext context) {
    final (icone, cor, rotulo) = switch (estado) {
      EstadoDeEnvio.pendente => (Icons.schedule_rounded, Colors.white70, 'aguardando rede'),
      EstadoDeEnvio.enviando => (Icons.more_horiz_rounded, Colors.white70, 'enviando'),
      EstadoDeEnvio.enviada => (Icons.check_rounded, Colors.white70, 'enviada'),
      EstadoDeEnvio.entregue => (Icons.done_all_rounded, Colors.white70, 'entregue'),
      EstadoDeEnvio.lida => (Icons.done_all_rounded, NocTokens.brandUp, 'lida'),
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
        border: Border.all(color: cores.outline),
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

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(Icons.attach_file_rounded, size: 16, color: cores.onSurfaceVariant),
        const SizedBox(width: 6),
        Text('Anexo', style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant)),
      ],
    );
  }
}

/// Áudio com play e duração. A transcrição (§13.5) chega na sessão 6, junto com a IA.
class _Audio extends StatelessWidget {
  const _Audio({required this.url});

  final String? url;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Container(
      constraints: const BoxConstraints(minWidth: 180),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: cores.surfaceContainerHighest.withValues(alpha: 0.6),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.play_circle_fill_rounded, size: 30, color: cores.primary),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(height: 3, color: cores.outline),
                const SizedBox(height: 6),
                Text(
                  'Mensagem de voz',
                  style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant),
                ),
              ],
            ),
          ),
        ],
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

    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            ehAudio ? Icons.mic_rounded : Icons.photo_rounded,
            size: 18,
            color: Colors.white,
          ),
          const SizedBox(width: 8),
          Text(
            ehAudio && pendente.duracaoSegundos != null
                ? 'Áudio · ${Formatos.duracao(pendente.duracaoSegundos!)}'
                : 'Foto · $tamanho KB',
            style: const TextStyle(fontSize: 12, color: Colors.white),
          ),
          if (tamanho * 1024 > Ambiente.limiteAutomaticoDeBytes) ...[
            const SizedBox(width: 8),
            const Icon(Icons.cloud_upload_outlined, size: 14, color: Colors.white70),
          ],
        ],
      ),
    );
  }
}
