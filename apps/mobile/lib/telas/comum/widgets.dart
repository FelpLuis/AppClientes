import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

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
        // Fundo opaco: o selo aparece sobre branco, navy e roxo, e tem de ser lido em
        // todos (4.7:1). O translúcido de antes sumia nos cabeçalhos escuros.
        decoration: BoxDecoration(
          color: const Color(0xFFFFF1D6),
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

/// O topo navy das abas (Atendimento, Clube, Vídeos, Perfil), igual ao da home.
///
/// Vai por baixo da barra de status — o casco não põe SafeArea em cima — e o recuo
/// do entalhe vem daqui. `rodape` fica dentro do navy (selos, abas, busca).
class CabecalhoDaAba extends StatelessWidget {
  const CabecalhoDaAba({
    super.key,
    required this.titulo,
    this.subtitulo,
    this.acao,
    this.rodape,
  });

  final String titulo;
  final String? subtitulo;
  final Widget? acao;
  final Widget? rodape;

  @override
  Widget build(BuildContext context) {
    final topo = MediaQuery.paddingOf(context).top;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Container(
        width: double.infinity,
        padding: EdgeInsets.fromLTRB(20, topo + 18, 16, 20),
        decoration: const BoxDecoration(
          gradient: NocTokens.gradienteMarca,
          borderRadius: BorderRadius.vertical(bottom: Radius.circular(24)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          titulo,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 24,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -0.3,
                          ),
                        ),
                      ),
                      if (subtitulo != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          subtitulo!,
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.8),
                            fontSize: 13.5,
                            height: 1.4,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                if (acao != null) ...[const SizedBox(width: 12), acao!],
              ],
            ),
            if (rodape != null) ...[const SizedBox(height: 14), rodape!],
          ],
        ),
      ),
    );
  }
}

/// Cartão branco tocável, com sombra macia e canto 16 — o cartão do modelo.
///
/// O toque desenha a onda no próprio cartão (o `Material` é o cartão), coisa que o
/// "Container com borda dentro de um InkWell" que existia antes escondia.
class CartaoTocavel extends StatelessWidget {
  const CartaoTocavel({
    super.key,
    required this.child,
    this.aoTocar,
    this.padding = const EdgeInsets.all(16),
    this.borda,
    this.cor,
    this.canto = NocTokens.raio,
  });

  final Widget child;
  final VoidCallback? aoTocar;
  final EdgeInsetsGeometry padding;

  /// Contorno de destaque (alerta, novidade). Sem ele, o contorno é quase invisível.
  final Color? borda;
  final Color? cor;
  final double canto;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final escuro = cores.brightness == Brightness.dark;
    final forma = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(canto),
      side: BorderSide(
        color: borda ?? (escuro ? cores.outline : const Color(0x0F0E3052)),
        width: borda == null ? 1 : 1.4,
      ),
    );
    return Material(
      color: cor ?? cores.surface,
      shape: forma,
      elevation: escuro ? 0 : 2,
      shadowColor: const Color(0x330B2A6F),
      clipBehavior: Clip.antiAlias,
      child: aoTocar == null
          ? Padding(padding: padding, child: child)
          : InkWell(
              onTap: aoTocar,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: NocTokens.alvoMinimo),
                child: Padding(padding: padding, child: child),
              ),
            ),
    );
  }
}

/// Selo de ícone das linhas de lista: degradê na cor, ícone branco e uma sombra da
/// mesma cor — o ícone "ativo", igual aos logos da tela de status dos apps.
///
/// `cor` muda o matiz (cada ferramenta tem o seu); sem ela, o azul de ação. Passar
/// `onSurfaceVariant` dá o selo cinza de coisa encerrada ou usada.
class IconeEmCaixa extends StatelessWidget {
  const IconeEmCaixa(this.icone, {super.key, this.cor, this.tamanho = 42});

  final IconData icone;
  final Color? cor;
  final double tamanho;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final escuro = cores.brightness == Brightness.dark;
    // No escuro o ciano da marca é claro demais para ícone branco: escurece a base.
    final c = cor ?? (escuro ? NocTokens.azulAcao : cores.primary);
    final (inicio, fim) = escuro
        ? (c, Color.lerp(c, Colors.black, 0.3)!)
        : (Color.lerp(c, Colors.white, 0.3)!, c);
    return Container(
      width: tamanho,
      height: tamanho,
      decoration: BoxDecoration(
        gradient: LinearGradient(colors: [inicio, fim], begin: Alignment.topLeft, end: Alignment.bottomRight),
        borderRadius: BorderRadius.circular(tamanho * 0.3),
        boxShadow: escuro
            ? null
            : [BoxShadow(color: c.withValues(alpha: 0.3), blurRadius: tamanho * 0.2, offset: const Offset(0, 3))],
      ),
      child: Icon(icone, size: tamanho * 0.5, color: Colors.white),
    );
  }
}

/// Selo de situação em pílula ("Ativo", "Aberta", "Em atendimento").
class SeloDeSituacao extends StatelessWidget {
  const SeloDeSituacao(this.texto, {super.key, required this.cor});

  final String texto;
  final Color cor;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: cor.withValues(alpha: 0.13),
          borderRadius: BorderRadius.circular(999),
        ),
        child: Text(
          texto,
          style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: cor),
        ),
      );
}

/// Título de seção dentro das telas ("Outros produtos", "Histórico").
class TituloDeSecao extends StatelessWidget {
  const TituloDeSecao(this.texto, {super.key, this.acao});

  final String texto;
  final Widget? acao;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(left: 2, bottom: 10),
        child: Row(
          children: [
            Expanded(
              child: Semantics(
                header: true,
                child: Text(
                  texto,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
                ),
              ),
            ),
            ?acao,
          ],
        ),
      );
}

/// Atalho colorido da grade da home: ícone em cima, nome embaixo, fundo sólido.
///
/// A cor diferencia os destinos de relance; o nome é quem diz o que é — por isso
/// ele nunca é cortado (duas linhas) e o leitor de tela ouve o nome e a descrição.
class AtalhoColorido extends StatefulWidget {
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
  State<AtalhoColorido> createState() => _AtalhoColoridoState();
}

class _AtalhoColoridoState extends State<AtalhoColorido> {
  bool _apertado = false;

  void _apertar(bool apertado) {
    if (_apertado != apertado) setState(() => _apertado = apertado);
  }

  @override
  Widget build(BuildContext context) {
    final w = widget;
    return Semantics(
      button: true,
      label: [w.rotulo, ?w.descricao, if (w.contador > 0) '${w.contador} novas'].join('. '),
      excludeSemantics: true,
      // O atalho "afunda" um pouco sob o dedo: resposta imediata, antes da tela abrir.
      child: AnimatedScale(
        scale: _apertado ? 0.96 : 1,
        duration: const Duration(milliseconds: 120),
        child: Material(
          color: w.cor,
          borderRadius: BorderRadius.circular(16),
          clipBehavior: Clip.antiAlias,
          elevation: 3,
          shadowColor: w.cor.withValues(alpha: 0.6),
          child: InkWell(
            onTap: w.aoTocar,
            onHighlightChanged: _apertar,
            child: Stack(
              children: [
                // O ícone grande e esmaecido no canto: dá movimento ao bloco sem
                // competir com o nome.
                Positioned(
                  right: -10,
                  bottom: -12,
                  child: Icon(w.icone, size: 72, color: Colors.white.withValues(alpha: 0.13)),
                ),
                Container(
                  constraints: const BoxConstraints(minHeight: 84),
                  padding: const EdgeInsets.fromLTRB(12, 12, 10, 11),
                  decoration: BoxDecoration(
                    // Brilho no alto: dá volume sem mudar a cor que identifica.
                    gradient: LinearGradient(
                      colors: [Colors.white.withValues(alpha: 0.18), Colors.white.withValues(alpha: 0)],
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
                          Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: Colors.white.withValues(alpha: 0.25)),
                            ),
                            child: Icon(w.icone, color: Colors.white, size: 22),
                          ),
                          const Spacer(),
                          if (w.contador > 0)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                '${w.contador}',
                                style: TextStyle(color: w.cor, fontSize: 11.5, fontWeight: FontWeight.w800),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Text(
                        w.rotulo,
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
        CartaoTocavel(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              for (var i = 0; i < itens.length; i++) ...[
                if (i > 0) const Divider(indent: 64),
                itens[i],
              ],
            ],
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
    this.cor,
  });

  final IconData icone;
  final String titulo;
  final String? subtitulo;
  final VoidCallback aoTocar;

  /// Matiz do selo do ícone; sem ela, o azul de ação.
  final Color? cor;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      shape: const RoundedRectangleBorder(),
      leading: IconeEmCaixa(icone, cor: cor, tamanho: 38),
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
