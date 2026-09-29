import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../../nucleo/documento.dart';
import '../comum/widgets.dart';

/// Indique e Ganhe (§12).
///
/// A tela existe por causa de uma frase do plano: **"visibilidade é o que sustenta o
/// programa"**. Quem indica uma vez e não vê nada acontecer nunca mais indica. Então
/// o placar — enviadas, convertidas, crédito — fica no topo, antes do botão de
/// indicar, e cada indicação diz em que etapa está e o que falta.
class TelaIndicacao extends StatefulWidget {
  const TelaIndicacao({super.key, required this.api});

  final Api api;

  @override
  State<TelaIndicacao> createState() => _TelaIndicacaoState();
}

class _TelaIndicacaoState extends State<TelaIndicacao> {
  PainelDeIndicacao? _painel;
  String? _erro;
  bool _carregando = true;

  @override
  void initState() {
    super.initState();
    _carregar();
  }

  Future<void> _carregar() async {
    try {
      final p = await widget.api.painelDeIndicacao();
      if (mounted) setState(() => (_painel = p, _erro = null, _carregando = false));
    } on ErroDaApi catch (e) {
      if (mounted) setState(() => (_erro = e.mensagem, _carregando = false));
    } catch (_) {
      if (mounted) {
        setState(() => (_erro = 'Não deu para carregar agora.', _carregando = false));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = _painel;

    return Scaffold(
      appBar: AppBar(title: const Text('Indique e ganhe')),
      body: _carregando
          ? const Center(child: CircularProgressIndicator())
          : p == null
              ? Padding(
                  padding: const EdgeInsets.all(24),
                  child: FaixaDeErro(mensagem: _erro ?? 'Não deu certo.', aoTentar: _carregar),
                )
              : RefreshIndicator(
                  onRefresh: _carregar,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
                    children: [
                      _Placar(painel: p),
                      const SizedBox(height: 16),
                      _Codigo(painel: p),
                      const SizedBox(height: 16),
                      _BotaoIndicar(
                        painel: p,
                        api: widget.api,
                        aoIndicar: _carregar,
                      ),
                      const SizedBox(height: 16),
                      if (p.indicacoes.isNotEmpty) _Lista(indicacoes: p.indicacoes),
                      const SizedBox(height: 16),
                      Card(
                        clipBehavior: Clip.antiAlias,
                        child: ExpansionTile(
                          shape: const Border(),
                          collapsedShape: const Border(),
                          leading: const IconeEmCaixa(Icons.help_outline_rounded, tamanho: 36),
                          title: const Text(
                            'Como funciona',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                          childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                          children: [
                            Align(alignment: Alignment.centerLeft, child: Text(p.regrasMd)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
    );
  }
}

class _Placar extends StatelessWidget {
  const _Placar({required this.painel});

  final PainelDeIndicacao painel;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            Row(
              children: [
                _Numero(valor: '${painel.enviadas}', rotulo: 'indicações'),
                _Numero(valor: '${painel.convertidas}', rotulo: 'viraram cliente'),
                _Numero(
                  valor: _reais(painel.creditoTotalCentavos + painel.creditoPendenteCentavos),
                  rotulo: 'de crédito',
                  destaque: true,
                ),
              ],
            ),
            // O crédito aprovado mas ainda não lançado precisa aparecer separado do
            // total: sem isso o cliente vê "R$ 50" e procura o dinheiro na fatura
            // deste mês, onde ele ainda não está.
            if (painel.creditoPendenteCentavos > 0) ...[
              const SizedBox(height: 10),
              Text(
                '${_reais(painel.creditoPendenteCentavos)} entram na sua próxima fatura.',
                style: TextStyle(
                  fontSize: 12,
                  color: cores.primary,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _Numero extends StatelessWidget {
  const _Numero({required this.valor, required this.rotulo, this.destaque = false});

  final String valor;
  final String rotulo;
  final bool destaque;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Expanded(
      child: Column(
        children: [
          Text(
            valor,
            style: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.bold,
              color: destaque ? cores.primary : null,
            ),
          ),
          Text(
            rotulo,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant),
          ),
        ],
      ),
    );
  }
}

class _Codigo extends StatelessWidget {
  const _Codigo({required this.painel});

  final PainelDeIndicacao painel;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            Text('Seu código', style: TextStyle(color: cores.onSurfaceVariant)),
            const SizedBox(height: 6),
            SelectableText(
              painel.codigo,
              style: const TextStyle(
                fontSize: 30,
                fontWeight: FontWeight.bold,
                fontFamily: 'monospace',
                letterSpacing: 2,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: painel.codigo));
                      if (context.mounted) {
                        ScaffoldMessenger.of(context)
                            .showSnackBar(const SnackBar(content: Text('Código copiado.')));
                      }
                    },
                    icon: const Icon(Icons.copy, size: 18),
                    label: const Text('Copiar código'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: FilledButton.icon(
                    onPressed: () async {
                      // Compartilhamento nativo entra com `share_plus` no aparelho.
                      // No navegador, copiar a mensagem inteira é o que funciona —
                      // e é honesto: melhor copiar do que um botão que não faz nada.
                      await Clipboard.setData(
                        ClipboardData(
                          text: '${painel.mensagemParaCompartilhar}\n${painel.link}',
                        ),
                      );
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Convite copiado. Cole onde quiser.')),
                        );
                      }
                    },
                    icon: const Icon(Icons.share, size: 18),
                    label: const Text('Compartilhar'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _BotaoIndicar extends StatelessWidget {
  const _BotaoIndicar({
    required this.painel,
    required this.api,
    required this.aoIndicar,
  });

  final PainelDeIndicacao painel;
  final Api api;
  final Future<void> Function() aoIndicar;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final acabou = painel.restantesNoPeriodo <= 0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FilledButton.icon(
          onPressed: acabou ? null : () => _abrir(context),
          icon: const Icon(Icons.person_add_alt),
          label: Text(
            acabou ? 'Limite do mês atingido' : 'Indicar alguém agora',
          ),
        ),
        const SizedBox(height: 6),
        Text(
          acabou
              ? 'Você pode indicar de novo no mês que vem.'
              : 'Restam ${painel.restantesNoPeriodo} indicações este mês.',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
        ),
      ],
    );
  }

  Future<void> _abrir(BuildContext context) async {
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _FolhaDeIndicacao(api: api, recompensa: painel.recompensaPorIndicacaoCentavos),
    );
    if (ok == true) await aoIndicar();
  }
}

/// O formulário da indicação.
///
/// O documento é **parâmetro de método, nunca campo de estado** — a mesma regra da
/// senha do Wi-Fi na sessão 4. Ele vive no `TextEditingController`, viaja no corpo e
/// o controller é descartado no `dispose`. Guardá-lo "para facilitar" seria manter o
/// CPF de quem nem é cliente no aparelho de outra pessoa.
class _FolhaDeIndicacao extends StatefulWidget {
  const _FolhaDeIndicacao({required this.api, required this.recompensa});

  final Api api;
  final int recompensa;

  @override
  State<_FolhaDeIndicacao> createState() => _FolhaDeIndicacaoState();
}

class _FolhaDeIndicacaoState extends State<_FolhaDeIndicacao> {
  final _documento = TextEditingController();
  final _endereco = TextEditingController();
  String? _erro;
  bool _enviando = false;

  @override
  void dispose() {
    _documento.dispose();
    _endereco.dispose();
    super.dispose();
  }

  Future<void> _enviar() async {
    final doc = _documento.text.trim();
    if (!Documento.valido(doc)) {
      setState(() => _erro = 'Confira o CPF ou CNPJ da pessoa que você quer indicar.');
      return;
    }

    setState(() => (_enviando = true, _erro = null));
    try {
      await widget.api.indicar(
        documento: doc,
        endereco: _endereco.text.trim().isEmpty ? null : _endereco.text.trim(),
        idempotencia: 'indicacao-${DateTime.now().microsecondsSinceEpoch}',
      );
      if (mounted) Navigator.of(context).pop(true);
    } on ErroDaApi catch (e) {
      if (mounted) setState(() => (_erro = e.mensagem, _enviando = false));
    } catch (_) {
      if (mounted) {
        setState(() => (_erro = 'Você está sem conexão. Tente de novo.', _enviando = false));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Indicar alguém', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 4),
            Text(
              'Quando o contrato da pessoa ativar e a primeira fatura for paga, você recebe '
              '${_reais(widget.recompensa)} de crédito.',
              style: TextStyle(color: cores.onSurfaceVariant),
            ),
            const SizedBox(height: 20),
            TextField(
              controller: _documento,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'CPF ou CNPJ de quem você indica',
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _endereco,
              decoration: const InputDecoration(
                labelText: 'Endereço (opcional)',
                helperText: 'Ajuda o time de vendas a checar se a rua tem cobertura.',
              ),
            ),
            const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.lock_outline, size: 16, color: cores.onSurfaceVariant),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    'Não guardamos o documento de quem você indica — apenas um código '
                    'derivado dele. Enquanto a pessoa não for cliente, ela não tem '
                    'cadastro conosco.',
                    style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                  ),
                ),
              ],
            ),
            if (_erro != null) ...[
              const SizedBox(height: 12),
              Text(_erro!, style: TextStyle(color: cores.error)),
            ],
            const SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: _enviando ? null : _enviar,
                child: _enviando
                    ? const SizedBox(
                        height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Text('Enviar indicação'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Lista extends StatelessWidget {
  const _Lista({required this.indicacoes});

  final List<Indicacao> indicacoes;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Suas indicações', style: TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 12),
            for (final i in indicacoes)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Row(
                  children: [
                    Icon(_icone(i), size: 20, color: _cor(i, cores)),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(i.situacao, style: const TextStyle(fontWeight: FontWeight.w600)),
                          Text(
                            'enviada em ${_data(i.criadaEm)}',
                            style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  IconData _icone(Indicacao i) => switch (i.status) {
        IndicacaoStatus.convertido => Icons.check_circle,
        IndicacaoStatus.cadastrado => Icons.hourglass_bottom,
        IndicacaoStatus.recusado => Icons.cancel_outlined,
        IndicacaoStatus.expirado => Icons.schedule,
        IndicacaoStatus.enviado => Icons.send_outlined,
      };

  Color _cor(Indicacao i, ColorScheme cores) => switch (i.status) {
        IndicacaoStatus.convertido => cores.primary,
        IndicacaoStatus.recusado => cores.error,
        _ => cores.onSurfaceVariant,
      };
}

String _reais(int centavos) =>
    'R\$ ${(centavos / 100).toStringAsFixed(2).replaceAll('.', ',')}';

String _data(DateTime quando) {
  final d = quando.toLocal();
  return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}';
}
