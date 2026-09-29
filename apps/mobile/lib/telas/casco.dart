import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../estado/chamados_estado.dart';
import 'abas/aba_perfil.dart';
import 'atendimento/aba_atendimento.dart';
import 'clube/aba_clube.dart';
import 'conteudo/aba_videos.dart';
import 'inicio/tela_inicio.dart';

/// Barra inferior: Início · Atendimento · Clube · Vídeos · Perfil (§13.2).
class Casco extends StatefulWidget {
  const Casco({super.key});

  static const abaInicio = 0;
  static const abaAtendimento = 1;
  static const abaClube = 2;
  static const abaVideos = 3;
  static const abaPerfil = 4;

  /// Troca de aba a partir de qualquer tela dentro do casco — a campanha da home que
  /// leva ao Clube usa isto. Use as constantes `aba*`, não o número: a ordem já mudou
  /// uma vez (Atendimento entrou em segundo) e número solto erra em silêncio.
  static void irParaAba(BuildContext context, int aba) =>
      context.findAncestorStateOfType<_CascoState>()?._irPara(aba);

  @override
  State<Casco> createState() => _CascoState();
}

class _CascoState extends State<Casco> {
  int _aba = Casco.abaInicio;

  void _irPara(int aba) => setState(() => _aba = aba);

  @override
  Widget build(BuildContext context) {
    final naoLidas = context.watch<ChamadosEstado>().naoLidas;

    return Scaffold(
      body: SafeArea(
        // Toda aba abre com um topo navy que vai por baixo da barra de status e cuida
        // do recuo (`CabecalhoDaAba`, ou o topo da home).
        top: false,
        // IndexedStack e nao um switch: ele preserva o estado de cada aba. Sem isso,
        // voltar para Inicio recarregaria a lista de chamados e perderia a rolagem.
        child: IndexedStack(
          index: _aba,
          children: const [
            TelaInicio(),
            AbaAtendimento(),
            AbaClube(),
            AbaVideos(),
            AbaPerfil(),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _aba,
        onDestinationSelected: (i) => setState(() => _aba = i),
        destinations: [
          const NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home_rounded),
            label: 'Início',
          ),
          // O contador de não lidas mora aqui, e não mais no Início: é nesta aba que
          // o cliente encontra a resposta do atendente.
          NavigationDestination(
            icon: Badge.count(
              count: naoLidas,
              isLabelVisible: naoLidas > 0,
              child: const Icon(Icons.chat_bubble_outline_rounded),
            ),
            selectedIcon: Badge.count(
              count: naoLidas,
              isLabelVisible: naoLidas > 0,
              child: const Icon(Icons.chat_bubble_rounded),
            ),
            label: 'Atendimento',
          ),
          const NavigationDestination(
            icon: Icon(Icons.local_offer_outlined),
            selectedIcon: Icon(Icons.local_offer_rounded),
            label: 'Clube',
          ),
          const NavigationDestination(
            icon: Icon(Icons.play_circle_outline_rounded),
            selectedIcon: Icon(Icons.play_circle_rounded),
            label: 'Vídeos',
          ),
          const NavigationDestination(
            icon: Icon(Icons.person_outline_rounded),
            selectedIcon: Icon(Icons.person_rounded),
            label: 'Perfil',
          ),
        ],
      ),
    );
  }
}
