import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../nucleo/tema.dart';

/// Troca da senha do Wi-Fi.
///
/// **A senha não é guardada em lugar nenhum do app** (invariante 2). Ela vive no
/// `TextEditingController` desta folha, é devolvida ao chamador, viaja no corpo da
/// requisição e o controller é descartado. Não vai para armazenamento seguro, não
/// vira campo de estado, não entra em log. O banco guarda só o sha256 do payload, que
/// prova que houve troca — não qual foi.
///
/// A conferência de força acontece aqui **e** no servidor. Esta é conveniência: ela
/// evita a ida e volta para descobrir que "12345678" não serve. A garantia é a do
/// servidor, porque validação de cliente qualquer um contorna.
Future<String?> mostrarFolhaDeSenhaDoWifi(BuildContext context) {
  return showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => const _FolhaDeSenhaDoWifi(),
  );
}

class _FolhaDeSenhaDoWifi extends StatefulWidget {
  const _FolhaDeSenhaDoWifi();

  @override
  State<_FolhaDeSenhaDoWifi> createState() => _FolhaDeSenhaDoWifiState();
}

class _FolhaDeSenhaDoWifiState extends State<_FolhaDeSenhaDoWifi> {
  final _senha = TextEditingController();
  final _repetida = TextEditingController();
  bool _mostrar = false;
  bool _entendi = false;
  String? _problema;

  @override
  void dispose() {
    // A senha sai da memória do app junto com a folha.
    _senha.dispose();
    _repetida.dispose();
    super.dispose();
  }

  /// Mesma regra do servidor, em português: comprimento e as senhas óbvias que o
  /// `senhaForte` da API recusa. Duplicar aqui é aceitável porque o custo de errar é
  /// só uma ida e volta; a regra que vale continua sendo a de lá.
  String? _conferir() {
    final senha = _senha.text;
    if (senha.length < 8) return 'A senha do Wi-Fi precisa de pelo menos 8 caracteres.';
    if (senha.length > 63) return 'A senha do Wi-Fi tem no máximo 63 caracteres.';
    if (RegExp(r'^(.)\1+$').hasMatch(senha)) {
      return 'Escolha uma senha menos óbvia — esta é fácil de adivinhar.';
    }
    if (RegExp(r'^(12345678|123456789|senha|password|qwertyui|11223344)',
            caseSensitive: false)
        .hasMatch(senha)) {
      return 'Escolha uma senha menos óbvia — esta é fácil de adivinhar.';
    }
    if (_repetida.text != senha) return 'As duas senhas não são iguais.';
    return null;
  }

  void _enviar() {
    final problema = _conferir();
    if (problema != null) {
      setState(() => _problema = problema);
      return;
    }
    Navigator.of(context).pop(_senha.text);
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Padding(
      padding: EdgeInsets.only(
        left: 20,
        right: 20,
        top: 20,
        // Sem isto o teclado cobre os campos no aparelho pequeno.
        bottom: MediaQuery.of(context).viewInsets.bottom + 20,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.wifi_password_rounded, color: cores.primary),
                const SizedBox(width: 10),
                const Expanded(
                  child: Text(
                    'Trocar a senha do Wi-Fi',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18),
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                  tooltip: 'Fechar',
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'A senha nova vale nas duas redes, a de 2,4 GHz e a de 5 GHz.',
              style: TextStyle(fontSize: 13, height: 1.45, color: cores.onSurfaceVariant),
            ),
            const SizedBox(height: 18),

            TextField(
              controller: _senha,
              obscureText: !_mostrar,
              autofocus: true,
              maxLength: 63,
              // A senha não vai para o corretor nem para o histórico do teclado.
              autocorrect: false,
              enableSuggestions: false,
              inputFormatters: [FilteringTextInputFormatter.deny(RegExp(r'\s'))],
              decoration: InputDecoration(
                labelText: 'Senha nova',
                helperText: 'Pelo menos 8 caracteres, sem espaços.',
                counterText: '',
                suffixIcon: IconButton(
                  onPressed: () => setState(() => _mostrar = !_mostrar),
                  icon: Icon(_mostrar ? Icons.visibility_off_rounded : Icons.visibility_rounded),
                  tooltip: _mostrar ? 'Esconder a senha' : 'Mostrar a senha',
                ),
              ),
              onChanged: (_) => setState(() => _problema = null),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _repetida,
              obscureText: !_mostrar,
              maxLength: 63,
              autocorrect: false,
              enableSuggestions: false,
              inputFormatters: [FilteringTextInputFormatter.deny(RegExp(r'\s'))],
              decoration: const InputDecoration(
                labelText: 'Repita a senha nova',
                counterText: '',
              ),
              onChanged: (_) => setState(() => _problema = null),
              onSubmitted: (_) => _enviar(),
            ),

            if (_problema != null) ...[
              const SizedBox(height: 10),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.error_outline_rounded, size: 18, color: cores.error),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      _problema!,
                      style: TextStyle(color: cores.error, fontSize: 13, height: 1.4),
                    ),
                  ),
                ],
              ),
            ],

            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: cores.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.lock_outline_rounded, size: 16, color: cores.onSurfaceVariant),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Nós não guardamos a sua senha. Fica registrado que houve troca, '
                      'e quando — nunca qual foi. Nem o atendente consegue ver.',
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.45,
                        color: cores.onSurfaceVariant,
                      ),
                    ),
                  ),
                ],
              ),
            ),

            CheckboxListTile(
              value: _entendi,
              onChanged: (v) => setState(() => _entendi = v ?? false),
              controlAffinity: ListTileControlAffinity.leading,
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: const Text(
                'Entendi que os aparelhos conectados vão precisar da senha nova',
                style: TextStyle(fontSize: 13, height: 1.35, fontWeight: FontWeight.w600),
              ),
            ),
            const SizedBox(height: 6),
            SizedBox(
              width: double.infinity,
              height: NocTokens.alvoMinimo,
              child: FilledButton(
                onPressed: _entendi ? _enviar : null,
                child: const Text('Trocar a senha'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
