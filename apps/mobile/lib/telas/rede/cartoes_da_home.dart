import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../estado/velocidade_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import 'tela_velocidade.dart';

/// Um serviço com página no Downdetector.
class ServicoNoDowndetector {
  const ServicoNoDowndetector(this.nome, this.caminho);

  final String nome;

  /// O trecho depois de `/fora-do-ar/`, como está no próprio site.
  final String caminho;

  Uri get endereco => Uri.parse('${CartaoDoDowndetector.site}fora-do-ar/$caminho/');
}

/// Downdetector na home: "caiu para todo mundo ou é aqui?".
///
/// É o site de verdade, aberto no navegador do sistema — o Downdetector não tem API
/// gratuita e bloqueia leitura automática, então o app não mostra dado dele: leva o
/// cliente até lá. A UpDown não tem página no site; o que o cliente mais confunde com
/// "a internet caiu" é o WhatsApp ou o Instagram fora do ar, e é isso que os atalhos
/// cobrem.
///
/// Os links ficam no app e não vêm da API de propósito: o cartão precisa funcionar
/// justamente quando alguma coisa está fora do ar.
class CartaoDoDowndetector extends StatelessWidget {
  const CartaoDoDowndetector({super.key});

  static const site = 'https://downdetector.com.br/';

  /// Caminhos conferidos na página inicial do downdetector.com.br em 24/09/2026.
  static const servicos = [
    ServicoNoDowndetector('WhatsApp', 'whatsapp'),
    ServicoNoDowndetector('Instagram', 'instagram'),
    ServicoNoDowndetector('YouTube', 'youtube'),
    ServicoNoDowndetector('Netflix', 'netflix'),
    ServicoNoDowndetector('Google', 'google'),
    ServicoNoDowndetector('TikTok', 'tiktok'),
    ServicoNoDowndetector('Pix', 'pix'),
    ServicoNoDowndetector('Free Fire', 'free-fire'),
  ];

  Future<void> _abrir(BuildContext context, Uri endereco) async {
    // Navegador do sistema, nunca WebView (§11): uma página de fora não convive com a
    // sessão do app.
    final ok = await launchUrl(endereco, mode: LaunchMode.externalApplication)
        .catchError((_) => false);
    if (!ok && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Não consegui abrir o navegador deste aparelho.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Material(
      color: cores.surface,
      borderRadius: BorderRadius.circular(NocTokens.raio),
      elevation: NocTokens.elevacao(cores),
      shadowColor: NocTokens.corDaSombra,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(NocTokens.raio),
          border: Border.all(color: NocTokens.borda(cores)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Semantics(
              button: true,
              label: 'Downdetector. Veja se um aplicativo ou site caiu para todo mundo. '
                  'Abre no navegador.',
              excludeSemantics: true,
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: () => _abrir(context, Uri.parse(site)),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: NocTokens.alvoMinimo),
                  child: Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: cores.primaryContainer,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Icon(Icons.travel_explore_rounded, color: cores.onPrimaryContainer),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'Caiu para todo mundo?',
                              style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              'Veja no Downdetector se o problema é no aplicativo, não na sua internet.',
                              style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Icon(Icons.open_in_new_rounded, size: 18, color: cores.onSurfaceVariant),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final s in servicos)
                  ActionChip(
                    label: Text(s.nome),
                    tooltip: '${s.nome} no Downdetector',
                    onPressed: () => _abrir(context, s.endereco),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              'Abre o site do Downdetector no seu navegador.',
              style: TextStyle(fontSize: 11.5, color: cores.onSurfaceVariant),
            ),
          ],
        ),
      ),
    );
  }
}

/// Atalho do teste de velocidade, com o último resultado deste aparelho.
class CartaoDeVelocidade extends StatelessWidget {
  const CartaoDeVelocidade({super.key});

  @override
  Widget build(BuildContext context) {
    final ultimo = context.watch<VelocidadeEstado>().ultimo;
    final cores = Theme.of(context).colorScheme;

    final subtitulo = ultimo == null
        ? 'Veja se a velocidade do seu plano está chegando.'
        : '↓ ${ultimo.downloadMbps.round()}  ↑ ${ultimo.uploadMbps.round()} Mbps · ${ultimo.pingMs} ms\n'
            'Último teste: ${Formatos.quando(ultimo.medidoEm).toLowerCase()}';

    return Semantics(
      button: true,
      label: ultimo == null
          ? 'Teste de velocidade. Medir agora.'
          : 'Teste de velocidade. Último: ${ultimo.downloadMbps.round()} megabits de download '
              'e ${ultimo.uploadMbps.round()} de upload. Medir de novo.',
      excludeSemantics: true,
      child: Material(
        color: cores.surface,
        borderRadius: BorderRadius.circular(NocTokens.raio),
        elevation: NocTokens.elevacao(cores),
        shadowColor: NocTokens.corDaSombra,
        child: InkWell(
          borderRadius: BorderRadius.circular(NocTokens.raio),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const TelaVelocidade()),
          ),
          child: Container(
            constraints: const BoxConstraints(minHeight: NocTokens.alvoMinimo),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(NocTokens.raio),
              border: Border.all(color: NocTokens.borda(cores)),
            ),
            child: Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: cores.primaryContainer,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(Icons.speed_rounded, color: cores.onPrimaryContainer),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Teste de velocidade',
                        style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        subtitulo,
                        style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: cores.primary,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    'Medir',
                    style: TextStyle(
                      color: cores.onPrimary,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
