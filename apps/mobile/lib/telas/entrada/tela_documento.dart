import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../estado/sessao_estado.dart';
import '../../nucleo/documento.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import 'tela_codigo.dart';

/// Formata CPF/CNPJ conforme o cliente digita.
class _MascaraDeDocumento extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue antigo, TextEditingValue novo) {
    final digitos = Documento.apenasDigitos(novo.text);
    if (digitos.length > 14) return antigo;
    final formatado = Documento.formatar(digitos);
    return TextEditingValue(
      text: formatado,
      selection: TextSelection.collapsed(offset: formatado.length),
    );
  }
}

class TelaDocumento extends StatefulWidget {
  const TelaDocumento({super.key});

  @override
  State<TelaDocumento> createState() => _TelaDocumentoState();
}

class _TelaDocumentoState extends State<TelaDocumento> {
  final _controle = TextEditingController();
  bool _enviando = false;

  @override
  void dispose() {
    _controle.dispose();
    super.dispose();
  }

  Future<void> _continuar() async {
    final sessao = context.read<SessaoEstado>();
    setState(() => _enviando = true);
    final ok = await sessao.pedirCodigo(_controle.text);
    if (!mounted) return;
    setState(() => _enviando = false);
    if (ok) {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => const TelaCodigo()),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final sessao = context.watch<SessaoEstado>();
    final valido = Documento.valido(_controle.text);
    final ehEmpresa = Documento.ehCnpj(_controle.text);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SizedBox(height: 24),
                  Container(
                    width: 64,
                    height: 64,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [NocTokens.brandUp, NocTokens.brandVivid],
                      ),
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: const Icon(Icons.wifi_rounded, color: Colors.white, size: 32),
                  ),
                  const SizedBox(height: 28),
                  Text(
                    'Bem-vindo à UpDown',
                    style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.w800,
                        ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Entre com o CPF ou CNPJ do seu contrato. '
                    'Enviamos um código para confirmar que é você.',
                    style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                          color: cores.onSurfaceVariant,
                          height: 1.5,
                        ),
                  ),
                  const SizedBox(height: 32),
                  if (sessao.avisoDeSessao != null) ...[
                    FaixaDeErro(
                      mensagem: sessao.avisoDeSessao!,
                      aoFechar: sessao.limparAviso,
                    ),
                    const SizedBox(height: 16),
                  ],
                  Semantics(
                    label: 'CPF ou CNPJ do contrato',
                    textField: true,
                    child: TextField(
                      controller: _controle,
                      autofocus: true,
                      keyboardType: TextInputType.number,
                      inputFormatters: [_MascaraDeDocumento()],
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => valido && !_enviando ? _continuar() : null,
                      onChanged: (_) => setState(() {}),
                      style: const TextStyle(fontSize: 20, letterSpacing: 0.5),
                      decoration: InputDecoration(
                        labelText: 'CPF ou CNPJ',
                        hintText: '000.000.000-00',
                        prefixIcon: const Icon(Icons.badge_outlined),
                        suffixIcon: valido
                            ? const Icon(Icons.check_circle_rounded, color: NocTokens.sucesso)
                            : null,
                        helperText: ehEmpresa ? 'Conta empresarial' : null,
                        helperStyle: const TextStyle(
                          color: NocTokens.brandVivid,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                  if (sessao.erro != null) ...[
                    const SizedBox(height: 16),
                    FaixaDeErro(mensagem: sessao.erro!, aoFechar: sessao.limparAviso),
                  ],
                  const SizedBox(height: 24),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: valido && !_enviando ? _continuar : null,
                      child: _enviando
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                            )
                          : const Text('Receber código'),
                    ),
                  ),
                  const SizedBox(height: 24),
                  Row(
                    children: [
                      Icon(Icons.lock_outline_rounded, size: 16, color: cores.onSurfaceVariant),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Seu documento é guardado criptografado e nunca aparece inteiro para o atendente.',
                          style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant, height: 1.4),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
