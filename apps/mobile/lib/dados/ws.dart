import 'dart:async';
import 'dart:convert';

import 'package:web_socket_channel/web_socket_channel.dart';

import '../nucleo/ambiente.dart';
import 'contratos.g.dart';

/// Canal de tempo real com o ws-gw.
///
/// O token vai no handshake — por header em aparelho nativo, pelo subprotocolo
/// `bearer` no navegador, que não deixa mandar header. Nunca na query string: ela
/// aparece em log de proxy e no histórico, e um token vazado é uma sessão inteira.
///
/// Reconecta sozinho com espera crescente. Ao voltar, quem escuta pede à API tudo o
/// que chegou desde a última mensagem recebida (`?desde=`) — o socket entrega o que
/// acontece agora, e o histórico perdido vem por HTTP.
class CanalDeEventos {
  CanalDeEventos();

  WebSocketChannel? _canal;
  StreamSubscription<dynamic>? _assinatura;
  Timer? _religar;
  String? _token;
  bool _encerrado = false;
  int _tentativas = 0;

  final _eventos = StreamController<EventoWs>.broadcast();
  final _conexao = StreamController<bool>.broadcast();
  final Set<String> _salas = {};

  Stream<EventoWs> get eventos => _eventos.stream;
  Stream<bool> get conectado => _conexao.stream;
  bool get estaConectado => _canal != null;

  void conectar(String token) {
    _token = token;
    _encerrado = false;
    _abrir();
  }

  void _abrir() {
    if (_encerrado || _token == null) return;
    _fecharCanal();

    try {
      _canal = WebSocketChannel.connect(Uri.parse(Ambiente.wsUrl), protocols: ['bearer', _token!]);
      _assinatura = _canal!.stream.listen(
        _receber,
        onDone: _cair,
        onError: (Object _) => _cair(),
        cancelOnError: true,
      );
      _tentativas = 0;
      _conexao.add(true);
      // Reassina as conversas que estavam abertas antes da queda: para quem está
      // olhando a tela, a reconexão tem que ser invisível.
      for (final sala in _salas) {
        _mandar({'tipo': 'assinar', 'chamadoId': sala});
      }
    } catch (_) {
      _cair();
    }
  }

  void _receber(dynamic bruto) {
    try {
      final j = jsonDecode(bruto as String) as Map<String, dynamic>;
      // `conectado` e `pong` são do protocolo do gateway, não eventos de negócio.
      if (j['tipo'] == 'conectado' || j['tipo'] == 'pong') return;
      _eventos.add(EventoWs.deJson(j));
    } catch (_) {
      // Mensagem que não entendemos não pode derrubar o canal.
    }
  }

  void _cair() {
    _fecharCanal();
    _conexao.add(false);
    if (_encerrado) return;

    // Espera crescente até 30 s. Reconectar em rajada com a rede oscilando só piora:
    // o servidor leva a tempestade e o celular queima bateria.
    _tentativas = (_tentativas + 1).clamp(1, 6);
    final espera = Duration(seconds: [1, 2, 4, 8, 15, 30][_tentativas - 1]);
    _religar?.cancel();
    _religar = Timer(espera, _abrir);
  }

  void _fecharCanal() {
    _assinatura?.cancel();
    _assinatura = null;
    _canal?.sink.close();
    _canal = null;
  }

  void _mandar(Map<String, dynamic> comando) {
    if (_canal == null) return;
    _canal!.sink.add(jsonEncode(comando));
  }

  void assinar(String chamadoId) {
    _salas.add(chamadoId);
    _mandar({'tipo': 'assinar', 'chamadoId': chamadoId});
  }

  void desassinar(String chamadoId) {
    _salas.remove(chamadoId);
    _mandar({'tipo': 'desassinar', 'chamadoId': chamadoId});
  }

  void digitando(String chamadoId, {required bool ativo}) =>
      _mandar({'tipo': 'digitando', 'chamadoId': chamadoId, 'ativo': ativo});

  void encerrar() {
    _encerrado = true;
    _religar?.cancel();
    _salas.clear();
    _fecharCanal();
  }

  void descartar() {
    encerrar();
    _eventos.close();
    _conexao.close();
  }
}
