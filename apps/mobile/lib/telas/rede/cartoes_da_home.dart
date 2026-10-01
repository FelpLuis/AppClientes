import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/contratos.g.dart';
import '../../estado/servicos_estado.dart';
import '../../estado/velocidade_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import 'servicos_conhecidos.dart';
import 'tela_servicos.dart';
import 'tela_velocidade.dart';

/// "Caiu para todo mundo?" na home: os logos dos apps mais usados, cada um com o seu
/// ponto de status, e a frase que resume. O toque abre a tela completa, com os
/// detalhes e o caminho para as reclamações no Downdetector.
///
/// O status é verificado pelo servidor da UpDown (ver `TelaServicos`). Sem ele — API
/// fora, sem rede —, o cartão continua levando à tela, onde os links funcionam.
class CartaoDoDowndetector extends StatelessWidget {
  const CartaoDoDowndetector({super.key});

  /// Quantos logos cabem na linha do cartão; o resto está na tela completa.
  static const _naHome = 6;

  @override
  Widget build(BuildContext context) {
    final estado = context.watch<ServicosEstado>();
    final cores = Theme.of(context).colorScheme;
    final problemas = estado.comProblema;

    final resumo = switch (null) {
      _ when estado.painel?.atualizadoEm == null && estado.carregando => 'Verificando os apps mais usados…',
      _ when estado.painel?.atualizadoEm == null => 'Veja se WhatsApp, Instagram e outros estão no ar.',
      _ when estado.painel!.checagemComProblema => 'Não conseguimos verificar agora. Toque para ver.',
      _ when problemas.isEmpty => 'WhatsApp, Instagram e outros respondendo à nossa rede.',
      _ when problemas.length == 1 => '${problemas.first.nome}: ${_rotulo(problemas.first)}.',
      _ => '${problemas.length} apps com problema agora.',
    };

    return Semantics(
      button: true,
      label: 'Caiu para todo mundo? $resumo Abre o status dos apps.',
      excludeSemantics: true,
      child: CartaoTocavel(
        aoTocar: () => Navigator.of(context).push(
          MaterialPageRoute<void>(builder: (_) => const TelaServicos()),
        ),
        borda: problemas.isNotEmpty ? NocTokens.atencao.withValues(alpha: 0.6) : null,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const IconeEmCaixa(Icons.travel_explore_rounded, cor: NocTokens.atalhoVermelho, tamanho: 42),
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
                      Text(resumo, style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant)),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: cores.onSurfaceVariant),
              ],
            ),
            const SizedBox(height: 14),
            // Espalhados na largura: seis logos com o ponto de status no canto.
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                for (final s in servicosConhecidos.take(_naHome))
                  _LogoComStatus(servico: s, status: estado.statusDe(s.id)),
              ],
            ),
          ],
        ),
      ),
    );
  }

  static String _rotulo(StatusDeServico s) =>
      s.situacao == StatusDeServicoSituacao.fora ? 'fora do ar' : 'com instabilidade';
}

class _LogoComStatus extends StatelessWidget {
  const _LogoComStatus({required this.servico, required this.status});

  final ServicoConhecido servico;
  final StatusDeServico? status;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final situacao = status?.situacao;
    final visual = visualDaSituacao(situacao, cores);
    return Stack(
      clipBehavior: Clip.none,
      children: [
        LogoDoServico(servico: servico, tamanho: 40),
        if (situacao != null && situacao != StatusDeServicoSituacao.semDados)
          Positioned(
            right: -3,
            bottom: -3,
            child: Container(
              padding: const EdgeInsets.all(2),
              decoration: BoxDecoration(color: cores.surface, shape: BoxShape.circle),
              child: PontoDeStatus(
                cor: visual.cor,
                tamanho: 9,
                pulsando: situacao != StatusDeServicoSituacao.online,
              ),
            ),
          ),
      ],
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
                const IconeEmCaixa(Icons.speed_rounded, cor: NocTokens.atalhoAzulMedio, tamanho: 42),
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
