import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../../estado/chamados_estado.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import '../conversa/tela_conversa.dart';
import '../ferramentas/tela_autoatendimento.dart';
import 'assuntos.dart';

/// Começar uma conversa com a UpDown.
///
/// Dois passos na mesma tela: o assunto (que decide o departamento e, portanto, a
/// fila do console onde a conversa cai) e a primeira mensagem. A mensagem vai junto
/// com a abertura: o atendente abre o chamado já sabendo o problema, em vez de
/// começar com "olá, como posso ajudar?" e esperar o cliente voltar ao app.
class TelaNovaConversa extends StatefulWidget {
  const TelaNovaConversa({super.key, this.canalSugerido});

  /// Vindo de uma conversa encerrada, o assunto já chega escolhido — mas trocável.
  final Canal? canalSugerido;

  @override
  State<TelaNovaConversa> createState() => _TelaNovaConversaState();
}

class _TelaNovaConversaState extends State<TelaNovaConversa> {
  Assunto? _assunto;
  SubtipoSac? _subtipo;
  final _mensagem = TextEditingController();
  final _motivo = TextEditingController();
  bool _enviando = false;
  String? _erro;

  /// Uma chave por conversa que o cliente está montando, e não por toque: o segundo
  /// toque (ou a repetição depois de a resposta se perder) devolve o MESMO chamado.
  /// Trocar de assunto gera outra — aí é outra conversa de verdade.
  String _idempotencia = '';

  @override
  void initState() {
    super.initState();
    final sugerido = widget.canalSugerido;
    if (sugerido != null && assuntos.any((a) => a.canal == sugerido)) {
      _escolher(assuntos.firstWhere((a) => a.canal == sugerido));
    }
  }

  @override
  void dispose() {
    _mensagem.dispose();
    _motivo.dispose();
    super.dispose();
  }

  void _escolher(Assunto? assunto) {
    setState(() {
      _assunto = assunto;
      _subtipo = null;
      _erro = null;
      _idempotencia = 'abrir-${assunto?.canal.valor}-${DateTime.now().microsecondsSinceEpoch}';
    });
  }

  bool get _cancelamento => _assunto?.canal == Canal.cancelamento;

  /// O que falta para enviar, em português. `null` = pode enviar.
  String? get _falta {
    final assunto = _assunto;
    if (assunto == null) return 'Escolha um assunto.';
    if (assunto.canal == Canal.sac && _subtipo == null) {
      return 'Escolha entre elogio, sugestão ou reclamação.';
    }
    if (_cancelamento) {
      if (_motivo.text.trim().length < 10) return 'Conte em poucas palavras o motivo.';
      return null;
    }
    if (_mensagem.text.trim().isEmpty) return 'Escreva sua mensagem.';
    return null;
  }

  Future<void> _enviar() async {
    final assunto = _assunto;
    if (assunto == null || _falta != null || _enviando) return;
    setState(() {
      _enviando = true;
      _erro = null;
    });

    final texto = _mensagem.text.trim();
    try {
      final novo = await context.read<ChamadosEstado>().abrir(
            canal: assunto.canal,
            subtipo: _subtipo?.valor,
            motivoCancelamento: _cancelamento ? _motivo.text.trim() : null,
            primeiraMensagem: texto.isEmpty ? null : texto,
            idempotencia: _idempotencia,
          );
      if (!mounted) return;
      // Substitui esta tela: o "voltar" da conversa leva à lista, não ao formulário
      // já enviado (que, tocado de novo, só devolveria o mesmo chamado).
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(builder: (_) => TelaConversa(chamado: novo)),
      );
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      setState(() {
        _enviando = false;
        _erro = e.semRede
            ? 'Você está sem conexão. Sua mensagem não foi enviada — tente de novo quando a '
                'internet voltar (pelo 4G, se precisar).'
            : e.mensagem;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final assunto = _assunto;

    return PopScope(
      // Com o assunto escolhido, "voltar" volta para a escolha — não perde o texto
      // digitado fechando a tela inteira.
      canPop: assunto == null || widget.canalSugerido != null,
      onPopInvokedWithResult: (saiu, _) {
        if (!saiu) _escolher(null);
      },
      child: Scaffold(
        appBar: AppBar(title: const Text('Nova conversa')),
        body: assunto == null
            ? _EscolhaDoAssunto(aoEscolher: _escolher)
            : _formulario(context, assunto),
      ),
    );
  }

  Widget _formulario(BuildContext context, Assunto assunto) {
    final cores = Theme.of(context).colorScheme;
    final falta = _falta;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
      children: [
        // O assunto escolhido, trocável. Errar o assunto manda a conversa para a fila
        // errada, e o atendente teria de transferir.
        Material(
          color: cores.primaryContainer,
          borderRadius: BorderRadius.circular(NocTokens.raio),
          child: ListTile(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(NocTokens.raio)),
            leading: Icon(assunto.icone, color: cores.onPrimaryContainer),
            title: Text(
              assunto.titulo,
              style: TextStyle(fontWeight: FontWeight.w700, color: cores.onPrimaryContainer),
            ),
            subtitle: Text(assunto.descricao, style: TextStyle(color: cores.onPrimaryContainer)),
            trailing: TextButton(
              onPressed: _enviando ? null : () => _escolher(null),
              child: const Text('Trocar'),
            ),
          ),
        ),
        const SizedBox(height: 16),

        if (assunto.canal == Canal.suporte) ...[
          const _DicaDoAutoatendimento(),
          const SizedBox(height: 16),
        ],

        if (assunto.canal == Canal.sac) ...[
          const Text('Isto é um…', style: TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            children: [
              for (final (s, rotulo) in const [
                (SubtipoSac.elogio, 'Elogio'),
                (SubtipoSac.sugestao, 'Sugestão'),
                (SubtipoSac.insatisfacao, 'Reclamação'),
              ])
                ChoiceChip(
                  label: Text(rotulo),
                  selected: _subtipo == s,
                  onSelected: _enviando ? null : (_) => setState(() => _subtipo = s),
                ),
            ],
          ),
          const SizedBox(height: 16),
        ],

        if (_cancelamento) ...[
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: cores.surfaceContainerHighest,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Text(
              'Nada é cancelado por esta conversa sem a sua confirmação. Uma pessoa da '
              'nossa equipe vai falar com você — muitas vezes dá para resolver o que '
              'motivou o pedido.',
              style: TextStyle(color: cores.onSurfaceVariant, height: 1.4),
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _motivo,
            enabled: !_enviando,
            maxLength: 500,
            minLines: 2,
            maxLines: 4,
            textCapitalization: TextCapitalization.sentences,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(
              labelText: 'Por que você quer cancelar?',
              hintText: 'Ex.: vou me mudar para outra cidade.',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 8),
        ],

        TextField(
          controller: _mensagem,
          enabled: !_enviando,
          autofocus: !_cancelamento,
          maxLength: 4000,
          minLines: 4,
          maxLines: 8,
          textCapitalization: TextCapitalization.sentences,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(
            labelText: assunto.pergunta,
            hintText: assunto.exemplo,
            alignLabelWithHint: true,
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 4),
        Text(
          'Fotos e áudios você manda na conversa, logo depois de enviar.',
          style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
        ),

        if (_erro != null) ...[
          const SizedBox(height: 16),
          FaixaDeErro(mensagem: _erro!, aoTentar: _enviar),
        ],

        const SizedBox(height: 20),
        FilledButton.icon(
          onPressed: falta == null && !_enviando ? _enviar : null,
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(NocTokens.alvoMinimo)),
          icon: _enviando
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                )
              : const Icon(Icons.send_rounded),
          label: Text(_enviando ? 'Enviando…' : 'Enviar e abrir conversa'),
        ),
        if (falta != null && !_enviando) ...[
          const SizedBox(height: 8),
          Text(
            falta,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
          ),
        ],
      ],
    );
  }
}

class _EscolhaDoAssunto extends StatelessWidget {
  const _EscolhaDoAssunto({required this.aoEscolher});

  final ValueChanged<Assunto> aoEscolher;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
      children: [
        Text(
          'Sobre o que você quer falar?',
          style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 4),
        Text(
          'Assim a conversa já chega para quem resolve.',
          style: TextStyle(color: cores.onSurfaceVariant),
        ),
        const SizedBox(height: 16),
        for (final a in assuntos)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Material(
              color: cores.surface,
              borderRadius: BorderRadius.circular(14),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () => aoEscolher(a),
                child: Container(
                  constraints: const BoxConstraints(minHeight: NocTokens.alvoMinimo),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: cores.outline),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: cores.primaryContainer,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Icon(a.icone, size: 20, color: cores.onPrimaryContainer),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(a.titulo, style: const TextStyle(fontWeight: FontWeight.w700)),
                            const SizedBox(height: 2),
                            Text(
                              a.descricao,
                              style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant),
                            ),
                          ],
                        ),
                      ),
                      Icon(Icons.chevron_right_rounded, color: cores.onSurfaceVariant),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// Quem está sem internet costuma resolver reiniciando o aparelho — em um minuto, sem
/// esperar ninguém. A dica aparece antes do campo, não no lugar dele: quem já tentou
/// segue escrevendo.
class _DicaDoAutoatendimento extends StatelessWidget {
  const _DicaDoAutoatendimento();

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: cores.outline),
      ),
      child: Row(
        children: [
          Icon(Icons.restart_alt_rounded, color: cores.primary),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              'Já tentou reiniciar o aparelho? Dá para fazer por aqui, sem esperar.',
              style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant, height: 1.35),
            ),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => const TelaAutoatendimento()),
            ),
            child: const Text('Resolver'),
          ),
        ],
      ),
    );
  }
}
