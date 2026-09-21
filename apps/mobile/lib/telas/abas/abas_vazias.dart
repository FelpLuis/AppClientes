import 'package:flutter/material.dart';

import '../comum/widgets.dart';

/// As abas que ainda não existem.
///
/// Estado vazio com alguma dignidade, nunca tela branca: o cliente precisa entender
/// que aquilo vai existir, não achar que o app quebrou. Clube e Vídeos chegam na
/// sessão 5; Perfil ganha conteúdo real na sessão 4.
class AbaClube extends StatelessWidget {
  const AbaClube({super.key});

  @override
  Widget build(BuildContext context) {
    return const EstadoVazio(
      icone: Icons.local_offer_outlined,
      titulo: 'Clube de vantagens',
      descricao: 'Descontos em comércios do seu bairro, só para quem é assinante. '
          'Estamos fechando as primeiras parcerias.',
    );
  }
}

class AbaVideos extends StatelessWidget {
  const AbaVideos({super.key});

  @override
  Widget build(BuildContext context) {
    return const EstadoVazio(
      icone: Icons.play_circle_outline_rounded,
      titulo: 'Vídeos e manual',
      descricao: 'Como reiniciar o aparelho, melhorar o sinal do Wi-Fi e entender a '
          'fatura — em vídeos curtos. Em produção.',
    );
  }
}
