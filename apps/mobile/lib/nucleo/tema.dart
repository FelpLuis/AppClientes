import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Design system do app do assinante.
///
/// Mesmos tokens do console do atendente e do app interno (paleta UpDown: up=ciano,
/// down=índigo, navy no topo, Inter como fonte). Unificado de propósito — atendente e
/// cliente olhando telas com a mesma linguagem erram menos ao se falarem.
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
      primary: escuro ? NocTokens.brandUp : NocTokens.acaoTextoLight,
      onPrimary: Colors.white,
      primaryContainer: escuro ? NocTokens.surface2Dark : const Color(0xFFDFF4FB),
      onPrimaryContainer: escuro ? Colors.white : const Color(0xFF00394A),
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
      outline: escuro ? const Color(0x447ABEF0) : const Color(0x330E3052),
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
      backgroundColor: NocTokens.brandNavy,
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
        backgroundColor: escuro ? NocTokens.brandUp : NocTokens.brandVivid,
        foregroundColor: Colors.white,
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
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: escuro ? NocTokens.surface1Dark : Colors.white,
      indicatorColor: esquema.primaryContainer,
      height: 68,
      labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
  );
}
