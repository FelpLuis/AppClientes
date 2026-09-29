import 'dart:math' as math;

import 'package:flutter/material.dart';

/// O fundo da tela de entrada: azul da marca, brilhos roxos, pontilhado nos cantos e
/// os dois "U" entrelaçados do logo em traço neon, com as setas de up e down.
///
/// Desenhado, e não imagem: fica nítido em qualquer densidade de tela, acompanha
/// qualquer proporção (os "U" se prendem aos cantos, não ao centro) e não pesa no
/// pacote do app. As coordenadas do desenho são as da arte de referência, 900×1600.
class FundoDaEntrada extends StatelessWidget {
  const FundoDaEntrada({super.key});

  @override
  Widget build(BuildContext context) => const RepaintBoundary(
        child: CustomPaint(painter: _PintorDoFundo(), size: Size.infinite),
      );
}

class _PintorDoFundo extends CustomPainter {
  const _PintorDoFundo();

  static const _ciano = Color(0xFF3AA8FF);
  static const _roxo = Color(0xFFA35BFF);
  static const _ponto = Color(0xFF6E9BFF);

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final tudo = Offset.zero & size;

    canvas.drawRect(
      tudo,
      Paint()
        ..shader = const LinearGradient(
          colors: [Color(0xFF1B2AE6), Color(0xFF1030DC), Color(0xFF1A1CCB)],
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
        ).createShader(tudo),
    );

    _brilho(canvas, Offset(0, h * 0.24), w * 0.55, const Color(0xFF7A2BFF), 0.55);
    _brilho(canvas, Offset(w, h * 0.80), w * 0.5, const Color(0xFF6A2BFF), 0.45);
    _brilho(canvas, Offset(w * 0.5, h * 0.55), w * 0.8, const Color(0xFF0B1BB8), 0.35);

    _pontilhado(canvas, Offset.zero, Size(w * 0.5, h * 0.32));
    _pontilhado(canvas, Offset(w, h), Size(w * 0.45, h * 0.22));

    // Escala pela menor dimensão: em tela larga (tablet, web) os "U" não viram gigantes.
    final s = math.min(w / 900, h / 1600);

    // "U" de cima, preso ao canto superior direito.
    canvas
      ..save()
      ..translate(w - 900 * s, 0)
      ..scale(s);
    _desenharU(canvas);
    canvas.restore();

    // O de baixo é o mesmo, girado meia volta e preso ao canto inferior esquerdo.
    canvas
      ..save()
      ..translate(900 * s, h)
      ..rotate(math.pi)
      ..scale(s)
      ..translate(0, -45);
    _desenharU(canvas);
    canvas.restore();
  }

  void _brilho(Canvas canvas, Offset centro, double raio, Color cor, double forca) {
    canvas.drawCircle(
      centro,
      raio,
      Paint()
        ..shader = RadialGradient(
          colors: [cor.withValues(alpha: forca), cor.withValues(alpha: 0)],
        ).createShader(Rect.fromCircle(center: centro, radius: raio)),
    );
  }

  /// Pontos que somem à medida que se afastam do canto em `canto`.
  void _pontilhado(Canvas canvas, Offset canto, Size area) {
    const passo = 10.0;
    final raio = math.max(area.width, area.height);
    final paint = Paint();
    final sx = canto.dx == 0 ? 1 : -1;
    final sy = canto.dy == 0 ? 1 : -1;
    for (var x = 4.0; x < area.width; x += passo) {
      for (var y = 4.0; y < area.height; y += passo) {
        final d = math.sqrt(x * x + y * y) / raio;
        if (d >= 1) continue;
        paint.color = _ponto.withValues(alpha: math.pow(1 - d, 1.6) * 0.45);
        canvas.drawCircle(Offset(canto.dx + sx * x, canto.dy + sy * y), 1.4, paint);
      }
    }
  }

  void _desenharU(Canvas canvas) {
    // O arco grosso: perna esquerda com entalhe em V, arco, perna direita com entalhe
    // em A — é o contorno do "U" do logo.
    final arco = Path()
      ..moveTo(400, 395)
      ..lineTo(400, 315)
      ..arcTo(Rect.fromCircle(center: const Offset(635, 315), radius: 235), math.pi, math.pi, false)
      ..lineTo(870, 505)
      ..lineTo(808, 460)
      ..lineTo(745, 505)
      ..lineTo(745, 315)
      ..arcTo(Rect.fromCircle(center: const Offset(636, 315), radius: 109), 0, -math.pi, false)
      ..lineTo(527, 395)
      ..lineTo(463, 440)
      ..close();
    _neon(canvas, arco, _ciano);

    // Rabo interno, que desce e some: o começo do "U" entrelaçado.
    final rabo = Path()
      ..moveTo(592, 520)
      ..lineTo(592, 445)
      ..lineTo(638, 410)
      ..lineTo(686, 445)
      ..lineTo(686, 520)
      ..quadraticBezierTo(686, 640, 560, 700);
    _neon(canvas, rabo, _ciano, alfa: 0.45);

    _neon(canvas, _seta(400, 445, 128, 95, paraBaixo: true), _roxo);
    _neon(canvas, _seta(592, 285, 94, 90, paraBaixo: false), _roxo);
    _neon(canvas, _seta(745, 505, 125, 110, paraBaixo: false), _roxo);
  }

  /// Seta de chevron: um losango aberto de largura `l` e altura `a`.
  Path _seta(double x, double y, double l, double a, {required bool paraBaixo}) {
    final m = x + l / 2;
    final ponta = l * 0.36;
    return paraBaixo
        ? (Path()
          ..moveTo(x, y)
          ..lineTo(m, y + ponta)
          ..lineTo(x + l, y)
          ..lineTo(x + l, y + a)
          ..lineTo(m, y + a + ponta)
          ..lineTo(x, y + a)
          ..close())
        : (Path()
          ..moveTo(x, y + ponta)
          ..lineTo(m, y)
          ..lineTo(x + l, y + ponta)
          ..lineTo(x + l, y + ponta + a)
          ..lineTo(m, y + a)
          ..lineTo(x, y + ponta + a)
          ..close());
  }

  /// Traço com halo: um borrado largo por baixo e o fio nítido por cima.
  void _neon(Canvas canvas, Path path, Color cor, {double alfa = 1}) {
    canvas
      ..drawPath(
        path,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 7
          ..color = cor.withValues(alpha: 0.28 * alfa)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 6),
      )
      ..drawPath(
        path,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.2
          ..strokeJoin = StrokeJoin.round
          ..color = cor.withValues(alpha: 0.72 * alfa),
      );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
