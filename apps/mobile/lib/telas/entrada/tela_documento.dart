import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';

import '../../estado/sessao_estado.dart';
import '../../nucleo/documento.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import 'fundo_da_entrada.dart';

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
    final sessao = context.watch<SessaoEstado>();
    final valido = Documento.valido(_controle.text);
    final ehEmpresa = Documento.ehCnpj(_controle.text);
    final pode = valido && _controleDaSenha.text.isNotEmpty && !_enviando;

    // A entrada é sempre azul, no tema claro e no escuro. O tema escuro por baixo
    // serve às faixas de erro: o vermelho claro dele é o que se lê sobre o azul.
    return Theme(
      data: nocTema(escuro: true),
      child: AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle.light,
        child: Scaffold(
          backgroundColor: _Entrada.fundo,
          body: Stack(
            children: [
              const Positioned.fill(child: FundoDaEntrada()),
              SafeArea(
                child: LayoutBuilder(
                  builder: (context, limites) => SingleChildScrollView(
                    padding: const EdgeInsets.symmetric(horizontal: 24),
                    child: ConstrainedBox(
                      // Altura mínima da tela: o rodapé fica embaixo quando sobra
                      // espaço e desce junto quando o teclado sobe.
                      constraints: BoxConstraints(minHeight: limites.maxHeight),
                      child: Center(
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 440),
                          child: IntrinsicHeight(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                const Spacer(flex: 5),
                                const SizedBox(height: 48),
                                Text(
                                  'Seja bem-vindo(a)!',
                                  style: GoogleFonts.inter(
                                    fontSize: 34,
                                    height: 1.1,
                                    fontWeight: FontWeight.w700,
                                    letterSpacing: -0.8,
                                    color: Colors.white,
                                  ),
                                ),
                                const SizedBox(height: 12),
                                Text(
                                  'Controle toda a sua internet UpDown em um só lugar, de '
                                  'forma rápida e segura.',
                                  style: TextStyle(
                                    fontSize: 15,
                                    height: 1.5,
                                    color: Colors.white.withValues(alpha: 0.78),
                                  ),
                                ),
                                const SizedBox(height: 28),
                                if (sessao.avisoDeSessao != null) ...[
                                  FaixaDeErro(
                                    mensagem: sessao.avisoDeSessao!,
                                    aoFechar: sessao.limparAviso,
                                  ),
                                  const SizedBox(height: 16),
                                ],
                                const _Rotulo('CPF OU CNPJ'),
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
                                    cursorColor: _Entrada.ciano,
                                    style: _Entrada.textoDoCampo,
                                    decoration: _Entrada.campo(
                                      icone: Icons.person_outline_rounded,
                                      dica: '000.000.000-00',
                                      ajuda: ehEmpresa ? 'Conta empresarial' : null,
                                      sufixo: valido
                                          ? const Icon(Icons.check_circle_rounded,
                                              color: NocTokens.sucesso)
                                          : null,
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 18),
                                const _Rotulo('SENHA'),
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
                                    cursorColor: _Entrada.ciano,
                                    style: _Entrada.textoDoCampo,
                                    decoration: _Entrada.campo(
                                      icone: Icons.lock_outline_rounded,
                                      dica: '••••••••',
                                      ajuda: 'A mesma da Central do Assinante',
                                      // Mostrar a senha é o que evita a terceira tentativa
                                      // errada de quem digita num teclado de vidro, na rua,
                                      // com pressa.
                                      sufixo: Padding(
                                        padding: const EdgeInsets.only(right: 6),
                                        child: TextButton(
                                          onPressed: () =>
                                              setState(() => _mostrarSenha = !_mostrarSenha),
                                          style: TextButton.styleFrom(
                                            foregroundColor: _Entrada.ciano,
                                            textStyle: const TextStyle(
                                              fontSize: 12.5,
                                              fontWeight: FontWeight.w800,
                                              letterSpacing: 1.4,
                                            ),
                                          ),
                                          child: Tooltip(
                                            message: _mostrarSenha
                                                ? 'Esconder a senha'
                                                : 'Mostrar a senha',
                                            child: Text(_mostrarSenha ? 'ESCONDER' : 'MOSTRAR'),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                                if (sessao.erro != null) ...[
                                  const SizedBox(height: 16),
                                  FaixaDeErro(mensagem: sessao.erro!, aoFechar: sessao.limparAviso),
                                ],
                                const SizedBox(height: 26),
                                _BotaoEntrar(
                                  aoTocar: pode ? _continuar : null,
                                  enviando: _enviando,
                                ),
                                const SizedBox(height: 18),
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Icon(Icons.lock_outline_rounded,
                                        size: 15, color: Colors.white.withValues(alpha: 0.6)),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        'Sua senha não é guardada no aparelho. O documento fica '
                                        'criptografado e nunca aparece inteiro para o atendente.',
                                        style: TextStyle(
                                          fontSize: 11.5,
                                          height: 1.4,
                                          color: Colors.white.withValues(alpha: 0.6),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const Spacer(flex: 3),
                                const SizedBox(height: 32),
                                // Sem "online" no rodapé: esta tela não consultou nada, e
                                // um indicador que não mede é promessa falsa.
                                Text(
                                  'Conectado diretamente com a UpDown Internet',
                                  textAlign: TextAlign.center,
                                  style: GoogleFonts.jetBrainsMono(
                                    fontSize: 11.5,
                                    letterSpacing: 0.6,
                                    color: Colors.white.withValues(alpha: 0.7),
                                  ),
                                ),
                                const SizedBox(height: 16),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Os tons da entrada, fora do tema: esta tela é a vitrine da marca, igual nos dois
/// temas do sistema.
abstract final class _Entrada {
  static const fundo = Color(0xFF1230DC);
  static const ciano = Color(0xFF6FD6FF);
  static const campoFundo = Color(0x400A0F8C);
  static const campoBorda = Color(0x7A4FA3FF);

  static const textoDoCampo = TextStyle(
    fontSize: 17,
    letterSpacing: 0.4,
    color: Colors.white,
    fontWeight: FontWeight.w500,
  );

  static InputDecoration campo({
    required IconData icone,
    required String dica,
    String? ajuda,
    Widget? sufixo,
  }) {
    OutlineInputBorder borda(Color cor, double largura) => OutlineInputBorder(
          borderRadius: BorderRadius.circular(18),
          borderSide: BorderSide(color: cor, width: largura),
        );
    return InputDecoration(
      filled: true,
      fillColor: campoFundo,
      hintText: dica,
      hintStyle: TextStyle(color: Colors.white.withValues(alpha: 0.55), fontSize: 16),
      prefixIcon: Padding(
        padding: const EdgeInsets.only(left: 12, right: 6),
        child: Icon(icone, color: ciano),
      ),
      suffixIcon: sufixo,
      helperText: ajuda,
      helperStyle: TextStyle(color: Colors.white.withValues(alpha: 0.72), fontSize: 12),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 22),
      border: borda(campoBorda, 1.2),
      enabledBorder: borda(campoBorda, 1.2),
      focusedBorder: borda(ciano, 1.8),
    );
  }
}

/// Rótulo acima do campo, no lugar do rótulo flutuante: é o desenho aprovado, e o
/// nome do campo não some quando o cliente começa a digitar.
class _Rotulo extends StatelessWidget {
  const _Rotulo(this.texto);

  final String texto;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(left: 4, bottom: 8),
        child: ExcludeSemantics(
          // O campo já se anuncia pelo Semantics dele; ler o rótulo antes repetiria.
          child: Text(
            texto,
            style: GoogleFonts.jetBrainsMono(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              letterSpacing: 1.6,
              color: _Entrada.ciano,
            ),
          ),
        ),
      );
}

/// "Entrar": pílula em degradê ciano. Continua sendo um `FilledButton` — desligado, o
/// toque não sai do aparelho, e o leitor de tela anuncia o estado.
class _BotaoEntrar extends StatelessWidget {
  const _BotaoEntrar({required this.aoTocar, required this.enviando});

  final VoidCallback? aoTocar;
  final bool enviando;

  @override
  Widget build(BuildContext context) {
    final ligado = aoTocar != null || enviando;
    return AnimatedOpacity(
      duration: const Duration(milliseconds: 180),
      opacity: ligado ? 1 : 0.55,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(999),
          gradient: const LinearGradient(
            colors: [Color(0xFF3FD0FF), Color(0xFF1AA6F5), Color(0xFF1592EE)],
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
          ),
          boxShadow: [
            if (ligado)
              BoxShadow(
                color: const Color(0xFF2EC4FF).withValues(alpha: 0.45),
                blurRadius: 22,
                offset: const Offset(0, 6),
              ),
          ],
        ),
        child: FilledButton(
          onPressed: aoTocar,
          style: FilledButton.styleFrom(
            backgroundColor: Colors.transparent,
            disabledBackgroundColor: Colors.transparent,
            foregroundColor: Colors.white,
            disabledForegroundColor: Colors.white,
            shadowColor: Colors.transparent,
            minimumSize: const Size.fromHeight(60),
            shape: const StadiumBorder(),
            textStyle: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w600),
          ),
          child: enviando
              ? const SizedBox(
                  width: 22,
                  height: 22,
                  child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                )
              : const Text('Entrar'),
        ),
      ),
    );
  }
}
