import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../comum/widgets.dart';
import 'tela_artigo.dart';

/// Vídeos e manual (§11).
///
/// As duas coisas moram na mesma aba porque respondem à mesma pergunta — "como eu
/// faço isso?" — e separá-las obrigaria o cliente a adivinhar em qual formato a
/// resposta dele foi escrita.
///
/// A busca é do MANUAL, não dos vídeos: três vídeos cabem na tela e não precisam de
/// busca; dezenas de artigos precisam.
class AbaVideos extends StatefulWidget {
  const AbaVideos({super.key});

  @override
  State<AbaVideos> createState() => _AbaVideosState();
}

class _AbaVideosState extends State<AbaVideos> {
  List<VideoDoApp> _videos = [];
  List<ArtigoDoManual> _artigos = [];
  String? _erro;
  bool _carregando = true;
  final _busca = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _carregar());
  }

  @override
  void dispose() {
    _busca.dispose();
    super.dispose();
  }

  Future<void> _carregar() async {
    final api = context.read<Api>();
    try {
      final texto = _busca.text.trim();
      final r = await Future.wait([
        api.videos(),
        api.manual(busca: texto.length >= 2 ? texto : null),
      ]);
      if (!mounted) return;
      setState(() {
        _videos = r[0] as List<VideoDoApp>;
        _artigos = r[1] as List<ArtigoDoManual>;
        _erro = null;
        _carregando = false;
      });
    } on ErroDaApi catch (e) {
      if (mounted) setState(() => (_erro = e.mensagem, _carregando = false));
    } catch (_) {
      if (mounted) setState(() => (_erro = 'Não deu para carregar agora.', _carregando = false));
    }
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    if (_carregando) return const Center(child: CircularProgressIndicator());

    return RefreshIndicator(
      onRefresh: _carregar,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: [
          Text(
            'Vídeos e manual',
            style: Theme.of(context)
                .textTheme
                .headlineSmall
                ?.copyWith(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),
          if (_erro != null) ...[
            FaixaDeErro(mensagem: _erro!, aoTentar: _carregar),
            const SizedBox(height: 12),
          ],

          if (_videos.isNotEmpty) ...[
            const Text('Em vídeo', style: TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            SizedBox(
              height: 168,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _videos.length,
                separatorBuilder: (_, _) => const SizedBox(width: 12),
                itemBuilder: (_, i) => _CartaoDeVideo(video: _videos[i]),
              ),
            ),
            const SizedBox(height: 20),
          ],

          const Text('Manual do assinante', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          TextField(
            controller: _busca,
            onSubmitted: (_) => _carregar(),
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              hintText: 'Buscar no manual',
              prefixIcon: const Icon(Icons.search),
              suffixIcon: _busca.text.isEmpty
                  ? null
                  : IconButton(
                      icon: const Icon(Icons.close),
                      onPressed: () {
                        _busca.clear();
                        _carregar();
                      },
                    ),
              border: const OutlineInputBorder(),
              isDense: true,
            ),
          ),
          const SizedBox(height: 12),
          if (_artigos.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 24),
              child: EstadoVazio(
                icone: Icons.menu_book_outlined,
                titulo: 'Nada encontrado',
                descricao: _busca.text.isEmpty
                    ? 'O manual ainda está sendo escrito.'
                    : 'Nenhum artigo com esse termo. Tente outra palavra — ou fale com a gente '
                        'pelo chat, que a gente responde e escreve o artigo depois.',
              ),
            ),
          for (final a in _artigos)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                title: Text(a.titulo, style: const TextStyle(fontWeight: FontWeight.w600)),
                subtitle: Text(a.resumo, style: TextStyle(color: cores.onSurfaceVariant)),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => TelaArtigo(api: context.read<Api>(), slug: a.slug),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _CartaoDeVideo extends StatelessWidget {
  const _CartaoDeVideo({required this.video});

  final VideoDoApp video;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return SizedBox(
      width: 220,
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => _abrir(context),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                height: 90,
                width: double.infinity,
                color: cores.primaryContainer,
                child: Icon(
                  video.liberado ? Icons.play_circle_fill : Icons.lock_outline,
                  size: 40,
                  color: cores.onPrimaryContainer,
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      video.titulo,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _duracao(video.duracaoSegundos),
                      style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _abrir(BuildContext context) async {
    // Contrato inativo: a tela diz o motivo em vez de o vídeo simplesmente não abrir.
    if (!video.liberado) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(video.motivoDoBloqueio ?? 'Vídeo indisponível.')),
      );
      return;
    }

    final api = context.read<Api>();
    try {
      final acesso = await api.acessoAoVideo(video.id);
      if (!context.mounted) return;
      // TODO(sessão 6): o player de HLS entra aqui. Hoje a tela mostra que o acesso
      // foi concedido, com a marca d'água e o prazo — o que é demonstrável e honesto.
      // Fingir um player que toca um arquivo que ainda não existe seria mock sem selo.
      showDialog<void>(
        context: context,
        builder: (_) => AlertDialog(
          title: Text(video.titulo),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Acesso liberado para este aparelho.'),
              const SizedBox(height: 12),
              Text('Marca d\'água: ${acesso.marcaDagua}'),
              Text('O link vale ${acesso.expiraEmSegundos ~/ 60} minutos.'),
              const SizedBox(height: 12),
              const Text(
                'O player entra na próxima sessão. O vídeo é privado: o link identifica '
                'esta instalação do app e expira em minutos.',
                style: TextStyle(fontSize: 12),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Entendi'),
            ),
          ],
        ),
      );
    } on ErroDaApi catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.mensagem)));
      }
    }
  }
}

String _duracao(int segundos) {
  final m = segundos ~/ 60;
  final s = segundos % 60;
  return '$m min ${s.toString().padLeft(2, '0')}s';
}
