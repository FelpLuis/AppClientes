import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../estado/sessao_estado.dart';
import '../../nucleo/documento.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';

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
  final _controleDaSenha = TextEditingController();
  bool _enviando = false;
  bool _mostrarSenha = false;

  @override
  void dispose() {
    _controle.dispose();
    // A senha morre com o controller. Ela nunca foi para campo de estado nem para
    // o armazenamento: quem quiser reenviar digita de novo.
    _controleDaSenha.dispose();
    super.dispose();
  }

  String get _plataforma {
    if (kIsWeb) return 'web';
    return Platform.isIOS ? 'ios' : 'android';
  }

  Future<void> _continuar() async {
    final sessao = context.read<SessaoEstado>();
    setState(() => _enviando = true);
    await sessao.entrar(_controle.text, _controleDaSenha.text, plataforma: _plataforma);
    if (!mounted) return;
    setState(() => _enviando = false);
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
                    'Entre com o CPF ou CNPJ do contrato e a mesma senha que você '
                    'usa na Central do Assinante.',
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
                  const SizedBox(height: 16),
                  Semantics(
                    label: 'Senha da Central do Assinante',
                    textField: true,
                    child: TextField(
                      controller: _controleDaSenha,
                      obscureText: !_mostrarSenha,
                      keyboardType: TextInputType.visiblePassword,
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => valido && !_enviando ? _continuar() : null,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        labelText: 'Senha',
                        prefixIcon: const Icon(Icons.lock_outline_rounded),
                        // Mostrar a senha é o que evita a terceira tentativa errada
                        // de quem digita num teclado de vidro, na rua, com pressa.
                        suffixIcon: IconButton(
                          icon: Icon(
                            _mostrarSenha
                                ? Icons.visibility_off_outlined
                                : Icons.visibility_outlined,
                          ),
                          tooltip: _mostrarSenha ? 'Esconder a senha' : 'Mostrar a senha',
                          onPressed: () => setState(() => _mostrarSenha = !_mostrarSenha),
                        ),
                        helperText: 'A mesma da Central do Assinante',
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
                      onPressed:
                          valido && _controleDaSenha.text.isNotEmpty && !_enviando
                              ? _continuar
                              : null,
                      child: _enviando
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                            )
                          : const Text('Entrar'),
                    ),
                  ),
                  const SizedBox(height: 24),
                  Row(
                    children: [
                      Icon(Icons.lock_outline_rounded, size: 16, color: cores.onSurfaceVariant),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Sua senha é a mesma da Central do Assinante e não é guardada no aparelho. '
                          'O documento fica criptografado e nunca aparece inteiro para o atendente.',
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
