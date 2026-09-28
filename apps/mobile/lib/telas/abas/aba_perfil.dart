import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/api.dart';

import '../../estado/autoatendimento_estado.dart';
import '../../estado/sessao_estado.dart';
import '../../nucleo/ambiente.dart';
import '../comum/widgets.dart';
import '../conteudo/cartao_links.dart';
import '../conteudo/tela_planos.dart';
import '../ferramentas/tela_autoatendimento.dart';
import '../indicacao/tela_indicacao.dart';
import '../perfil/tela_trocar_senha.dart';

/// Perfil e privacidade.
///
/// O que existe aqui hoje é o que o cliente tem direito de ver sobre os próprios
/// dados, mais o atalho para o autoatendimento — que também está na home, porque é
/// lá que quem está sem internet procura primeiro.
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
          clipBehavior: Clip.antiAlias,
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
            leading: CircleAvatar(
              backgroundColor: cores.primaryContainer,
              child: Icon(Icons.build_rounded, color: cores.onPrimaryContainer),
            ),
            title: const Text(
              'Resolver sozinho',
              style: TextStyle(fontWeight: FontWeight.w700),
            ),
            subtitle: Text(
              'Reiniciar o aparelho, trocar a senha do Wi-Fi e liberar o sinal por 48 h.',
              style: TextStyle(fontSize: 12.5, height: 1.4, color: cores.onSurfaceVariant),
            ),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => const TelaAutoatendimento()),
            ),
          ),
        ),
        const SizedBox(height: 12),

        // Indique e ganhe (§12). Fica no Perfil, e não numa aba própria: o cliente
        // indica algumas vezes por ano, não toda semana. Uma aba fixa para algo raro
        // rouba espaço do que ele usa sempre.
        Card(
          clipBehavior: Clip.antiAlias,
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
            leading: CircleAvatar(
              backgroundColor: cores.primaryContainer,
              child: Icon(Icons.card_giftcard_rounded, color: cores.onPrimaryContainer),
            ),
            title: const Text(
              'Indique e ganhe',
              style: TextStyle(fontWeight: FontWeight.w700),
            ),
            subtitle: Text(
              'Seu código, quem já indicou e quanto crédito entrou.',
              style: TextStyle(fontSize: 12.5, height: 1.4, color: cores.onSurfaceVariant),
            ),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => TelaIndicacao(api: context.read<Api>()),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),

        Card(
          clipBehavior: Clip.antiAlias,
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
            leading: CircleAvatar(
              backgroundColor: cores.primaryContainer,
              child: Icon(Icons.speed_rounded, color: cores.onPrimaryContainer),
            ),
            title: const Text(
              'Planos e serviços',
              style: TextStyle(fontWeight: FontWeight.w700),
            ),
            subtitle: Text(
              'Compare velocidades e fale com vendas sem sair do app.',
              style: TextStyle(fontSize: 12.5, height: 1.4, color: cores.onSurfaceVariant),
            ),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => TelaPlanos(api: context.read<Api>()),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),

        Card(
          clipBehavior: Clip.antiAlias,
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
            leading: CircleAvatar(
              backgroundColor: cores.primaryContainer,
              child: Icon(Icons.lock_reset_rounded, color: cores.onPrimaryContainer),
            ),
            title: const Text(
              'Trocar senha',
              style: TextStyle(fontWeight: FontWeight.w700),
            ),
            subtitle: Text(
              'A senha de entrada no app, a mesma da Central do Assinante.',
              style: TextStyle(fontSize: 12.5, height: 1.4, color: cores.onSurfaceVariant),
            ),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => TelaTrocarSenha(api: context.read<Api>()),
              ),
            ),
          ),
        ),
        const SizedBox(height: 16),

        CartaoDeLinks(api: context.read<Api>()),
        const SizedBox(height: 16),

        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Em breve', style: TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 10),
                _Linha(texto: 'Indicar amigos e acompanhar o crédito na fatura.'),
                _Linha(texto: 'Cupons dos comércios do seu bairro.'),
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
                  'Para entrar de novo, use o seu CPF ou CNPJ e a sua senha.',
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
            if (!(confirmou ?? false)) return;
            // O contrato e o estado do aparelho saem da memória junto com a sessão:
            // quem entrar depois neste aparelho não pode ver dado do anterior.
            if (context.mounted) context.read<AutoatendimentoEstado>().esquecer();
            await sessao.sair();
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
