import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../dados/api.dart';
import '../dados/contratos.g.dart';
import '../dados/erros.dart';
import '../dados/fila_local.dart';
import '../dados/ws.dart';

/// Como a bolha aparece na tela.
enum EstadoDeEnvio { pendente, enviando, enviada, entregue, lida, falhou }

/// Uma linha da conversa: já no servidor ou ainda na fila local.
class ItemDaConversa {
  ItemDaConversa.doServidor(Mensagem daApi)
      : mensagem = daApi,
        pendente = null,
        estado = daApi.lidaEm != null ? EstadoDeEnvio.lida : EstadoDeEnvio.entregue;

  ItemDaConversa.daFila(this.pendente, this.estado) : mensagem = null;

  final Mensagem? mensagem;
  final MensagemPendente? pendente;
  final EstadoDeEnvio estado;

  String get chave => mensagem?.idNoApp ?? mensagem?.id ?? pendente!.idNoApp;
  DateTime get quando => mensagem?.criadaEm ?? pendente!.criadaEm;
  String? get texto => mensagem?.texto ?? pendente?.texto;
  bool get doCliente => mensagem == null || mensagem!.remetente == Remetente.customer;
  bool get doSistema => mensagem?.remetente == Remetente.system;
}

/// A conversa de um chamado.
///
/// Envio otimista: a bolha aparece na hora, marcada como pendente, e vira "enviada"
/// quando o servidor confirma. Sem rede, ela fica na fila local e sobe sozinha
/// depois — sem duplicar, porque o `idNoApp` é o mesmo na primeira tentativa e em
/// todas as seguintes, e o servidor devolve a mesma mensagem.
class ConversaEstado extends ChangeNotifier {
  ConversaEstado({
    required this.api,
    required this.canal,
    required this.fila,
    required this.chamado,
  }) {
    _assinatura = canal.eventos.listen(_receberEvento);
    // O que o atendente mandou com o socket caído não vem pelo socket: busca ao religar.
    _religou = canal.conectado.listen((ok) {
      if (ok && !carregando) unawaited(buscarOQueFaltou());
    });
    canal.assinar(chamado.id);
    carregar();
  }

  final Api api;
  final CanalDeEventos canal;
  final FilaLocal fila;
  final Chamado chamado;

  late final StreamSubscription<EventoWs> _assinatura;
  late final StreamSubscription<bool> _religou;

  final List<Mensagem> _doServidor = [];
  final Map<String, EstadoDeEnvio> _estadoDaFila = {};
  List<MensagemPendente> _pendentes = [];

  bool carregando = true;
  bool atendenteDigitando = false;
  String? erro;
  Timer? _pararDigitando;

  /// Servidor e fila juntos, em ordem de tempo.
  List<ItemDaConversa> get itens {
    final tudo = <ItemDaConversa>[
      ..._doServidor.map(ItemDaConversa.doServidor),
      ..._pendentes.map(
        (p) => ItemDaConversa.daFila(p, _estadoDaFila[p.idNoApp] ?? EstadoDeEnvio.pendente),
      ),
    ];
    tudo.sort((a, b) => a.quando.compareTo(b.quando));
    return tudo;
  }

  Future<void> carregar() async {
    try {
      final lista = await api.mensagens(chamado.id, limite: 100);
      _doServidor
        ..clear()
        ..addAll(lista);
      erro = null;
    } on ErroDaApi catch (e) {
      // Sem rede, a conversa que já estava na tela continua; só não atualiza.
      erro = e.semRede ? null : e.mensagem;
    }
    _pendentes = await fila.doChamado(chamado.id);
    carregando = false;
    notifyListeners();
    unawaited(_marcarComoLidas());
    unawaited(despacharFila());
  }

  /// Mensagens desde a última que a tela tem, sem piscar a conversa.
  Future<void> buscarOQueFaltou() async {
    DateTime? ultima;
    for (final m in _doServidor) {
      if (ultima == null || m.criadaEm.isAfter(ultima)) ultima = m.criadaEm;
    }
    try {
      final novas = await api.mensagens(chamado.id, desde: ultima, limite: 100);
      if (novas.isEmpty) return;
      novas.forEach(_reconciliar);
      notifyListeners();
      unawaited(_marcarComoLidas());
    } on ErroDaApi {
      // Sem rede de novo: a próxima religada tenta outra vez.
    }
  }

  Future<void> _marcarComoLidas() async {
    final naoLidas = _doServidor
        .where((m) => m.remetente != Remetente.customer && m.lidaEm == null)
        .map((m) => m.id)
        .toList();
    if (naoLidas.isEmpty) return;
    try {
      await api.marcarLidas(chamado.id, naoLidas);
    } on ErroDaApi {
      // Confirmação de leitura é cortesia: se falhar, tenta na próxima abertura.
    }
  }

  void _receberEvento(EventoWs evento) {
    switch (evento) {
      case EventoWsMensagemNova(chamadoId: final id, mensagem: final m) when id == chamado.id:
        // Pode ser a confirmação da mensagem que o próprio cliente acabou de mandar:
        // reconciliamos pelo idNoApp em vez de duplicar a bolha.
        _reconciliar(m);
        notifyListeners();
        unawaited(_marcarComoLidas());
      case EventoWsMensagemLida(chamadoId: final id, mensagemIds: final ids) when id == chamado.id:
        for (var i = 0; i < _doServidor.length; i++) {
          if (ids.contains(_doServidor[i].id) && _doServidor[i].lidaEm == null) {
            _doServidor[i] = _doServidor[i].copiarCom(lidaEm: DateTime.now());
          }
        }
        notifyListeners();
      case EventoWsDigitando(chamadoId: final id, quem: final quem, ativo: final ativo)
          when id == chamado.id && quem != Remetente.customer:
        atendenteDigitando = ativo;
        _pararDigitando?.cancel();
        if (ativo) {
          // Se o outro lado fechar o app sem avisar, o "digitando" ficaria para
          // sempre. Depois de 6 s sem novidade, some sozinho.
          _pararDigitando = Timer(const Duration(seconds: 6), () {
            atendenteDigitando = false;
            notifyListeners();
          });
        }
        notifyListeners();
      default:
        break;
    }
  }

  Future<void> _tirarDaFila(String idNoApp) async {
    _pendentes.removeWhere((p) => p.idNoApp == idNoApp);
    _estadoDaFila.remove(idNoApp);
    await fila.remover(idNoApp);
  }

  void _reconciliar(Mensagem m) {
    // Caminho do WebSocket: a confirmação pode chegar pelo socket antes da resposta
    // HTTP, e aí o `idNoApp` devolvido é o que liga o evento à bolha pendente.
    if (m.idNoApp != null) {
      unawaited(_tirarDaFila(m.idNoApp!));
    }
    final i = _doServidor.indexWhere((x) => x.id == m.id);
    if (i >= 0) {
      _doServidor[i] = m;
    } else {
      _doServidor.add(m);
    }
  }

  String _novoId() =>
      'app-${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}-${chamado.id.substring(0, 8)}';

  /// Enfileira e tenta mandar. A bolha aparece antes de a rede responder.
  Future<void> enviar({String? texto, Uint8List? anexo, String? mime, int? duracao}) async {
    final pendente = MensagemPendente(
      idNoApp: _novoId(),
      chamadoId: chamado.id,
      criadaEm: DateTime.now(),
      texto: texto,
      anexoBytes: anexo,
      anexoMime: mime,
      duracaoSegundos: duracao,
    );

    await fila.enfileirar(pendente);
    _pendentes.add(pendente);
    _estadoDaFila[pendente.idNoApp] = EstadoDeEnvio.enviando;
    notifyListeners();

    await _tentarEnviar(pendente);
  }

  /// Sobe tudo o que estiver parado. Chamado ao abrir a conversa e quando a rede volta.
  Future<void> despacharFila() async {
    for (final p in List<MensagemPendente>.from(_pendentes)) {
      final estadoAtual = _estadoDaFila[p.idNoApp];
      if (estadoAtual == EstadoDeEnvio.enviando) continue;
      await _tentarEnviar(p);
    }
  }

  Future<void> _tentarEnviar(MensagemPendente p) async {
    _estadoDaFila[p.idNoApp] = EstadoDeEnvio.enviando;
    notifyListeners();

    try {
      final midiaIds = <String>[];
      if (p.temAnexo) {
        midiaIds.add(await _subirAnexo(p));
      }

      final salva = await api.enviarMensagem(
        chamado.id,
        texto: p.texto,
        midiaIds: midiaIds,
        idNoApp: p.idNoApp,
      );

      // Tira da fila pelo id que ESTE envio usou, sem depender de o servidor
      // devolver o `idNoApp` de volta. Confiar no eco do servidor deixava a bolha
      // pendente na tela ao lado da confirmada — a mesma mensagem duas vezes.
      await _tirarDaFila(p.idNoApp);

      // O servidor devolve a mesma mensagem para o mesmo idNoApp, então reenviar
      // depois de um timeout não duplica nada na conversa.
      _reconciliar(salva);
      notifyListeners();
    } on ErroDaApi catch (e) {
      _estadoDaFila[p.idNoApp] = e.semRede ? EstadoDeEnvio.pendente : EstadoDeEnvio.falhou;
      await fila.atualizar(p.comFalha(e.mensagem));
      if (!e.semRede) erro = e.mensagem;
      notifyListeners();
    }
  }

  /// presign → PUT direto no MinIO → confirm. O arquivo não passa pela API.
  Future<String> _subirAnexo(MensagemPendente p) async {
    final autorizacao = await api.autorizarUpload(mime: p.anexoMime!, bytes: p.anexoBytes!.length);

    final envio = await http.put(
      Uri.parse(autorizacao.url),
      headers: {'content-type': p.anexoMime!},
      body: p.anexoBytes,
    );
    if (envio.statusCode >= 300) {
      throw ErroDaApi(codigo: 'interno', mensagem: 'Não conseguimos enviar o arquivo. Tente de novo.');
    }

    await api.confirmarUpload(autorizacao.midiaId, duracaoSegundos: p.duracaoSegundos);
    return autorizacao.midiaId;
  }

  void avisarQueDigita({required bool ativo}) =>
      canal.digitando(chamado.id, ativo: ativo);

  @override
  void dispose() {
    _pararDigitando?.cancel();
    _assinatura.cancel();
    _religou.cancel();
    // Sem `desassinar` aqui, de propósito. A sala é do app, não da tela: o
    // `ChamadosEstado` assina toda conversa em aberto para o contador de não lidas.
    // Desassinar ao sair da conversa fazia a resposta seguinte do atendente não
    // chegar a lugar nenhum até o próximo recarregamento da lista.
    super.dispose();
  }
}
