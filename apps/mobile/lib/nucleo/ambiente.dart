/// Endereços do backend.
///
/// Vêm por `--dart-define` para o mesmo binário servir emulador, aparelho físico e
/// web sem recompilar código. O padrão é o da máquina de desenvolvimento.
///
///   flutter run -d chrome
///   flutter run -d android --dart-define=API_URL=http://192.168.0.10:3000 \
///                          --dart-define=WS_URL=ws://192.168.0.10:3001/ws
class Ambiente {
  const Ambiente._();

  static const String apiUrl = String.fromEnvironment(
    'API_URL',
    defaultValue: 'http://localhost:3000',
  );

  static const String wsUrl = String.fromEnvironment(
    'WS_URL',
    defaultValue: 'ws://localhost:3001/ws',
  );

  /// Servidor Speedtest (Ookla) da UpDown, em Cubatão — o mesmo que aparece no
  /// speedtest.net. O teste de velocidade do app mede até ele.
  static const String speedtestUrl = String.fromEnvironment(
    'SPEEDTEST_URL',
    defaultValue: 'wss://speedtest.updowntelecom.com.br:8080/ws',
  );

  /// Nome e cidade do servidor como o speedtest.net os mostra (conferido em 01/10/2026).
  static const String speedtestNome = 'UPDOWN TELECOM';
  static const String speedtestCidade = 'Cubatão';

  static const String versaoApp = '0.3.7';

  /// Mostra na tela a causa técnica de uma falha de rede.
  ///
  /// Desligado por padrão: a mensagem que o assinante lê é em português e sem
  /// jargão. Ligado só em build de investigação, quando o aparelho está longe da
  /// máquina e não há como ler o log — sem isso, toda falha vira a mesma frase e
  /// a causa se perde.
  ///
  ///   flutter build apk --release --dart-define=DIAGNOSTICO=true
  static const bool diagnostico = bool.fromEnvironment('DIAGNOSTICO');

  /// Em 4G o app não baixa mídia pesada sozinho (§13.5). A miniatura sempre vem;
  /// o arquivo cheio só com toque.
  static const int limiteAutomaticoDeBytes = 300 * 1024;
}
