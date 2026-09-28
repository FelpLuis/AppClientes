import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';

/// O que o cliente mudou. Campo `null` fica como está no aparelho.
class MudancaDeWifi {
  const MudancaDeWifi({this.novaSenha, this.novoSsid24, this.novoSsid5});

  final String? novaSenha;
  final String? novoSsid24;
  final String? novoSsid5;
}

/// Wi-Fi da casa: mostra nome e senha atuais de cada faixa e deixa trocar os dois.
///
/// **Nada disto é guardado no app** (invariante 2). A senha atual chega por
/// [carregar], vive no estado desta folha e morre com ela; a senha nova vive no
/// `TextEditingController`, é devolvida ao chamador e o controller é descartado.
/// Não vai para armazenamento seguro, não vira campo de estado, não entra em log.
///
/// A conferência de força acontece aqui **e** no servidor. Esta é conveniência: ela
/// evita a ida e volta para descobrir que "12345678" não serve. A garantia é a do
/// servidor, porque validação de cliente qualquer um contorna.
Future<MudancaDeWifi?> mostrarFolhaDeWifi(
  BuildContext context, {
  required Future<WifiAtual> Function() carregar,
}) {
  return showModalBottomSheet<MudancaDeWifi>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _FolhaDeWifi(carregar: carregar),
  );
}

class _FolhaDeWifi extends StatefulWidget {
  const _FolhaDeWifi({required this.carregar});

  final Future<WifiAtual> Function() carregar;

  @override
  State<_FolhaDeWifi> createState() => _FolhaDeWifiState();
}

class _FolhaDeWifiState extends State<_FolhaDeWifi> {
  final _ssid24 = TextEditingController();
  final _ssid5 = TextEditingController();
  final _senha = TextEditingController();
  final _repetida = TextEditingController();

  WifiAtual? _atual;
  String? _erroAoLer;
  bool _lendo = true;
  bool _mostrarAtual = false;
  bool _mostrarNova = false;
  bool _entendi = false;
  String? _problema;

  RedeWifi? get _rede24 => _faixa('2,4 GHz');
  RedeWifi? get _rede5 => _faixa('5 GHz');

  RedeWifi? _faixa(String faixa) {
    for (final r in _atual?.redes ?? const <RedeWifi>[]) {
      if (r.faixa == faixa) return r;
    }
    return null;
  }

  @override
  void initState() {
    super.initState();
    _ler();
  }

  Future<void> _ler() async {
    setState(() {
      _lendo = true;
      _erroAoLer = null;
    });
    try {
      final atual = await widget.carregar();
      if (!mounted) return;
      setState(() {
        _atual = atual;
        _ssid24.text = _rede24?.ssid ?? '';
        _ssid5.text = _rede5?.ssid ?? '';
        _lendo = false;
      });
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      setState(() {
        _erroAoLer = e.mensagem;
        _lendo = false;
      });
    }
  }

  @override
  void dispose() {
    // Nome, senha atual e senha nova saem da memória do app junto com a folha.
    _ssid24.dispose();
    _ssid5.dispose();
    _senha.dispose();
    _repetida.dispose();
    super.dispose();
  }

  /// Nome novo só quando mudou de fato — mandar o mesmo nome derrubaria o Wi-Fi à toa.
  String? _nomeNovo(TextEditingController campo, RedeWifi? rede) {
    if (rede == null) return null;
    return campo.text == (rede.ssid ?? '') ? null : campo.text;
  }

  String? _conferirNome(String nome) {
    if (nome.isEmpty) return 'Informe o nome da rede.';
    if (nome.length > 32) return 'O nome da rede tem no máximo 32 caracteres.';
    if (nome != nome.trim()) return 'O nome da rede não pode começar nem terminar com espaço.';
    return null;
  }

  /// Mesma regra do servidor, em português: comprimento e as senhas óbvias que o
  /// `senhaForte` da API recusa. Duplicar aqui é aceitável porque o custo de errar é
  /// só uma ida e volta; a regra que vale continua sendo a de lá.
  String? _conferirSenha() {
    final senha = _senha.text;
    if (senha.isEmpty && _repetida.text.isEmpty) return null;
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

  MudancaDeWifi get _mudanca => MudancaDeWifi(
        novaSenha: _senha.text.isEmpty ? null : _senha.text,
        novoSsid24: _nomeNovo(_ssid24, _rede24),
        novoSsid5: _nomeNovo(_ssid5, _rede5),
      );

  bool get _mudouAlgo {
    final m = _mudanca;
    return m.novaSenha != null || m.novoSsid24 != null || m.novoSsid5 != null;
  }

  void _enviar() {
    final m = _mudanca;
    final problema = (m.novoSsid24 != null ? _conferirNome(m.novoSsid24!) : null) ??
        (m.novoSsid5 != null ? _conferirNome(m.novoSsid5!) : null) ??
        _conferirSenha();
    if (problema != null) {
      setState(() => _problema = problema);
      return;
    }
    Navigator.of(context).pop(m);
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
                Icon(Icons.wifi_rounded, color: cores.primary),
                const SizedBox(width: 10),
                const Expanded(
                  child: Text(
                    'Wi-Fi da sua casa',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18),
                  ),
                ),
                if (_atual?.simulado ?? false) const SeloDemo(),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                  tooltip: 'Fechar',
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (_lendo) _lendoAparelho(cores),
            if (!_lendo && _erroAoLer != null) _falhaAoLer(cores),
            if (!_lendo && _atual != null) ..._formulario(cores),
          ],
        ),
      ),
    );
  }

  Widget _lendoAparelho(ColorScheme cores) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 28),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const SizedBox(
                width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.5)),
            const SizedBox(width: 12),
            Text('Lendo o seu aparelho…', style: TextStyle(color: cores.onSurfaceVariant)),
          ],
        ),
      );

  Widget _falhaAoLer(ColorScheme cores) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.error_outline_rounded, size: 18, color: cores.error),
              const SizedBox(width: 8),
              Expanded(
                child: Text(_erroAoLer!,
                    style: TextStyle(color: cores.error, fontSize: 13, height: 1.4)),
              ),
            ],
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            height: NocTokens.alvoMinimo,
            child: OutlinedButton.icon(
              onPressed: _ler,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Tentar de novo'),
            ),
          ),
        ],
      );

  List<Widget> _formulario(ColorScheme cores) {
    final redes = [
      if (_rede24 != null) (_rede24!, _ssid24),
      if (_rede5 != null) (_rede5!, _ssid5),
    ];
    final senhaAtual = _rede24?.senha ?? _rede5?.senha;

    return [
      Text(
        'Estes são o nome e a senha que estão no seu aparelho agora. Mude o que '
        'quiser e toque em salvar.',
        style: TextStyle(fontSize: 13, height: 1.45, color: cores.onSurfaceVariant),
      ),
      const SizedBox(height: 16),
      for (final (rede, campo) in redes) ...[
        TextField(
          controller: campo,
          maxLength: 32,
          autocorrect: false,
          enableSuggestions: false,
          decoration: InputDecoration(
            labelText: 'Nome da rede ${rede.faixa}',
            counterText: '',
            prefixIcon: const Icon(Icons.wifi_rounded),
          ),
          onChanged: (_) => setState(() => _problema = null),
        ),
        const SizedBox(height: 12),
      ],
      _senhaAtual(cores, senhaAtual),
      const SizedBox(height: 18),
      const Text('Senha nova (opcional)',
          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
      const SizedBox(height: 4),
      Text(
        'Deixe em branco para manter a senha atual. A senha nova vale nas duas redes.',
        style: TextStyle(fontSize: 12, height: 1.4, color: cores.onSurfaceVariant),
      ),
      const SizedBox(height: 10),
      TextField(
        controller: _senha,
        obscureText: !_mostrarNova,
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
            onPressed: () => setState(() => _mostrarNova = !_mostrarNova),
            icon: Icon(_mostrarNova ? Icons.visibility_off_rounded : Icons.visibility_rounded),
            tooltip: _mostrarNova ? 'Esconder a senha' : 'Mostrar a senha',
          ),
        ),
        onChanged: (_) => setState(() => _problema = null),
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _repetida,
        obscureText: !_mostrarNova,
        maxLength: 63,
        autocorrect: false,
        enableSuggestions: false,
        inputFormatters: [FilteringTextInputFormatter.deny(RegExp(r'\s'))],
        decoration: const InputDecoration(labelText: 'Repita a senha nova', counterText: ''),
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
              child: Text(_problema!,
                  style: TextStyle(color: cores.error, fontSize: 13, height: 1.4)),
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
                'Nós não guardamos a sua senha. Ela vem do seu aparelho só para esta '
                'tela. Fica registrado quando alguém viu ou trocou — nunca qual é.',
                style: TextStyle(fontSize: 12, height: 1.45, color: cores.onSurfaceVariant),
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
          'Entendi que os aparelhos conectados vão cair e precisar entrar de novo',
          style: TextStyle(fontSize: 13, height: 1.35, fontWeight: FontWeight.w600),
        ),
      ),
      const SizedBox(height: 6),
      SizedBox(
        width: double.infinity,
        height: NocTokens.alvoMinimo,
        child: FilledButton(
          onPressed: _entendi && _mudouAlgo ? _enviar : null,
          child: Text(_mudouAlgo ? 'Salvar alterações' : 'Nada foi alterado'),
        ),
      ),
    ];
  }

  Widget _senhaAtual(ColorScheme cores, String? senha) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
      decoration: BoxDecoration(
        border: Border.all(color: cores.outlineVariant),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Icon(Icons.key_rounded, size: 20, color: cores.onSurfaceVariant),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Senha atual',
                    style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant)),
                const SizedBox(height: 2),
                Text(
                  senha == null
                      ? 'O aparelho não informa a senha'
                      : (_mostrarAtual ? senha : '•' * senha.length),
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    letterSpacing: senha != null && !_mostrarAtual ? 2 : 0,
                  ),
                ),
              ],
            ),
          ),
          if (senha != null)
            IconButton(
              onPressed: () => setState(() => _mostrarAtual = !_mostrarAtual),
              icon: Icon(_mostrarAtual ? Icons.visibility_off_rounded : Icons.visibility_rounded),
              tooltip: _mostrarAtual ? 'Esconder a senha' : 'Mostrar a senha',
            ),
        ],
      ),
    );
  }
}
