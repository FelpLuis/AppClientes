import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../comum/widgets.dart';

/// Links que saem do app (§11).
///
/// **Sempre no navegador do sistema, nunca em WebView.** Uma WebView dentro do app
/// carrega o contexto dele; qualquer página aberta ali passa a conviver com a sessão
/// do cliente. É a porta mais barata que existe para roubar sessão num app de
/// provedor, e economiza um toque que ninguém pediu.
///
/// `LaunchMode.externalApplication` é o que garante isso no Android e no iOS — o
/// padrão da plataforma abriria uma "custom tab", que já é melhor que WebView mas
/// ainda não é o navegador da pessoa.
///
/// O convite para avaliar no Google só aparece depois de atendimento resolvido: quem
/// decide isso é a API, não a tela. Pedir nota a quem acabou de ficar sem internet é
/// como se compra nota 1.
class CartaoDeLinks extends StatefulWidget {
  const CartaoDeLinks({super.key, required this.api});

  final Api api;

  @override
  State<CartaoDeLinks> createState() => _CartaoDeLinksState();
}

class _CartaoDeLinksState extends State<CartaoDeLinks> {
  LinksDoApp? _links;

  @override
  void initState() {
    super.initState();
    widget.api.linksExternos().then((l) {
      if (mounted) setState(() => _links = l);
    }).catchError((_) {
      // Link externo não é função crítica: se a chamada falhar, o cartão some em
      // silêncio em vez de encher o Perfil de aviso de erro.
      return null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final l = _links;
    if (l == null || l.links.isEmpty) return const SizedBox.shrink();
    final cores = Theme.of(context).colorScheme;

    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (final link in l.links)
            ListTile(
              shape: const RoundedRectangleBorder(),
              leading: IconeEmCaixa(
                link.tipo == LinkExternoTipo.avaliacaoGoogle
                    ? Icons.star_outline_rounded
                    : Icons.public_rounded,
                tamanho: 36,
              ),
              title: Text(link.rotulo, style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(
                'Abre no seu navegador',
                style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
              ),
              trailing: const Icon(Icons.open_in_new_rounded, size: 18),
              onTap: () => _abrir(link),
            ),
        ],
      ),
    );
  }

  Future<void> _abrir(LinkExterno link) async {
    // O contrato marca `abrirNoNavegadorDoSistema` como `true` literal. A conferência
    // aqui é redundante de propósito: se alguém um dia afrouxar o contrato, esta tela
    // não passa a abrir em WebView por omissão.
    if (!link.abrirNoNavegadorDoSistema) return;

    final ok = await launchUrl(
      Uri.parse(link.url),
      mode: LaunchMode.externalApplication,
    ).catchError((_) => false);

    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Não consegui abrir o navegador deste aparelho.')),
      );
    }
  }
}
