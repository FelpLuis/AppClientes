import 'package:flutter/material.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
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
                    if (v.meuPlano != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Text(
                          'Seu plano hoje: ${v.meuPlano}',
                          style: TextStyle(color: cores.onSurfaceVariant),
                        ),
                      ),
                    for (final p in v.planos)
                      Card(
                        margin: const EdgeInsets.only(bottom: 12),
                        child: Padding(
                          padding: const EdgeInsets.all(18),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      p.nome,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 18,
                                      ),
                                    ),
                                  ),
                                  if (p.ehOMeu)
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 10, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: cores.secondaryContainer,
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: Text(
                                        'seu plano',
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.bold,
                                          color: cores.onSecondaryContainer,
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                '${p.descidaMbps} Mega de descida · ${p.subidaMbps} de subida',
                                style: TextStyle(color: cores.onSurfaceVariant, fontSize: 13),
                              ),
                              const SizedBox(height: 10),
                              Text(
                                _reais(p.mensalidadeCentavos),
                                style: TextStyle(
                                  fontSize: 24,
                                  fontWeight: FontWeight.bold,
                                  color: cores.primary,
                                ),
                              ),
                              Text('por mês', style: TextStyle(color: cores.onSurfaceVariant)),
                              const SizedBox(height: 12),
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
                    Text(
                      'Ao pedir, abrimos um chamado em Vendas com o seu protocolo. Você acompanha '
                      'a conversa pela tela inicial, como qualquer outro atendimento.',
                      style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                    ),
                  ],
                ),
    );
  }
}

String _reais(int centavos) =>
    'R\$ ${(centavos / 100).toStringAsFixed(2).replaceAll('.', ',')}';
