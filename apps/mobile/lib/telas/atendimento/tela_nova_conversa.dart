import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/contratos.g.dart';
import '../../dados/diagnostico_do_aparelho.dart';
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

  /// Só suporte técnico: é onde velocidade, Wi-Fi e localização respondem a primeira
  /// pergunta do atendente. Num chamado do financeiro seria coleta sem motivo.
  bool get _diagnostica => _assunto?.canal == Canal.suporte;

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
      if (_diagnostica) {
        // Roda com o cliente já na conversa; o pedido de permissão de localização
        // aparece por cima dela na primeira vez.
        unawaited(context.read<Diagnosticador?>()?.diagnosticar(novo.id));
      }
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
        CartaoTocavel(
          cor: cores.primaryContainer,
          borda: cores.primary.withValues(alpha: 0.25),
          padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
          child: Row(
            children: [
              IconeEmCaixa(assunto.icone, tamanho: 40),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      assunto.titulo,
                      style: TextStyle(fontWeight: FontWeight.w800, color: cores.onPrimaryContainer),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      assunto.descricao,
                      style: TextStyle(fontSize: 12.5, color: cores.onPrimaryContainer),
                    ),
                  ],
                ),
              ),
              TextButton(
                onPressed: _enviando ? null : () => _escolher(null),
                child: const Text('Trocar'),
              ),
            ],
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
          ),
        ),
        const SizedBox(height: 4),
        Text(
          'Fotos e áudios você manda na conversa, logo depois de enviar.',
          style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
        ),
        if (_diagnostica) ...[
          const SizedBox(height: 12),
          // O aviso vem ANTES do envio, não depois: o cliente sabe o que vai junto
          // com o chamado antes de tocar no botão.
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.network_check_rounded, size: 18, color: cores.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Para agilizar, ao enviar o app testa a velocidade da sua internet e '
                  'manda ao atendente junto com o nome do Wi-Fi (ou a operadora, se '
                  'estiver no 4G) e a localização do celular. Leva uns 15 segundos. '
                  'Com a conversa aberta, repete a cada 20 segundos (no 4G, sem o teste de '
                  'velocidade, para não gastar seu pacote de dados).',
                  style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant, height: 1.35),
                ),
              ),
            ],
          ),
        ],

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
        const SizedBox(height: 18),
        GrupoDeMenu(
          itens: [
            for (final a in assuntos)
              ItemDeMenu(
                icone: a.icone,
                cor: switch (a.canal) {
                  Canal.suporte => NocTokens.atalhoAzul,
                  Canal.financeiro => NocTokens.atalhoVerde,
                  Canal.vendas => NocTokens.atalhoRoxo,
                  Canal.sac => NocTokens.atalhoLaranja,
                  Canal.cancelamento => NocTokens.atalhoVermelho,
                  Canal.indicacoes => NocTokens.atalhoVioleta,
                },
                titulo: a.titulo,
                subtitulo: a.descricao,
                aoTocar: () => aoEscolher(a),
              ),
          ],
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
    return CartaoTocavel(
      padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
      child: Row(
        children: [
          const IconeEmCaixa(Icons.restart_alt_rounded, tamanho: 36),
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
