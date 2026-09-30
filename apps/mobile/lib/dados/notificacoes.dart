import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// Para onde o toque numa notificação leva.
sealed class DestinoDoToque {
  const DestinoDoToque();

  /// O `payload` da notificação local e o `data` do push dizem a mesma coisa em
  /// formatos diferentes; os dois terminam aqui.
  static DestinoDoToque? deDados(Map<String, dynamic> dados) {
    final chamadoId = dados['chamadoId'];
    if (dados['tipo'] == 'mensagem' && chamadoId is String && chamadoId.isNotEmpty) {
      return AbrirConversa(chamadoId);
    }
    if (dados['tipo'] == 'campanha') return const AbrirCampanhas();
    return null;
  }

  static DestinoDoToque? dePayload(String? payload) {
    if (payload == null) return null;
    if (payload.startsWith('mensagem:')) return AbrirConversa(payload.substring('mensagem:'.length));
    if (payload.startsWith('campanha:')) return const AbrirCampanhas();
    return null;
  }
}

class AbrirConversa extends DestinoDoToque {
  const AbrirConversa(this.chamadoId);
  final String chamadoId;
}

class AbrirCampanhas extends DestinoDoToque {
  const AbrirCampanhas();
}

/// Aviso na aba de notificações do celular: resposta do atendimento e campanha nova.
///
/// Dois caminhos, porque cada um cobre um buraco do outro:
///
/// - **Push (Firebase)** chega com o app fechado. Só existe quando o APK foi gerado com
///   o `google-services.json` do projeto (ver `android/app/build.gradle.kts`); sem ele
///   `Firebase.initializeApp` falha e [pushLigado] fica falso.
/// - **Socket**: sem Firebase, a mensagem que chega pelo canal de eventos vira
///   notificação local — vale enquanto o app estiver vivo, mesmo em segundo plano.
///
/// Com o Firebase ligado o socket NÃO notifica: o mesmo aviso tocaria duas vezes.
///
/// Os ids de canal e o `tag` por conversa são os mesmos que a API usa
/// (`apps/api/src/notificacoes/avisos.ts`): o aviso do push e o local de uma mesma
/// conversa se substituem em vez de empilhar.
class Notificacoes {
  Notificacoes();

  static const canalAtendimento = 'atendimento';
  static const canalCampanhas = 'campanhas';
  static const topicoCampanhas = 'campanhas';

  final _local = FlutterLocalNotificationsPlugin();
  final _toques = StreamController<DestinoDoToque>.broadcast();
  DestinoDoToque? _pendente;
  Future<void>? _inicio;
  StreamSubscription<String>? _renovacaoDoToken;
  Future<void> Function(String? token)? _registrar;

  /// Firebase configurado neste APK.
  bool pushLigado = false;

  /// Conversa que está na tela: resposta que chega nela não vira notificação.
  bool Function(String chamadoId) conversaNaTela = _nenhuma;
  static bool _nenhuma(String _) => false;

  /// Web e testes ficam de fora: no navegador a demonstração não precisa de aviso, e
  /// o `flutter test` não tem os plugins nativos.
  static bool get suportado => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  Stream<DestinoDoToque> get toques => _toques.stream;

  /// Toque que abriu o app antes de o casco existir (app fechado, ou ainda no login).
  DestinoDoToque? consumirPendente() {
    final p = _pendente;
    _pendente = null;
    return p;
  }

  Future<void> iniciar() => _inicio ??= _iniciar();

  Future<void> _iniciar() async {
    if (!suportado) return;
    try {
      await _local.initialize(
        settings: const InitializationSettings(
          android: AndroidInitializationSettings('ic_notificacao'),
        ),
        onDidReceiveNotificationResponse: (r) => _tocou(DestinoDoToque.dePayload(r.payload)),
      );
      final android = _android;
      await android?.createNotificationChannel(const AndroidNotificationChannel(
        canalAtendimento,
        'Atendimento',
        description: 'Respostas do atendimento da UpDown',
        importance: Importance.high,
      ));
      await android?.createNotificationChannel(const AndroidNotificationChannel(
        canalCampanhas,
        'Campanhas e avisos',
        description: 'Sorteios, promoções e avisos de manutenção',
      ));
      final lancamento = await _local.getNotificationAppLaunchDetails();
      if (lancamento?.didNotificationLaunchApp ?? false) {
        _tocou(DestinoDoToque.dePayload(lancamento!.notificationResponse?.payload));
      }
    } catch (e) {
      debugPrint('notificação local indisponível: $e');
      return;
    }

    try {
      await Firebase.initializeApp();
      pushLigado = true;
    } catch (e) {
      // APK sem google-services.json: segue só com o aviso pelo socket.
      debugPrint('push desligado neste APK: $e');
      return;
    }
    FirebaseMessaging.onMessage.listen(_chegouComAppAberto);
    FirebaseMessaging.onMessageOpenedApp.listen((m) => _tocou(DestinoDoToque.deDados(m.data)));
    final inicial = await FirebaseMessaging.instance.getInitialMessage();
    if (inicial != null) _tocou(DestinoDoToque.deDados(inicial.data));
  }

  AndroidFlutterLocalNotificationsPlugin? get _android =>
      _local.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();

  /// Depois de entrar: pede a permissão (Android 13+), manda o token para a API e
  /// assina as campanhas. Falha aqui nunca impede o app de funcionar.
  Future<void> ativar(Future<void> Function(String? token) registrar) async {
    if (!suportado) return;
    await iniciar();
    _registrar = registrar;
    try {
      final permitido = await _android?.requestNotificationsPermission() ?? true;
      if (!pushLigado) return;
      final fcm = FirebaseMessaging.instance;
      await registrar(permitido ? await fcm.getToken() : null);
      _renovacaoDoToken ??= fcm.onTokenRefresh.listen((t) => _registrar?.call(t));
      if (permitido) await fcm.subscribeToTopic(topicoCampanhas);
    } catch (e) {
      // Celular sem Google Play Services, ou sem rede agora: o socket ainda avisa.
      debugPrint('não foi possível ativar o push: $e');
    }
  }

  /// Ao sair: celular de quem saiu não recebe campanha nem mostra conversa antiga.
  /// O token some da API no próprio logout.
  Future<void> desativar() async {
    _registrar = null;
    if (!suportado) return;
    try {
      if (pushLigado) await FirebaseMessaging.instance.unsubscribeFromTopic(topicoCampanhas);
      await _local.cancelAll();
    } catch (e) {
      debugPrint('não foi possível desativar o push: $e');
    }
  }

  /// Mensagem chegou pelo socket. Só notifica sem Firebase (senão tocaria duas vezes).
  void mensagemPeloSocket({required String chamadoId, required String titulo, required String texto}) {
    if (pushLigado || conversaNaTela(chamadoId)) return;
    unawaited(_mostrarMensagem(chamadoId: chamadoId, titulo: titulo, texto: texto));
  }

  /// O cliente abriu a conversa: o aviso dela sai da aba de notificações.
  void conversaAberta(String chamadoId) {
    if (!suportado) return;
    unawaited(_local.cancel(id: 0, tag: _tagDaConversa(chamadoId)).catchError((Object _) {}));
  }

  /// Com o app aberto o Android não mostra o push sozinho: quem mostra somos nós.
  void _chegouComAppAberto(RemoteMessage m) {
    final n = m.notification;
    final destino = DestinoDoToque.deDados(m.data);
    if (n == null || destino == null) return;
    switch (destino) {
      case AbrirConversa(:final chamadoId):
        if (conversaNaTela(chamadoId)) return;
        unawaited(_mostrarMensagem(chamadoId: chamadoId, titulo: n.title ?? '', texto: n.body ?? ''));
      case AbrirCampanhas():
        final id = m.data['campanhaId'] as String? ?? '';
        unawaited(_mostrar(
          tag: 'campanha-$id',
          canal: canalCampanhas,
          nomeDoCanal: 'Campanhas e avisos',
          titulo: n.title ?? '',
          texto: n.body ?? '',
          payload: 'campanha:$id',
          importancia: Importance.defaultImportance,
        ));
    }
  }

  static String _tagDaConversa(String chamadoId) => 'chamado-$chamadoId';

  Future<void> _mostrarMensagem({
    required String chamadoId,
    required String titulo,
    required String texto,
  }) =>
      _mostrar(
        tag: _tagDaConversa(chamadoId),
        canal: canalAtendimento,
        nomeDoCanal: 'Atendimento',
        titulo: titulo.isEmpty ? 'Atendimento UpDown' : titulo,
        texto: texto,
        payload: 'mensagem:$chamadoId',
        importancia: Importance.high,
      );

  Future<void> _mostrar({
    required String tag,
    required String canal,
    required String nomeDoCanal,
    required String titulo,
    required String texto,
    required String payload,
    required Importance importancia,
  }) async {
    if (!suportado) return;
    try {
      // id 0 + tag: é a mesma chave que o Android usa para o push do FCM, então o
      // aviso local e o do push de uma conversa se substituem.
      await _local.show(
        id: 0,
        title: titulo,
        body: texto,
        payload: payload,
        notificationDetails: NotificationDetails(
          android: AndroidNotificationDetails(
            canal,
            nomeDoCanal,
            importance: importancia,
            priority: importancia == Importance.high ? Priority.high : Priority.defaultPriority,
            tag: tag,
            icon: 'ic_notificacao',
            styleInformation: BigTextStyleInformation(texto),
          ),
        ),
      );
    } catch (e) {
      debugPrint('não foi possível mostrar a notificação: $e');
    }
  }

  @visibleForTesting
  void simularToque(DestinoDoToque destino) => _tocou(destino);

  void _tocou(DestinoDoToque? destino) {
    if (destino == null) return;
    if (_toques.hasListener) {
      _toques.add(destino);
    } else {
      _pendente = destino;
    }
  }

  void descartar() {
    unawaited(_renovacaoDoToken?.cancel());
    unawaited(_toques.close());
  }
}
