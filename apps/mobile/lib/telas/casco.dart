import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../estado/chamados_estado.dart';
import 'abas/aba_perfil.dart';
import 'clube/aba_clube.dart';
import 'conteudo/aba_videos.dart';
import 'inicio/tela_inicio.dart';

/// Barra inferior: Início · Clube · Vídeos · Perfil (§13.2).
class Casco extends StatefulWidget {
  const Casco({super.key});

  @override
  State<Casco> createState() => _CascoState();
}

class _CascoState extends State<Casco> {
  int _aba = 0;

  @override
  Widget build(BuildContext context) {
    final naoLidas = context.watch<ChamadosEstado>().naoLidas;

    return Scaffold(
      body: SafeArea(
        // IndexedStack e nao um switch: ele preserva o estado de cada aba. Sem isso,
        // voltar para Inicio recarregaria a lista de chamados e perderia a rolagem.
        child: IndexedStack(
          index: _aba,
          children: const [
            TelaInicio(),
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
          NavigationDestination(
            icon: Badge.count(
              count: naoLidas,
              isLabelVisible: naoLidas > 0,
              child: const Icon(Icons.home_outlined),
            ),
            selectedIcon: Badge.count(
              count: naoLidas,
              isLabelVisible: naoLidas > 0,
              child: const Icon(Icons.home_rounded),
            ),
            label: 'Início',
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
