import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../dados/contratos.g.dart';

/// O cupom, em tela cheia (§10).
///
/// Três decisões que vêm do balcão, não da tela:
///
///  1. **O QR e o código aparecem juntos.** A câmera do caixa falha — luz, tela
///     riscada, celular velho. Quem só tem QR fica sem saída; o código digitável é o
///     plano B que evita "então não dá para usar".
///  2. **O brilho não é aumentado automaticamente.** Seria útil para a leitura, mas
///     mexer no brilho do aparelho de alguém sem avisar é intrusivo; o cliente que
///     precisar ajusta.
///  3. **Toque no código copia.** Ditar dez caracteres por telefone erra; colar não.
Future<void> mostrarCupom(BuildContext context, Cupom cupom) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _FolhaDeCupom(cupom: cupom),
  );
}

class _FolhaDeCupom extends StatelessWidget {
  const _FolhaDeCupom({required this.cupom});

  final Cupom cupom;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final usado = cupom.resgatadoEm != null;

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(24, 20, 24, 32),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(cupom.parceiro, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 2),
          Text(
            cupom.oferta,
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 4),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(
              color: cores.primary,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              cupom.selo,
              style: TextStyle(color: cores.onPrimary, fontWeight: FontWeight.w800),
            ),
          ),
          const SizedBox(height: 24),

          if (usado)
            Column(
              children: [
                Icon(Icons.check_circle, size: 64, color: cores.onSurfaceVariant),
                const SizedBox(height: 8),
                Text(
                  'Cupom já usado',
                  style: TextStyle(fontWeight: FontWeight.bold, color: cores.onSurfaceVariant),
                ),
                Text(
                  'em ${_dataHora(cupom.resgatadoEm!)}'
                  '${cupom.resgatadoPor != null ? ' · ${cupom.resgatadoPor}' : ''}',
                  style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant),
                ),
              ],
            )
          else ...[
            // Fundo branco fixo, mesmo no tema escuro: leitor de QR precisa de
            // contraste claro/escuro na ordem certa, e um QR invertido não é lido
            // por boa parte dos aplicativos de caixa.
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
              ),
              child: QrImageView(
                data: cupom.qr,
                version: QrVersions.auto,
                size: 220,
                backgroundColor: Colors.white,
                // Correção alta: a tela do cliente vai estar com o dedo em cima,
                // arranhada e sob a luz do balcão.
                errorCorrectionLevel: QrErrorCorrectLevel.H,
              ),
            ),
            const SizedBox(height: 20),
            Text('ou informe o código', style: TextStyle(color: cores.onSurfaceVariant)),
            const SizedBox(height: 6),
            InkWell(
              onTap: () async {
                await Clipboard.setData(ClipboardData(text: cupom.codigo));
                if (context.mounted) {
                  ScaffoldMessenger.of(context)
                      .showSnackBar(const SnackBar(content: Text('Código copiado.')));
                }
              },
              borderRadius: BorderRadius.circular(12),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
                decoration: BoxDecoration(
                  color: cores.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SelectableText(
                      cupom.codigo,
                      style: const TextStyle(
                        fontFamily: 'monospace',
                        fontSize: 22,
                        fontWeight: FontWeight.bold,
                        letterSpacing: 1.5,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Icon(Icons.copy, size: 18, color: cores.onSurfaceVariant),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              'Vale até ${_dataHora(cupom.expiraEm)}',
              style: TextStyle(color: cores.onSurfaceVariant),
            ),
          ],

          const SizedBox(height: 24),
          Align(
            alignment: Alignment.centerLeft,
            child: Text(
              'Regras',
              style: TextStyle(fontWeight: FontWeight.bold, color: cores.onSurfaceVariant),
            ),
          ),
          const SizedBox(height: 4),
          Align(alignment: Alignment.centerLeft, child: Text(cupom.regrasMd)),
          const SizedBox(height: 16),
          // O que o parceiro vê é dito ao cliente, não escondido numa política de
          // privacidade. É a promessa do §10, e ela vale dos dois lados do balcão.
          Row(
            children: [
              Icon(Icons.lock_outline, size: 16, color: cores.onSurfaceVariant),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'O parceiro vê apenas seu primeiro nome e este código.',
                  style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

String _dataHora(DateTime quando) {
  final d = quando.toLocal();
  final dd = d.day.toString().padLeft(2, '0');
  final mm = d.month.toString().padLeft(2, '0');
  final hh = d.hour.toString().padLeft(2, '0');
  final mi = d.minute.toString().padLeft(2, '0');
  return '$dd/$mm, $hh:$mi';
}
