import 'package:flutter/material.dart';

/// Confirmação em duas etapas do reinício do aparelho (§7).
///
/// Duas etapas e não uma porque a ação é destrutiva do ponto de vista do cliente:
/// ela derruba a internet da casa inteira por uns dois minutos — inclusive a chamada
/// de vídeo de outra pessoa, que não está olhando para esta tela. Um `AlertDialog`
/// com "OK" seria confirmado no reflexo.
///
/// A primeira etapa diz o que vai acontecer. A segunda pede o reconhecimento
/// explícito, e só então o botão liga. O `confirmado: true` que o app manda para a
/// API é o registro de que isto aconteceu — o servidor recusa o pedido sem ele.
Future<bool?> mostrarDialogoDeReinicio(BuildContext context) {
  return showDialog<bool>(
    context: context,
    builder: (_) => const _DialogoDeReinicio(),
  );
}

class _DialogoDeReinicio extends StatefulWidget {
  const _DialogoDeReinicio();

  @override
  State<_DialogoDeReinicio> createState() => _DialogoDeReinicioState();
}

class _DialogoDeReinicioState extends State<_DialogoDeReinicio> {
  int _etapa = 1;
  bool _entendi = false;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    if (_etapa == 1) {
      return AlertDialog(
        icon: Icon(Icons.restart_alt_rounded, size: 40, color: cores.primary),
        title: const Text('Reiniciar o aparelho?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Reiniciar resolve a maior parte das quedas e da lentidão.',
              style: TextStyle(height: 1.45),
            ),
            const SizedBox(height: 12),
            _Consequencia(
              icone: Icons.wifi_off_rounded,
              texto: 'A internet da sua casa cai por cerca de dois minutos.',
            ),
            _Consequencia(
              icone: Icons.devices_other_rounded,
              texto: 'Todos os aparelhos conectados perdem a conexão nesse tempo.',
            ),
            _Consequencia(
              icone: Icons.autorenew_rounded,
              texto: 'Ela volta sozinha — você não precisa fazer mais nada.',
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Agora não'),
          ),
          FilledButton(
            onPressed: () => setState(() => _etapa = 2),
            child: const Text('Continuar'),
          ),
        ],
      );
    }

    return AlertDialog(
      icon: Icon(Icons.warning_amber_rounded, size: 40, color: cores.error),
      title: const Text('Confirma o reinício?'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Se alguém na sua casa estiver em chamada de vídeo ou jogando agora, '
            'vai cair junto. Avise antes se for o caso.',
            style: TextStyle(height: 1.45),
          ),
          const SizedBox(height: 8),
          // O reconhecimento é um toque separado do botão de ação, e não um segundo
          // "OK" no mesmo lugar do primeiro: o dedo não confirma no automático.
          CheckboxListTile(
            value: _entendi,
            onChanged: (v) => setState(() => _entendi = v ?? false),
            controlAffinity: ListTileControlAffinity.leading,
            contentPadding: EdgeInsets.zero,
            dense: true,
            title: const Text(
              'Entendi que a internet vai cair',
              style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => setState(() => _etapa = 1),
          child: const Text('Voltar'),
        ),
        FilledButton(
          onPressed: _entendi ? () => Navigator.of(context).pop(true) : null,
          style: FilledButton.styleFrom(
            backgroundColor: cores.error,
            disabledBackgroundColor: cores.error.withValues(alpha: 0.35),
          ),
          child: const Text('Reiniciar agora'),
        ),
      ],
    );
  }
}

class _Consequencia extends StatelessWidget {
  const _Consequencia({required this.icone, required this.texto});

  final IconData icone;
  final String texto;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icone, size: 17, color: cores.onSurfaceVariant),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              texto,
              style: TextStyle(fontSize: 13, height: 1.4, color: cores.onSurfaceVariant),
            ),
          ),
        ],
      ),
    );
  }
}
