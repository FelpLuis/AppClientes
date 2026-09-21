import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../estado/sessao_estado.dart';
import '../../nucleo/documento.dart';
import '../comum/widgets.dart';

/// Tela do código de 6 dígitos.
///
/// Um campo por dígito, com avanço automático, apagar que volta e **colagem do código
/// inteiro** em qualquer casa — o cliente copia do e-mail e cola sem contar caracteres.
class TelaCodigo extends StatefulWidget {
  const TelaCodigo({super.key});

  @override
  State<TelaCodigo> createState() => _TelaCodigoState();
}

class _TelaCodigoState extends State<TelaCodigo> {
  static const _casas = 6;
  final _controles = List.generate(_casas, (_) => TextEditingController());
  final _focos = List.generate(_casas, (_) => FocusNode());
  bool _entrando = false;

  String get _codigo => _controles.map((c) => c.text).join();

  @override
  void dispose() {
    for (final c in _controles) {
      c.dispose();
    }
    for (final f in _focos) {
      f.dispose();
    }
    super.dispose();
  }

  String get _plataforma {
    if (kIsWeb) return 'web';
    return Platform.isIOS ? 'ios' : 'android';
  }

  void _preencher(String valor, int casa) {
    final digitos = Documento.apenasDigitos(valor);

    // Colou o código inteiro: distribui pelas casas a partir daqui.
    if (digitos.length > 1) {
      for (var i = 0; i < _casas; i++) {
        final indice = i - casa;
        _controles[i].text = (indice >= 0 && indice < digitos.length) ? digitos[indice] : '';
      }
      _focos[(casa + digitos.length).clamp(0, _casas - 1)].requestFocus();
      setState(() {});
      if (_codigo.length == _casas) _confirmar();
      return;
    }

    _controles[casa].text = digitos;
    if (digitos.isNotEmpty && casa < _casas - 1) _focos[casa + 1].requestFocus();
    setState(() {});
    if (_codigo.length == _casas) _confirmar();
  }

  Future<void> _confirmar() async {
    if (_entrando || _codigo.length != _casas) return;
    setState(() => _entrando = true);
    final ok = await context.read<SessaoEstado>().confirmarCodigo(_codigo, plataforma: _plataforma);
    if (!mounted) return;
    setState(() => _entrando = false);
    if (ok) {
      Navigator.of(context).popUntil((r) => r.isFirst);
    } else {
      for (final c in _controles) {
        c.clear();
      }
      _focos.first.requestFocus();
    }
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final sessao = context.watch<SessaoEstado>();
    final documento = Documento.formatar(sessao.documentoEmUso);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Confirme que é você'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_rounded),
          tooltip: 'Voltar e conferir o documento',
          onPressed: () {
            sessao.voltarParaDocumento();
            Navigator.of(context).pop();
          },
        ),
      ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SizedBox(height: 16),
                  Text(
                    'Digite o código de 6 dígitos',
                    style: Theme.of(context)
                        .textTheme
                        .titleLarge
                        ?.copyWith(fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Enviamos para o e-mail cadastrado no contrato $documento.',
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: cores.onSurfaceVariant,
                          height: 1.5,
                        ),
                  ),
                  const SizedBox(height: 28),
                  Row(children: List.generate(_casas, _casaDoCodigo)),
                  if (sessao.erro != null) ...[
                    const SizedBox(height: 20),
                    FaixaDeErro(mensagem: sessao.erro!, aoFechar: sessao.limparAviso),
                  ],
                  const SizedBox(height: 24),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: _codigo.length == _casas && !_entrando ? _confirmar : null,
                      child: _entrando
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(
                                strokeWidth: 2.5,
                                color: Colors.white,
                              ),
                            )
                          : const Text('Entrar'),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Center(
                    child: sessao.segundosParaReenviar > 0
                        ? Text(
                            'Reenviar em ${sessao.segundosParaReenviar}s',
                            style: TextStyle(color: cores.onSurfaceVariant),
                          )
                        : TextButton.icon(
                            onPressed: () => sessao.pedirCodigo(sessao.documentoEmUso),
                            icon: const Icon(Icons.refresh_rounded, size: 18),
                            label: const Text('Reenviar código'),
                          ),
                  ),
                  const SizedBox(height: 24),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: cores.surfaceContainerHighest,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.info_outline_rounded, size: 18, color: cores.onSurfaceVariant),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            'Não recebeu? Confira a caixa de spam ou fale com a gente pelo 0800.',
                            style: TextStyle(
                              fontSize: 12,
                              color: cores.onSurfaceVariant,
                              height: 1.4,
                            ),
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
      ),
    );
  }

  Widget _casaDoCodigo(int i) {
    return Expanded(
      child: Padding(
        padding: EdgeInsets.only(right: i == _casas - 1 ? 0 : 8),
        child: Semantics(
          label: 'Dígito ${i + 1} de $_casas',
          child: SizedBox(
            height: 62,
            child: TextField(
              controller: _controles[i],
              focusNode: _focos[i],
              autofocus: i == 0,
              textAlign: TextAlign.center,
              keyboardType: TextInputType.number,
              // `oneTimeCode` deixa o sistema oferecer o código recebido sem o
              // cliente precisar sair do app para copiar.
              autofillHints: const [AutofillHints.oneTimeCode],
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
              decoration: const InputDecoration(
                counterText: '',
                contentPadding: EdgeInsets.zero,
              ),
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              onChanged: (v) => _preencher(v, i),
              onTap: () => _controles[i].selection = TextSelection(
                baseOffset: 0,
                extentOffset: _controles[i].text.length,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
