/// CPF e CNPJ: máscara e dígito verificador.
///
/// A validação acontece no app para o cliente saber que digitou errado *antes* de
/// esperar a resposta da rede — e acontece de novo no servidor, porque validação de
/// cliente é conveniência, nunca garantia.
class Documento {
  const Documento._();

  static String apenasDigitos(String valor) => valor.replaceAll(RegExp(r'[^0-9]'), '');

  static bool ehCnpj(String valor) => apenasDigitos(valor).length > 11;

  /// Formata conforme o cliente digita, decidindo CPF ou CNPJ pelo comprimento.
  static String formatar(String valor) {
    final d = apenasDigitos(valor);
    if (d.length <= 11) {
      final buffer = StringBuffer();
      for (var i = 0; i < d.length; i++) {
        if (i == 3 || i == 6) buffer.write('.');
        if (i == 9) buffer.write('-');
        buffer.write(d[i]);
      }
      return buffer.toString();
    }
    final buffer = StringBuffer();
    for (var i = 0; i < d.length && i < 14; i++) {
      if (i == 2 || i == 5) buffer.write('.');
      if (i == 8) buffer.write('/');
      if (i == 12) buffer.write('-');
      buffer.write(d[i]);
    }
    return buffer.toString();
  }

  static bool valido(String valor) {
    final d = apenasDigitos(valor);
    if (d.length == 11) return _cpfValido(d);
    if (d.length == 14) return _cnpjValido(d);
    return false;
  }

  static bool _cpfValido(String d) {
    if (RegExp(r'^(\d)\1{10}$').hasMatch(d)) return false;
    final base = d.substring(0, 9).split('').map(int.parse).toList();
    final d1 = _digitoCpf(base, 10);
    final d2 = _digitoCpf([...base, d1], 11);
    return d[9] == '$d1' && d[10] == '$d2';
  }

  static int _digitoCpf(List<int> numeros, int pesoInicial) {
    var soma = 0;
    for (var i = 0; i < numeros.length; i++) {
      soma += numeros[i] * (pesoInicial - i);
    }
    final resto = (soma * 10) % 11;
    return resto >= 10 ? 0 : resto;
  }

  static bool _cnpjValido(String d) {
    if (RegExp(r'^(\d)\1{13}$').hasMatch(d)) return false;
    final base = d.substring(0, 12).split('').map(int.parse).toList();
    final d1 = _digitoCnpj(base);
    final d2 = _digitoCnpj([...base, d1]);
    return d[12] == '$d1' && d[13] == '$d2';
  }

  static int _digitoCnpj(List<int> numeros) {
    const pesos12 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const pesos13 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    final pesos = numeros.length == 12 ? pesos12 : pesos13;
    var soma = 0;
    for (var i = 0; i < numeros.length; i++) {
      soma += numeros[i] * pesos[i];
    }
    final resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  }
}
