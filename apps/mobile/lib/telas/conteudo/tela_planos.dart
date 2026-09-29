import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';

/// Planos e serviços (§11).
///
/// O botão abre **chamado em vendas**, não um formulário que some numa caixa de
/// entrada: o cliente sai daqui com um protocolo, e o vendedor recebe na mesma fila
/// priorizada em que já trabalha. Um interesse de upgrade que vira e-mail é um
/// interesse que ninguém cobra depois.
class TelaPlanos extends StatefulWidget {
  const TelaPlanos({super.key, required this.api});

  final Api api;

  @override
  State<TelaPlanos> createState() => _TelaPlanosState();
}

class _TelaPlanosState extends State<TelaPlanos> {
  VitrineDePlanos? _vitrine;
  String? _erro;
  bool _carregando = true;
  String? _enviando;

  @override
  void initState() {
    super.initState();
    _carregar();
  }

  Future<void> _carregar() async {
    try {
      final v = await widget.api.planos();
      if (mounted) setState(() => (_vitrine = v, _erro = null, _carregando = false));
    } on ErroDaApi catch (e) {
      if (mounted) setState(() => (_erro = e.mensagem, _carregando = false));
    } catch (_) {
      if (mounted) {
        setState(() => (_erro = 'Não deu para carregar os planos.', _carregando = false));
      }
    }
  }

  Future<void> _quero(PlanoDaVitrine plano) async {
    setState(() => _enviando = plano.id);
    try {
      final chamado = await widget.api.quero(
        plano.id,
        idempotencia: 'plano-${plano.id}-${DateTime.now().microsecondsSinceEpoch}',
      );
      if (!mounted) return;
      // O protocolo aparece na hora. É o que o cliente anota e o que ele repete no
      // telefone se resolver ligar antes de o vendedor responder.
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Pedido registrado. Protocolo ${chamado.protocolo}.'),
          duration: const Duration(seconds: 6),
        ),
      );
    } on ErroDaApi catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.mensagem)));
      }
    } finally {
      if (mounted) setState(() => _enviando = null);
    }
  }

  /// Site no navegador do sistema, nunca em WebView — ver `CartaoDeLinks`.
  Future<void> _abrirSite(String url) async {
    final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication)
        .catchError((_) => false);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Não consegui abrir o navegador deste aparelho.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final v = _vitrine;
    final cores = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Planos e serviços')),
      body: _carregando
          ? const Center(child: CircularProgressIndicator())
          : v == null
              ? Padding(
                  padding: const EdgeInsets.all(24),
                  child: FaixaDeErro(mensagem: _erro ?? 'Não deu certo.', aoTentar: _carregar),
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
                  children: [
                    if (v.meuPlano != null) ...[
                      CartaoTocavel(
                        child: Row(
                          children: [
                            const IconeEmCaixa(Icons.wifi_rounded, tamanho: 46),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Seu plano hoje',
                                    style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    v.meuPlano!,
                                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17),
                                  ),
                                ],
                              ),
                            ),
                            const SeloDeSituacao('Ativo', cor: NocTokens.sucesso),
                          ],
                        ),
                      ),
                      const SizedBox(height: 22),
                    ],
                    const TituloDeSecao('Internet que acompanha o seu ritmo'),
                    for (final (i, p) in v.planos.indexed)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: CartaoTocavel(
                          borda: p.ehOMeu ? cores.primary : null,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  IconeEmCaixa(
                                    Icons.trending_up_rounded,
                                    cor: _corDoPlano[i % _corDoPlano.length],
                                    tamanho: 46,
                                  ),
                                  const SizedBox(width: 14),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          p.nome,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w800,
                                            fontSize: 18,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text.rich(
                                          TextSpan(
                                            children: [
                                              TextSpan(
                                                text: _reais(p.mensalidadeCentavos),
                                                style: TextStyle(
                                                  fontSize: 17,
                                                  fontWeight: FontWeight.w800,
                                                  color: cores.primary,
                                                ),
                                              ),
                                              TextSpan(
                                                text: '/mês',
                                                style: TextStyle(
                                                  fontSize: 13,
                                                  color: cores.onSurfaceVariant,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  if (p.ehOMeu) const SeloDeSituacao('seu plano', cor: NocTokens.sucesso),
                                ],
                              ),
                              if (p.subtitulo != null)
                                Padding(
                                  padding: const EdgeInsets.only(top: 10),
                                  child: Text(p.subtitulo!, style: const TextStyle(fontSize: 13)),
                                ),
                              const SizedBox(height: 8),
                              Text(
                                '${velocidade(p.descidaMbps)} de descida · ${velocidade(p.subidaMbps)} de subida',
                                style: TextStyle(color: cores.onSurfaceVariant, fontSize: 13),
                              ),
                              const SizedBox(height: 10),
                              for (final d in p.destaques)
                                Padding(
                                  padding: const EdgeInsets.only(bottom: 4),
                                  child: Row(
                                    children: [
                                      Icon(Icons.check, size: 16, color: cores.primary),
                                      const SizedBox(width: 6),
                                      Expanded(child: Text(d, style: const TextStyle(fontSize: 13))),
                                    ],
                                  ),
                                ),
                              const SizedBox(height: 12),
                              if (!p.ehOMeu)
                                SizedBox(
                                  width: double.infinity,
                                  child: FilledButton(
                                    onPressed: _enviando == p.id ? null : () => _quero(p),
                                    child: _enviando == p.id
                                        ? const SizedBox(
                                            height: 18,
                                            width: 18,
                                            child: CircularProgressIndicator(strokeWidth: 2),
                                          )
                                        : Text(p.ehUpgrade ? 'Quero fazer upgrade' : 'Quero este plano'),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    const SizedBox(height: 8),
                    
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: () => _abrirSite(v.urlDoSite),
                      icon: const Icon(Icons.open_in_new, size: 18),
                      label: const Text('Ver os planos no site da UpDown'),
                    ),
                  ],
                ),
    );
  }
}

/// Um matiz por plano, como os gráficos coloridos do modelo. Só enfeite: o nome e o
/// preço é que dizem qual é qual.
const _corDoPlano = [NocTokens.atalhoAzul, NocTokens.atalhoVerde, NocTokens.atalhoLaranja, NocTokens.atalhoRoxo];

/// "600 Mega", "1 Giga" — como o site escreve. "1000 Mega" parece erro de digitação.
String velocidade(int mbps) {
  if (mbps >= 1000 && mbps % 1000 == 0) return '${mbps ~/ 1000} Giga';
  if (mbps >= 1000) return '${(mbps / 1000).toStringAsFixed(1).replaceAll('.', ',')} Giga';
  return '$mbps Mega';
}

String _reais(int centavos) =>
    'R\$ ${(centavos / 100).toStringAsFixed(2).replaceAll('.', ',')}';
