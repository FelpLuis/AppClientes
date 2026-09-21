import 'package:flutter/material.dart';

import '../../dados/contratos.g.dart';
import '../../nucleo/tema.dart';
import 'cartao_canal.dart';

class DadosDeAbertura {
  const DadosDeAbertura({this.assunto, this.subtipo, this.motivoCancelamento, this.primeiraMensagem});

  final String? assunto;
  final String? subtipo;
  final String? motivoCancelamento;
  final String? primeiraMensagem;
}

/// O passo "descreva" dos três toques até o atendimento.
///
/// Em cancelamento, o motivo é obrigatório — e é o **fluxo de retenção**: entender
/// antes de encaminhar. O motivo vira a primeira mensagem do chamado, então quem
/// atender já abre a conversa sabendo o porquê, em vez de perguntar de novo (que é o
/// que faz o cliente desistir de vez).
Future<DadosDeAbertura?> mostrarDialogoDeAbertura(
  BuildContext context,
  DefinicaoDeCanal definicao,
) {
  return showModalBottomSheet<DadosDeAbertura>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _FolhaDeAbertura(definicao: definicao),
  );
}

class _FolhaDeAbertura extends StatefulWidget {
  const _FolhaDeAbertura({required this.definicao});

  final DefinicaoDeCanal definicao;

  @override
  State<_FolhaDeAbertura> createState() => _FolhaDeAberturaState();
}

class _FolhaDeAberturaState extends State<_FolhaDeAbertura> {
  final _texto = TextEditingController();
  String? _subtipo;

  bool get _ehCancelamento => widget.definicao.canal == Canal.cancelamento;
  bool get _ehSac => widget.definicao.canal == Canal.sac;

  bool get _podeSeguir {
    final escrito = _texto.text.trim();
    if (_ehCancelamento) return escrito.length >= 10;
    if (_ehSac) return _subtipo != null && escrito.isNotEmpty;
    return escrito.isNotEmpty;
  }

  @override
  void dispose() {
    _texto.dispose();
    super.dispose();
  }

  void _seguir() {
    final escrito = _texto.text.trim();
    Navigator.of(context).pop(
      DadosDeAbertura(
        assunto: escrito.length > 60 ? '${escrito.substring(0, 57)}...' : escrito,
        subtipo: _subtipo,
        motivoCancelamento: _ehCancelamento ? escrito : null,
        primeiraMensagem: _ehCancelamento ? null : escrito,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Padding(
      padding: EdgeInsets.only(
        left: 20,
        right: 20,
        top: 20,
        bottom: MediaQuery.of(context).viewInsets.bottom + 20,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: widget.definicao.cor.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(11),
                  ),
                  child: Icon(widget.definicao.icone, color: widget.definicao.cor, size: 21),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    widget.definicao.titulo,
                    style: Theme.of(context)
                        .textTheme
                        .titleLarge
                        ?.copyWith(fontWeight: FontWeight.w800),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),

            if (_ehCancelamento) ...[
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: NocTokens.atencaoBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Text(
                  'Antes de encerrar, queremos entender o que aconteceu. '
                  'Se der para resolver, a gente resolve — e se você seguir com o '
                  'cancelamento, seguimos sem enrolação.',
                  style: TextStyle(fontSize: 13, height: 1.45, color: NocTokens.atencao),
                ),
              ),
              const SizedBox(height: 16),
            ],

            if (_ehSac) ...[
              Text(
                'O que você quer registrar?',
                style: TextStyle(fontWeight: FontWeight.w600, color: cores.onSurfaceVariant),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: [
                  for (final op in const [
                    ('elogio', 'Elogio', Icons.favorite_rounded),
                    ('sugestao', 'Sugestão', Icons.lightbulb_outline_rounded),
                    ('insatisfacao', 'Reclamação', Icons.sentiment_dissatisfied_rounded),
                  ])
                    ChoiceChip(
                      label: Text(op.$2),
                      avatar: Icon(op.$3, size: 16),
                      selected: _subtipo == op.$1,
                      onSelected: (_) => setState(() => _subtipo = op.$1),
                    ),
                ],
              ),
              const SizedBox(height: 16),
            ],

            TextField(
              controller: _texto,
              autofocus: true,
              maxLines: 4,
              minLines: 3,
              textCapitalization: TextCapitalization.sentences,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                labelText: _ehCancelamento ? 'O que motivou o pedido?' : 'Conte o que está acontecendo',
                hintText: _dica,
                alignLabelWithHint: true,
              ),
            ),
            if (_ehCancelamento && _texto.text.trim().isNotEmpty && _texto.text.trim().length < 10)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  'Escreva um pouco mais para o atendimento entender.',
                  style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                ),
              ),

            const SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: _podeSeguir ? _seguir : null,
                child: Text(_ehCancelamento ? 'Continuar' : 'Começar conversa'),
              ),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  String get _dica => switch (widget.definicao.canal) {
        Canal.suporte => 'Ex.: a internet cai toda noite depois das 20h',
        Canal.financeiro => 'Ex.: preciso da segunda via da fatura de setembro',
        Canal.vendas => 'Ex.: quero aumentar para 700 Mega',
        Canal.sac => 'Ex.: o técnico foi muito atencioso na visita',
        Canal.indicacoes => 'Ex.: quero indicar meu vizinho',
        Canal.cancelamento => 'Ex.: vou me mudar para uma cidade sem cobertura',
      };
}
