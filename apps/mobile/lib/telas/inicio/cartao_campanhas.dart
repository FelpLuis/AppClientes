import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../estado/chamados_estado.dart';
import '../../nucleo/tema.dart';
import '../casco.dart';
import '../sorteio/tela_sorteio.dart';

/// Cartão "Campanhas ativas" da home.
///
/// Mostra, em carrossel, as imagens publicadas pelo painel web: sorteio em andamento,
/// campanha de marketing e aviso de manutenção. A arte vem pronta — o app não escreve
/// nada por cima dela; o título da campanha vira o texto do leitor de tela.
///
/// Sem campanha no ar, o cartão some. Um cartão vazio na home ocuparia o lugar mais
/// nobre da tela para dizer "nada".
class CartaoDeCampanhas extends StatefulWidget {
  const CartaoDeCampanhas({super.key});

  /// Proporção da arte, a mesma que o painel pede ao subir a imagem.
  static const proporcao = 16 / 9;

  @override
  State<CartaoDeCampanhas> createState() => _CartaoDeCampanhasState();
}

class _CartaoDeCampanhasState extends State<CartaoDeCampanhas> {
  final _paginas = PageController();
  Timer? _giro;
  int _atual = 0;
  int _quantidade = 0;

  @override
  void dispose() {
    _giro?.cancel();
    _paginas.dispose();
    super.dispose();
  }

  /// Gira sozinho a cada 6 s. Para de girar quando o cliente toca — quem está lendo
  /// um aviso de manutenção não pode ter o texto trocado debaixo do dedo.
  void _girar(int quantidade) {
    if (quantidade == _quantidade) return;
    _quantidade = quantidade;
    _giro?.cancel();
    if (quantidade < 2) return;
    // Quem pediu menos movimento no sistema não recebe carrossel andando sozinho.
    if (MediaQuery.of(context).disableAnimations) return;
    _giro = Timer.periodic(const Duration(seconds: 6), (_) {
      if (!_paginas.hasClients) return;
      final proxima = (_atual + 1) % quantidade;
      _paginas.animateToPage(
        proxima,
        duration: const Duration(milliseconds: 420),
        curve: Curves.easeOutCubic,
      );
    });
  }

  void _pararDeGirar() {
    _giro?.cancel();
    _giro = null;
  }

  Future<void> _tocar(CampanhaDoApp c) async {
    _pararDeGirar();
    switch (c.acao) {
      case CampanhaDoAppAcao.sorteio:
        await Navigator.of(context).push(
          MaterialPageRoute<void>(builder: (_) => TelaSorteio(api: context.read<Api>())),
        );
      case CampanhaDoAppAcao.clube:
        Casco.irParaAba(context, Casco.abaClube);
      case CampanhaDoAppAcao.link:
        final link = c.link;
        if (link == null) return;
        // Navegador do sistema, nunca WebView (§11).
        final ok = await launchUrl(Uri.parse(link), mode: LaunchMode.externalApplication)
            .catchError((_) => false);
        if (!ok && mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Não consegui abrir o navegador deste aparelho.')),
          );
        }
      case CampanhaDoAppAcao.nenhuma:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final campanhas = context.watch<ChamadosEstado>().campanhas;
    final cores = Theme.of(context).colorScheme;

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _girar(campanhas.length);
    });

    if (campanhas.isEmpty) return const SizedBox.shrink();

    final atual = campanhas[_atual.clamp(0, campanhas.length - 1)];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text(
              'Campanhas ativas',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
            ),
            const Spacer(),
            if (campanhas.length > 1)
              Text(
                '${_atual + 1} de ${campanhas.length}',
                style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
              ),
          ],
        ),
        const SizedBox(height: 10),
        ClipRRect(
          borderRadius: BorderRadius.circular(NocTokens.raio),
          child: AspectRatio(
            aspectRatio: CartaoDeCampanhas.proporcao,
            child: Listener(
              onPointerDown: (_) => _pararDeGirar(),
              child: PageView.builder(
                controller: _paginas,
                itemCount: campanhas.length,
                onPageChanged: (i) => setState(() => _atual = i),
                itemBuilder: (context, i) => _Slide(
                  campanha: campanhas[i],
                  aoTocar: () => _tocar(campanhas[i]),
                ),
              ),
            ),
          ),
        ),
        if (atual.subtitulo != null && atual.subtitulo!.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text(
            atual.subtitulo!,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant, height: 1.35),
          ),
        ],
        if (campanhas.length > 1) ...[
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < campanhas.length; i++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  width: i == _atual ? 18 : 6,
                  height: 6,
                  decoration: BoxDecoration(
                    color: i == _atual ? cores.primary : cores.outline,
                    borderRadius: BorderRadius.circular(999),
                  ),
                ),
            ],
          ),
        ],
      ],
    );
  }
}

class _Slide extends StatelessWidget {
  const _Slide({required this.campanha, required this.aoTocar});

  final CampanhaDoApp campanha;
  final VoidCallback aoTocar;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final tocavel = campanha.acao != CampanhaDoAppAcao.nenhuma;
    final (rotulo, icone, cor) = switch (campanha.tipo) {
      CampanhaDoAppTipo.sorteio => ('Sorteio', Icons.card_giftcard_rounded, NocTokens.brandPurple),
      CampanhaDoAppTipo.marketing => ('Novidade', Icons.campaign_rounded, NocTokens.brandUp),
      CampanhaDoAppTipo.manutencao => ('Manutenção', Icons.build_rounded, const Color(0xFFFFB020)),
    };

    return Semantics(
      button: tocavel,
      image: !tocavel,
      label: '$rotulo. ${campanha.titulo}'
          '${campanha.subtitulo != null ? '. ${campanha.subtitulo}' : ''}',
      excludeSemantics: true,
      child: Material(
        color: cores.surfaceContainerHighest,
        child: InkWell(
          onTap: tocavel ? aoTocar : null,
          child: Stack(
            fit: StackFit.expand,
            children: [
              Image.network(
                campanha.imagemUrl,
                fit: BoxFit.cover,
                loadingBuilder: (context, filho, progresso) => progresso == null
                    ? filho
                    : Center(
                        child: SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2, color: cores.primary),
                        ),
                      ),
                errorBuilder: (context, _, _) => Center(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      campanha.titulo,
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
              ),
              Positioned(
                left: 10,
                top: 10,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.55),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(icone, size: 13, color: cor),
                      const SizedBox(width: 5),
                      Text(
                        rotulo,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
