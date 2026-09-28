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

  /// "320 KB", "4,2 MB" — em português, com vírgula.
  static String tamanho(int bytes) {
    if (bytes < 1024 * 1024) return '${(bytes / 1024).ceil()} KB';
    return '${(bytes / 1024 / 1024).toStringAsFixed(1).replaceAll('.', ',')} MB';
  }

  static String contagemRegressiva(DateTime ate) {
    final falta = ate.difference(DateTime.now());
    if (falta.isNegative) return 'encerrado';
    if (falta.inDays > 0) return '${falta.inDays} ${falta.inDays == 1 ? 'dia' : 'dias'}';
    if (falta.inHours > 0) return '${falta.inHours} h';
    return '${falta.inMinutes} min';
  }

  /// "R$ 1.234,56". Dinheiro vem sempre em centavos inteiros da API — nada de
  /// `double` guardando valor, que arredonda R$ 79,90 para R$ 79,89 um dia.
  static String reais(int centavos) {
    final partes = (centavos / 100).toStringAsFixed(2).split('.');
    final inteiro = partes[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => '.');
    return 'R\$ $inteiro,${partes[1]}';
  }

  /// "AAAA-MM-DD" (como o IXC manda) → "15/10/2026". Texto que não é data volta como veio.
  static String data(String aaaaMmDd) {
    final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(aaaaMmDd);
    return m == null ? aaaaMmDd : '${m[3]}/${m[2]}/${m[1]}';
  }
}
