import 'package:flutter/material.dart';

import '../../dados/contratos.g.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';

/// Confirmação da liberação de 48 h (§4.3).
///
/// O saldo já apareceu na tela antes — esta folha existe para o cliente confirmar
/// sabendo o que está gastando. A liberação é um recurso finito (3 por ano, e o
/// número ainda depende do Financeiro): tocar sem perceber que usou uma das três é o
/// tipo de coisa que vira reclamação no SAC dois meses depois.
Future<bool?> mostrarFolhaDeLiberacao(BuildContext context, SaldoDeLiberacao saldo) {
  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _FolhaDeLiberacao(saldo: saldo),
  );
}

class _FolhaDeLiberacao extends StatefulWidget {
  const _FolhaDeLiberacao({required this.saldo});

  final SaldoDeLiberacao saldo;

  @override
  State<_FolhaDeLiberacao> createState() => _FolhaDeLiberacaoState();
}

class _FolhaDeLiberacaoState extends State<_FolhaDeLiberacao> {
  bool _entendi = false;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final restantesDepois = widget.saldo.restantesNoAno - 1;

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.lock_open_rounded, color: cores.primary),
                const SizedBox(width: 10),
                const Expanded(
                  child: Text(
                    'Liberar o sinal por 48 horas',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18),
                  ),
                ),
                const SeloDemo(),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(false),
                  icon: const Icon(Icons.close_rounded),
                  tooltip: 'Fechar',
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              'Sua internet volta agora e fica ativa por 48 horas, para você ter tempo '
              'de pagar a fatura em atraso.',
              style: TextStyle(fontSize: 14, height: 1.5, color: cores.onSurfaceVariant),
            ),
            const SizedBox(height: 16),

            _Ponto(
              icone: Icons.confirmation_number_outlined,
              texto: restantesDepois == 0
                  ? 'Esta é a sua última liberação deste ano. Depois dela, só com o '
                      'pagamento em dia.'
                  : 'Depois desta, você fica com $restantesDepois '
                      '${restantesDepois == 1 ? 'liberação' : 'liberações'} '
                      'até o fim do período.',
            ),
            _Ponto(
              icone: Icons.schedule_rounded,
              texto: 'Passadas as 48 horas, o sinal é bloqueado de novo se a fatura '
                  'continuar em aberto.',
            ),
            _Ponto(
              icone: Icons.event_repeat_rounded,
              texto: 'A próxima liberação só fica disponível 30 dias depois desta.',
            ),

            const SizedBox(height: 8),
            CheckboxListTile(
              value: _entendi,
              onChanged: (v) => setState(() => _entendi = v ?? false),
              controlAffinity: ListTileControlAffinity.leading,
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text(
                restantesDepois == 0
                    ? 'Entendi que esta é a minha última liberação do ano'
                    : 'Entendi que vou usar uma das minhas '
                        '${widget.saldo.limiteAnual} liberações do ano',
                style: const TextStyle(fontSize: 13, height: 1.35, fontWeight: FontWeight.w600),
              ),
            ),
            const SizedBox(height: 6),
            SizedBox(
              width: double.infinity,
              height: NocTokens.alvoMinimo,
              child: FilledButton(
                onPressed: _entendi ? () => Navigator.of(context).pop(true) : null,
                child: const Text('Confirmar a liberação'),
              ),
            ),
            const SizedBox(height: 10),
            Text(
              'As regras de quantidade e carência ainda dependem da confirmação do '
              'Financeiro.',
              style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant, height: 1.4),
            ),
          ],
        ),
      ),
    );
  }
}

class _Ponto extends StatelessWidget {
  const _Ponto({required this.icone, required this.texto});

  final IconData icone;
  final String texto;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icone, size: 17, color: cores.primary),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              texto,
              style: TextStyle(fontSize: 13, height: 1.45, color: cores.onSurfaceVariant),
            ),
          ),
        ],
      ),
    );
  }
}
