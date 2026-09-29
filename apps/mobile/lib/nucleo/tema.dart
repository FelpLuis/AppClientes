import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Design system do app do assinante.
///
/// Mesmos tokens do console do atendente e do app interno (paleta UpDown: up=ciano,
/// down=índigo, navy no topo, Inter como fonte). Unificado de propósito — atendente e
/// cliente olhando telas com a mesma linguagem erram menos ao se falarem.
///
/// Por cima disso, o app do assinante tem a própria cara (29/09/2026): cabeçalho e
/// barra inferior em navy, atalhos coloridos na home e o azul de ação `azulAcao` no
/// lugar do índigo nos botões — referência visual aprovada pelo negócio.
///
/// Acessibilidade (§13.5) embutida no tema, não deixada para cada tela lembrar:
/// alvo mínimo de 48 dp nos botões, contraste conferido em claro e escuro.
class NocTokens {
  NocTokens._();

  static const Color brandUp = Color(0xFF00BFF2);
  static const Color brandVivid = Color(0xFF2100CF);
  static const Color brandNavy = Color(0xFF01017A);
  static const Color brandPurple = Color(0xFFC16FFD);

  /// Texto sobre fundo claro. O ciano da marca tem contraste 1.9:1 com branco —
  /// bonito como fundo, ilegível como texto. Este é o tom que passa em 4.5:1.
  static const Color acaoTextoLight = Color(0xFF00627D);

  static const Color danger500 = Color(0xFFFF5F74);
  static const Color dangerBgLight = Color(0x17CE203A);
  static const Color dangerTextLight = Color(0xFFB3182F);

  static const Color sucesso = Color(0xFF12A150);
  static const Color atencao = Color(0xFFB45309);
  static const Color atencaoBg = Color(0x1FF59E0B);

  /// Azul de ação do app (botões, links, ícones de lista). Contraste 5.1:1 com
  /// branco — serve de fundo de botão e de texto sobre superfície clara.
  static const Color azulAcao = Color(0xFF1463F3);
  static const Color azulAcaoFundo = Color(0xFFE6EEFF);
  static const Color azulAcaoEscuro = Color(0xFF0B3A9E);

  /// O navy do cabeçalho da home e da barra inferior: o "fundo de marca" do app.
  static const Color navyTopo = Color(0xFF06154A);
  static const Color navyBase = Color(0xFF0B3BA6);
  static const LinearGradient gradienteMarca = LinearGradient(
    colors: [navyTopo, navyBase],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  /// Cores dos atalhos da home. Todas passam em 4.5:1 com texto branco em negrito.
  static const Color atalhoVerde = Color(0xFF0C7F44);
  static const Color atalhoAzul = Color(0xFF1463F3);
  static const Color atalhoAzulMedio = Color(0xFF1D4FC4);
  static const Color atalhoRoxo = Color(0xFF6D35D8);
  static const Color atalhoVioleta = Color(0xFF8A3FD1);
  static const Color atalhoLaranja = Color(0xFFC2560C);
  static const Color atalhoVermelho = Color(0xFFD1344A);
  static const Color atalhoMarinho = Color(0xFF1F3A8A);

  static const Color bgLight = Color(0xFFEEF3F9);
  static const Color surface2Light = Color(0xFFF5F8FC);
  static const Color bgDark = Color(0xFF050D17);
  static const Color surface1Dark = Color(0xFF08192B);
  static const Color surface2Dark = Color(0xFF0C2438);

  /// Alvo mínimo de toque (WCAG 2.2 AA e Material). Não é sugestão.
  static const double alvoMinimo = 48;
  static const double raio = 16;
  static const double espaco = 16;
}

ColorScheme _esquema({required bool escuro}) => ColorScheme(
      brightness: escuro ? Brightness.dark : Brightness.light,
      primary: escuro ? NocTokens.brandUp : NocTokens.azulAcao,
      onPrimary: Colors.white,
      primaryContainer: escuro ? NocTokens.surface2Dark : NocTokens.azulAcaoFundo,
      onPrimaryContainer: escuro ? Colors.white : NocTokens.azulAcaoEscuro,
      secondary: escuro ? NocTokens.brandPurple : NocTokens.brandVivid,
      onSecondary: Colors.white,
      secondaryContainer: escuro ? NocTokens.surface2Dark : NocTokens.surface2Light,
      onSecondaryContainer: escuro ? Colors.white : const Color(0xFF0A1C2E),
      tertiary: NocTokens.brandPurple,
      onTertiary: Colors.white,
      error: escuro ? NocTokens.danger500 : NocTokens.dangerTextLight,
      onError: Colors.white,
      errorContainer: escuro ? const Color(0x1FFF5F74) : NocTokens.dangerBgLight,
      onErrorContainer: escuro ? const Color(0xFFFF9CAA) : NocTokens.dangerTextLight,
      surface: escuro ? NocTokens.surface1Dark : Colors.white,
      onSurface: escuro ? Colors.white : const Color(0xFF0A1C2E),
      surfaceContainerHighest: escuro ? NocTokens.surface2Dark : NocTokens.surface2Light,
      onSurfaceVariant: escuro ? const Color(0xFF9FBED2) : const Color(0xFF4A6377),
      outline: escuro ? const Color(0x447ABEF0) : const Color(0x240E3052),
    );

ThemeData nocTema({required bool escuro}) {
  final esquema = _esquema(escuro: escuro);
  final base = escuro ? ThemeData.dark() : ThemeData.light();
  final tipografia = GoogleFonts.interTextTheme(base.textTheme).apply(
    bodyColor: esquema.onSurface,
    displayColor: esquema.onSurface,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: escuro ? Brightness.dark : Brightness.light,
    colorScheme: esquema,
    textTheme: tipografia,
    scaffoldBackgroundColor: escuro ? NocTokens.bgDark : NocTokens.bgLight,
    appBarTheme: AppBarTheme(
      backgroundColor: NocTokens.navyTopo,
      foregroundColor: Colors.white,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w600, color: Colors.white),
      iconTheme: const IconThemeData(color: Colors.white),
      actionsIconTheme: const IconThemeData(color: Colors.white),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: escuro ? NocTokens.brandUp : NocTokens.azulAcao,
        foregroundColor: escuro ? NocTokens.bgDark : Colors.white,
        minimumSize: const Size(0, NocTokens.alvoMinimo),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 16),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, NocTokens.alvoMinimo),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(minimumSize: const Size(0, NocTokens.alvoMinimo)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: escuro ? NocTokens.surface2Dark : Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: esquema.outline),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: esquema.outline),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: esquema.primary, width: 2),
      ),
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: escuro ? NocTokens.surface1Dark : Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(NocTokens.raio)),
      margin: EdgeInsets.zero,
    ),
    // Barra inferior navy nos dois temas, como o cabeçalho da home: o app tem um
    // "chão" de marca, e o conteúdo claro fica entre ele e o topo.
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: NocTokens.navyTopo,
      indicatorColor: Colors.white.withValues(alpha: 0.16),
      height: 68,
      labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      iconTheme: WidgetStateProperty.resolveWith(
        (s) => IconThemeData(
          color: s.contains(WidgetState.selected) ? Colors.white : Colors.white.withValues(alpha: 0.72),
        ),
      ),
      labelTextStyle: WidgetStateProperty.resolveWith(
        // 11 e não 12: "Atendimento" quebrava em duas linhas num celular de 360 dp.
        (s) => GoogleFonts.inter(
          fontSize: 11,
          fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
          color: s.contains(WidgetState.selected) ? Colors.white : Colors.white.withValues(alpha: 0.72),
        ),
      ),
    ),
    listTileTheme: ListTileThemeData(
      iconColor: esquema.primary,
      minVerticalPadding: 12,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(NocTokens.raio)),
    ),
    dividerTheme: DividerThemeData(color: esquema.outline, space: 1, thickness: 1),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
  );
}
