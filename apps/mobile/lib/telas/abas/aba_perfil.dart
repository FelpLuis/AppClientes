import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../estado/sessao_estado.dart';
import '../../nucleo/ambiente.dart';
import '../comum/widgets.dart';

/// Perfil e privacidade.
///
/// O que existe aqui hoje é o que o cliente tem direito de ver sobre os próprios
/// dados. Autoatendimento (reiniciar aparelho, trocar senha do Wi-Fi, liberar 48 h)
/// é da sessão 4.
class AbaPerfil extends StatelessWidget {
  const AbaPerfil({super.key});

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final sessao = context.watch<SessaoEstado>();
    final cliente = sessao.sessao?.cliente;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    CircleAvatar(
                      radius: 26,
                      backgroundColor: cores.primaryContainer,
                      child: Icon(
                        sessao.ehEmpresa ? Icons.storefront_rounded : Icons.person_rounded,
                        color: cores.onPrimaryContainer,
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            cliente?.nome ?? '',
                            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            cliente?.documentoMascarado ?? '',
                            style: TextStyle(color: cores.onSurfaceVariant, fontSize: 13),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (sessao.ehEmpresa) ...[
                  const SizedBox(height: 14),
                  const SeloEmpresarial(),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),

        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(Icons.shield_outlined, size: 18, color: cores.primary),
                    const SizedBox(width: 8),
                    const Text(
                      'Seus dados',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                _Linha(
                  texto: 'Seu documento fica criptografado e o atendente só vê ele mascarado.',
                ),
                _Linha(
                  texto: 'Você vê as conversas dos últimos 90 dias aqui no app; '
                      'ao encerrar, pode receber a conversa inteira por e-mail.',
                ),
                _Linha(
                  texto: 'Toda ação sensível fica registrada e é auditável.',
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),

        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Em breve', style: TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 10),
                _Linha(texto: 'Reiniciar o aparelho e trocar a senha do Wi-Fi sem ligar.'),
                _Linha(texto: 'Liberar o sinal por 48 h quando a fatura atrasar.'),
                _Linha(texto: 'Indicar amigos e acompanhar o crédito na fatura.'),
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),

        OutlinedButton.icon(
          onPressed: () async {
            final confirmou = await showDialog<bool>(
              context: context,
              builder: (c) => AlertDialog(
                title: const Text('Sair da conta?'),
                content: const Text(
                  'Você vai precisar do código por e-mail para entrar de novo.',
                ),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.of(c).pop(false),
                    child: const Text('Ficar'),
                  ),
                  FilledButton(
                    onPressed: () => Navigator.of(c).pop(true),
                    child: const Text('Sair'),
                  ),
                ],
              ),
            );
            if (confirmou ?? false) await sessao.sair();
          },
          icon: const Icon(Icons.logout_rounded),
          label: const Text('Sair da conta'),
          style: OutlinedButton.styleFrom(foregroundColor: cores.error),
        ),
        const SizedBox(height: 20),
        Center(
          child: Text(
            'UpDown Internet · versão ${Ambiente.versaoApp}',
            style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant),
          ),
        ),
      ],
    );
  }
}

class _Linha extends StatelessWidget {
  const _Linha({required this.texto});

  final String texto;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            margin: const EdgeInsets.only(top: 7),
            width: 5,
            height: 5,
            decoration: BoxDecoration(color: cores.primary, shape: BoxShape.circle),
          ),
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
