import 'package:flutter/material.dart';

import '../../nucleo/tema.dart';

/// Selo de dado simulado.
///
/// Invariante do projeto: todo dado que vem de adaptador falso aparece com este selo.
/// Um diretor nunca pode confundir fatura de mentira com fatura real.
class SeloDemo extends StatelessWidget {
  const SeloDemo({super.key, this.rotulo = 'DEMO'});

  final String rotulo;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Dado de demonstração',
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: NocTokens.atencaoBg,
          borderRadius: BorderRadius.circular(6),
        ),
        child: Text(
          rotulo,
          style: const TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.8,
            color: NocTokens.atencao,
          ),
        ),
      ),
    );
  }
}

/// Selo de atendimento prioritário para CNPJ (§13.2).
///
/// A promessa tem que ser verdadeira: o backend marca `priority = 1` para CNPJ em
/// vendas e suporte. Sem isso o selo viraria frustração.
class SeloEmpresarial extends StatelessWidget {
  const SeloEmpresarial({super.key});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Conta empresarial, com atendimento prioritário',
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            colors: [NocTokens.brandVivid, NocTokens.brandPurple],
          ),
          borderRadius: BorderRadius.circular(999),
        ),
        child: const Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.workspace_premium_rounded, size: 14, color: Colors.white),
            SizedBox(width: 6),
            Text(
              'Atendimento Empresarial',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Colors.white),
            ),
          ],
        ),
      ),
    );
  }
}

/// Atalho colorido da grade da home: ícone em cima, nome embaixo, fundo sólido.
///
/// A cor diferencia os destinos de relance; o nome é quem diz o que é — por isso
/// ele nunca é cortado (duas linhas) e o leitor de tela ouve o nome e a descrição.
class AtalhoColorido extends StatelessWidget {
  const AtalhoColorido({
    super.key,
    required this.icone,
    required this.rotulo,
    required this.cor,
    required this.aoTocar,
    this.descricao,
    this.contador = 0,
  });

  final IconData icone;
  final String rotulo;
  final Color cor;
  final VoidCallback aoTocar;

  /// O que o atalho faz, para o leitor de tela. A tela não mostra: o espaço é curto.
  final String? descricao;

  /// Selo numérico no canto (ex.: mensagens não lidas). Zero esconde.
  final int contador;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: [rotulo, ?descricao, if (contador > 0) '$contador novas']
          .join('. '),
      excludeSemantics: true,
      child: Material(
        color: cor,
        borderRadius: BorderRadius.circular(14),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: aoTocar,
          child: Container(
            constraints: const BoxConstraints(minHeight: 78),
            padding: const EdgeInsets.fromLTRB(12, 11, 10, 10),
            decoration: BoxDecoration(
              // Brilho discreto no alto: dá volume sem mudar a cor que identifica.
              gradient: LinearGradient(
                colors: [Colors.white.withValues(alpha: 0.14), Colors.white.withValues(alpha: 0)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(icone, color: Colors.white, size: 26),
                    const Spacer(),
                    if (contador > 0)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          '$contador',
                          style: TextStyle(color: cor, fontSize: 11.5, fontWeight: FontWeight.w800),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  rotulo,
                  maxLines: 2,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    height: 1.2,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Uma lista de itens dentro de um único cartão branco, com divisórias — o padrão
/// dos menus das telas internas (ícone azul, título, seta).
class GrupoDeMenu extends StatelessWidget {
  const GrupoDeMenu({super.key, required this.itens, this.titulo});

  final String? titulo;
  final List<Widget> itens;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (titulo != null)
          Padding(
            padding: const EdgeInsets.only(left: 4, bottom: 8),
            child: Text(
              titulo!,
              style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
            ),
          ),
        Material(
          color: cores.surface,
          borderRadius: BorderRadius.circular(NocTokens.raio),
          clipBehavior: Clip.antiAlias,
          child: Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(NocTokens.raio),
              border: Border.all(color: cores.outline),
            ),
            child: Column(
              children: [
                for (var i = 0; i < itens.length; i++) ...[
                  if (i > 0) const Divider(indent: 64),
                  itens[i],
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class ItemDeMenu extends StatelessWidget {
  const ItemDeMenu({
    super.key,
    required this.icone,
    required this.titulo,
    required this.aoTocar,
    this.subtitulo,
  });

  final IconData icone;
  final String titulo;
  final String? subtitulo;
  final VoidCallback aoTocar;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      shape: const RoundedRectangleBorder(),
      leading: Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(
          color: cores.primaryContainer,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(icone, size: 20, color: cores.primary),
      ),
      title: Text(titulo, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5)),
      subtitle: subtitulo == null
          ? null
          : Text(
              subtitulo!,
              style: TextStyle(fontSize: 12.5, height: 1.35, color: cores.onSurfaceVariant),
            ),
      trailing: Icon(Icons.chevron_right_rounded, color: cores.onSurfaceVariant),
      onTap: aoTocar,
    );
  }
}

/// Estado vazio com alguma dignidade — nunca tela branca.
class EstadoVazio extends StatelessWidget {
  const EstadoVazio({
    super.key,
    required this.icone,
    required this.titulo,
    required this.descricao,
    this.acao,
  });

  final IconData icone;
  final String titulo;
  final String descricao;
  final Widget? acao;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 88,
              height: 88,
              decoration: BoxDecoration(
                color: cores.primaryContainer,
                shape: BoxShape.circle,
              ),
              child: Icon(icone, size: 40, color: cores.onPrimaryContainer),
            ),
            const SizedBox(height: 20),
            Text(
              titulo,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            Text(
              descricao,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: cores.onSurfaceVariant,
                    height: 1.5,
                  ),
            ),
            if (acao != null) ...[const SizedBox(height: 24), acao!],
          ],
        ),
      ),
    );
  }
}

/// Faixa de erro em português, com o código que o cliente repete ao atendente.
class FaixaDeErro extends StatelessWidget {
  const FaixaDeErro({
    super.key,
    required this.mensagem,
    this.requestId,
    this.aoFechar,
    this.aoTentar,
  });

  final String mensagem;
  final String? requestId;
  final VoidCallback? aoFechar;

  /// "Tentar de novo".
  ///
  /// A maioria dos erros que o cliente vê aqui é falha de rede ou do adaptador —
  /// coisas que passam sozinhas. Uma faixa que só informa obriga a pessoa a sair e
  /// voltar na tela para descobrir isso.
  final Future<void> Function()? aoTentar;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: cores.errorContainer,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.error_outline_rounded, color: cores.onErrorContainer, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(mensagem, style: TextStyle(color: cores.onErrorContainer, height: 1.4)),
                if (requestId != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Código do atendimento: ${requestId!.substring(0, 8)}',
                    style: TextStyle(
                      color: cores.onErrorContainer.withValues(alpha: 0.8),
                      fontSize: 11,
                    ),
                  ),
                ],
                if (aoTentar != null) ...[
                  const SizedBox(height: 8),
                  TextButton.icon(
                    onPressed: aoTentar,
                    icon: Icon(Icons.refresh_rounded, size: 18, color: cores.onErrorContainer),
                    label: Text(
                      'Tentar de novo',
                      style: TextStyle(color: cores.onErrorContainer),
                    ),
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      minimumSize: const Size(0, 40),
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (aoFechar != null)
            IconButton(
              onPressed: aoFechar,
              icon: Icon(Icons.close_rounded, size: 18, color: cores.onErrorContainer),
              tooltip: 'Fechar aviso',
            ),
        ],
      ),
    );
  }
}
