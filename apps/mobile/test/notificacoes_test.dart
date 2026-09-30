import 'package:flutter_test/flutter_test.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/notificacoes.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/chamados_estado.dart';

import 'ajuda_de_teste.dart';

/// O toque na notificação precisa levar à conversa certa — inclusive quando é ele que
/// abre o app, antes de existir tela para recebê-lo.
void main() {
  group('destino do toque', () {
    test('push de mensagem abre a conversa dela', () {
      final d = DestinoDoToque.deDados({'tipo': 'mensagem', 'chamadoId': 'ch1', 'protocolo': 'x'});
      expect(d, isA<AbrirConversa>());
      expect((d! as AbrirConversa).chamadoId, 'ch1');
    });

    test('push de campanha leva às campanhas', () {
      expect(DestinoDoToque.deDados({'tipo': 'campanha', 'campanhaId': 'c1'}), isA<AbrirCampanhas>());
    });

    test('push sem conversa ou de tipo desconhecido não leva a lugar nenhum', () {
      expect(DestinoDoToque.deDados({'tipo': 'mensagem'}), isNull);
      expect(DestinoDoToque.deDados({'tipo': 'outro'}), isNull);
      expect(DestinoDoToque.deDados({}), isNull);
    });

    test('notificação local diz o mesmo pelo payload', () {
      expect((DestinoDoToque.dePayload('mensagem:ch1')! as AbrirConversa).chamadoId, 'ch1');
      expect(DestinoDoToque.dePayload('campanha:c1'), isA<AbrirCampanhas>());
      expect(DestinoDoToque.dePayload(null), isNull);
      expect(DestinoDoToque.dePayload('lixo'), isNull);
    });
  });

  group('toque que chega cedo', () {
    test('sem ninguém ouvindo, fica guardado para o casco e só é entregue uma vez', () {
      final n = Notificacoes();
      n.simularToque(const AbrirConversa('ch1'));
      expect((n.consumirPendente()! as AbrirConversa).chamadoId, 'ch1');
      expect(n.consumirPendente(), isNull);
    });

    test('com o casco ouvindo, vai direto pelo fluxo', () async {
      final n = Notificacoes();
      final recebidos = <DestinoDoToque>[];
      final sub = n.toques.listen(recebidos.add);
      n.simularToque(const AbrirCampanhas());
      await Future<void>.delayed(Duration.zero);
      expect(recebidos, [isA<AbrirCampanhas>()]);
      expect(n.consumirPendente(), isNull);
      await sub.cancel();
    });
  });

  test('resposta na conversa que está na tela não vira notificação', () {
    final n = Notificacoes();
    final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: ApiDeMentira());
    final estado = ChamadosEstado(api: api, canal: CanalDeEventos(), notificacoes: n);

    expect(n.conversaNaTela('ch1'), isFalse);
    estado.entrouNaConversa('ch1');
    expect(n.conversaNaTela('ch1'), isTrue);
    expect(n.conversaNaTela('ch2'), isFalse);
    estado.saiuDaConversa('ch1');
    expect(n.conversaNaTela('ch1'), isFalse);
  });
}
