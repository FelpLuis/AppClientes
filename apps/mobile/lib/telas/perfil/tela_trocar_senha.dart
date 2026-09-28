import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../dados/api.dart';
import '../../dados/erros.dart';
import '../../nucleo/tema.dart';

/// Troca da senha de acesso ao app — que é a mesma da Central do Assinante.
///
/// **As senhas vivem só nos `TextEditingController` desta tela** e morrem com ela
/// (invariante 2): não viram campo de estado, não vão para o armazenamento seguro,
/// não entram em log.
///
/// A conferência de força aqui é conveniência, para não ir ao servidor descobrir
/// que "12345678" não serve. A regra que vale é a da API.
class TelaTrocarSenha extends StatefulWidget {
  const TelaTrocarSenha({super.key, required this.api});

  final Api api;

  @override
  State<TelaTrocarSenha> createState() => _TelaTrocarSenhaState();
}

class _TelaTrocarSenhaState extends State<TelaTrocarSenha> {
  final _atual = TextEditingController();
  final _nova = TextEditingController();
  final _repetida = TextEditingController();

  bool _mostrarAtual = false;
  bool _mostrarNova = false;
  bool _enviando = false;
  String? _problema;

  /// Uma chave por tentativa. Sobrevive só à falha de rede (aí não dá para saber se
  /// o servidor trocou) e morre quando o cliente mexe num campo: a API recusa a
  /// mesma chave com corpo diferente.
  String? _chave;

  @override
  void dispose() {
    _atual.dispose();
    _nova.dispose();
    _repetida.dispose();
    super.dispose();
  }

  void _mudou(String _) => setState(() {
        _problema = null;
        _chave = null;
      });

  /// Mesma regra do contrato `trocarSenhaDoApp`, em português.
  String? _conferir() {
    final nova = _nova.text;
    if (_atual.text.isEmpty) return 'Informe a senha atual.';
    if (nova.length < 8) return 'A senha nova precisa de pelo menos 8 caracteres.';
    if (nova.length > 32) return 'A senha nova tem no máximo 32 caracteres.';
    if (!RegExp(r'\p{L}', unicode: true).hasMatch(nova) || !RegExp(r'\d').hasMatch(nova)) {
      return 'Use letras e números na senha nova.';
    }
    if (RegExp(r'^(.)\1+$').hasMatch(nova) ||
        RegExp(r'^(12345678|123456789|1234567890|87654321|senha|password|qwerty|abcd1234|updown)',
                caseSensitive: false)
            .hasMatch(nova)) {
      return 'Escolha uma senha menos óbvia — esta é fácil de adivinhar.';
    }
    if (nova == _atual.text) return 'A senha nova precisa ser diferente da atual.';
    if (_repetida.text != nova) return 'As duas senhas novas não são iguais.';
    return null;
  }

  Future<void> _enviar() async {
    final problema = _conferir();
    if (problema != null) {
      setState(() => _problema = problema);
      return;
    }

    final chave = _chave ??= 'senha-app-${DateTime.now().microsecondsSinceEpoch}';
    setState(() {
      _enviando = true;
      _problema = null;
    });
    try {
      final r = await widget.api.trocarSenhaDoApp(
        senhaAtual: _atual.text,
        senhaNova: _nova.text,
        idempotencia: chave,
      );
      if (!mounted) return;
      final outros = r.outrasSessoesEncerradas;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(outros == 0
            ? 'Senha trocada. Use a senha nova no app e na Central do Assinante.'
            : 'Senha trocada. Saímos da sua conta em '
                '${outros == 1 ? 'outro aparelho' : '$outros outros aparelhos'}.'),
      ));
      Navigator.of(context).pop(true);
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      setState(() {
        _enviando = false;
        _problema = e.campos['senhaNova'] ?? e.campos['senhaAtual'] ?? e.mensagem;
        // Recusa do servidor: a próxima tentativa é um pedido novo.
        if (!e.semRede) _chave = null;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Trocar senha')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(
              'É a mesma senha da Central do Assinante: a senha nova passa a valer '
              'nos dois lugares.',
              style: TextStyle(fontSize: 13, height: 1.45, color: cores.onSurfaceVariant),
            ),
            const SizedBox(height: 20),
            _campo(
              controle: _atual,
              rotulo: 'Senha atual',
              mostrar: _mostrarAtual,
              alternar: () => setState(() => _mostrarAtual = !_mostrarAtual),
              maximo: 200,
            ),
            const SizedBox(height: 20),
            _campo(
              controle: _nova,
              rotulo: 'Senha nova',
              ajuda: 'De 8 a 32 caracteres, com letras e números, sem espaços.',
              mostrar: _mostrarNova,
              alternar: () => setState(() => _mostrarNova = !_mostrarNova),
            ),
            const SizedBox(height: 12),
            _campo(
              controle: _repetida,
              rotulo: 'Repita a senha nova',
              mostrar: _mostrarNova,
              aoConfirmar: _enviando ? null : (_) => _enviar(),
            ),
            if (_problema != null) ...[
              const SizedBox(height: 12),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.error_outline_rounded, size: 18, color: cores.error),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(_problema!,
                        style: TextStyle(color: cores.error, fontSize: 13, height: 1.4)),
                  ),
                ],
              ),
            ],
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: cores.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.devices_rounded, size: 16, color: cores.onSurfaceVariant),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Se a sua conta estiver aberta em outro celular, ela vai sair de lá. '
                      'Este aparelho continua conectado.',
                      style: TextStyle(fontSize: 12, height: 1.45, color: cores.onSurfaceVariant),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              height: NocTokens.alvoMinimo,
              child: FilledButton(
                onPressed: _enviando ? null : _enviar,
                child: _enviando
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2.5),
                      )
                    : const Text('Trocar senha'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _campo({
    required TextEditingController controle,
    required String rotulo,
    required bool mostrar,
    VoidCallback? alternar,
    String? ajuda,
    int maximo = 32,
    ValueChanged<String>? aoConfirmar,
  }) {
    return TextField(
      controller: controle,
      obscureText: !mostrar,
      maxLength: maximo,
      enabled: !_enviando,
      // A senha não vai para o corretor nem para o histórico do teclado.
      autocorrect: false,
      enableSuggestions: false,
      inputFormatters: [FilteringTextInputFormatter.deny(RegExp(r'\s'))],
      decoration: InputDecoration(
        labelText: rotulo,
        helperText: ajuda,
        helperMaxLines: 2,
        counterText: '',
        suffixIcon: alternar == null
            ? null
            : IconButton(
                onPressed: alternar,
                icon: Icon(mostrar ? Icons.visibility_off_rounded : Icons.visibility_rounded),
                tooltip: mostrar ? 'Esconder a senha' : 'Mostrar a senha',
              ),
      ),
      onChanged: _mudou,
      onSubmitted: aoConfirmar,
    );
  }
}
