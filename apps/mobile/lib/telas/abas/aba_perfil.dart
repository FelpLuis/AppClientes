import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/api.dart';

import '../../estado/autoatendimento_estado.dart';
import '../../estado/sessao_estado.dart';
import '../../nucleo/ambiente.dart';
import '../../nucleo/tema.dart';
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
      padding: const EdgeInsets.only(bottom: 16),
      children: [
        CabecalhoDaAba(
          titulo: 'Minha conta',
          rodape: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  CircleAvatar(
                    radius: 26,
                    backgroundColor: Colors.white.withValues(alpha: 0.14),
                    child: Icon(
                      sessao.ehEmpresa ? Icons.storefront_rounded : Icons.person_rounded,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          cliente?.nome ?? '',
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 16,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          cliente?.documentoMascarado ?? '',
                          style: TextStyle(color: Colors.white.withValues(alpha: 0.78), fontSize: 13),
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
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [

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

        // Um cartão só, com divisórias, como os menus do modelo aprovado. Indique e
        // ganhe (§12) fica aqui e não numa aba própria: o cliente indica algumas vezes
        // por ano, e uma aba fixa para algo raro rouba espaço do que ele usa sempre.
        GrupoDeMenu(
          titulo: 'Serviços',
          itens: [
            ItemDeMenu(
              icone: Icons.build_rounded,
              cor: NocTokens.atalhoVerde,
              titulo: 'Resolver sozinho',
              subtitulo: 'Reiniciar o aparelho, trocar a senha do Wi-Fi e liberar o sinal por 48 h.',
              aoTocar: () => Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const TelaAutoatendimento()),
              ),
            ),
            ItemDeMenu(
              icone: Icons.volunteer_activism_rounded,
              cor: NocTokens.atalhoVermelho,
              titulo: 'Indique e ganhe',
              subtitulo: 'Seu código, quem já indicou e quanto crédito entrou.',
              aoTocar: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => TelaIndicacao(api: context.read<Api>()),
                ),
              ),
            ),
            ItemDeMenu(
              icone: Icons.dashboard_customize_rounded,
              cor: NocTokens.atalhoMarinho,
              titulo: 'Planos e serviços',
              subtitulo: 'Compare velocidades e fale com vendas sem sair do app.',
              aoTocar: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => TelaPlanos(api: context.read<Api>()),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),

        GrupoDeMenu(
          titulo: 'Conta',
          itens: [
            ItemDeMenu(
              icone: Icons.lock_reset_rounded,
              cor: NocTokens.atalhoAzul,
              titulo: 'Trocar senha',
              subtitulo: 'A senha de entrada no app, a mesma da Central do Assinante.',
              aoTocar: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => TelaTrocarSenha(api: context.read<Api>()),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),

        CartaoDeLinks(api: context.read<Api>()),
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
