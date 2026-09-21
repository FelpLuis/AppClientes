import 'package:intl/intl.dart';

/// Datas e horas em português do Brasil.
///
/// O cliente lê "ontem às 14:32", não "2026-09-20T17:32:00Z". E o fuso é o de São
/// Paulo na prática — o `DateTime` chega em UTC e é convertido para o local do
/// aparelho antes de virar texto.
class Formatos {
  const Formatos._();

  static final _hora = DateFormat('HH:mm', 'pt_BR');
  static final _diaEHora = DateFormat("d 'de' MMMM', às' HH:mm", 'pt_BR');
  static final _diaCurto = DateFormat('dd/MM', 'pt_BR');

  static String hora(DateTime d) => _hora.format(d.toLocal());

  static String quando(DateTime d) {
    final local = d.toLocal();
    final agora = DateTime.now();
    final hoje = DateTime(agora.year, agora.month, agora.day);
    final dia = DateTime(local.year, local.month, local.day);
    final diferenca = hoje.difference(dia).inDays;

    if (diferenca == 0) return 'Hoje, ${_hora.format(local)}';
    if (diferenca == 1) return 'Ontem, ${_hora.format(local)}';
    if (diferenca < 7) return _diaEHora.format(local);
    return '${_diaCurto.format(local)} às ${_hora.format(local)}';
  }

  static String duracao(int segundos) {
    final m = (segundos ~/ 60).toString().padLeft(2, '0');
    final s = (segundos % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  static String contagemRegressiva(DateTime ate) {
    final falta = ate.difference(DateTime.now());
    if (falta.isNegative) return 'encerrado';
    if (falta.inDays > 0) return '${falta.inDays} ${falta.inDays == 1 ? 'dia' : 'dias'}';
    if (falta.inHours > 0) return '${falta.inHours} h';
    return '${falta.inMinutes} min';
  }
}
