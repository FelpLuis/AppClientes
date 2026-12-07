import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/armazenamento.dart';
import 'package:updown_assinante/dados/contratos.g.dart';
import 'package:updown_assinante/dados/fila_local.dart';
import 'package:updown_assinante/dados/ws.dart';
import 'package:updown_assinante/estado/conversa_estado.dart';

import 'ajuda_de_teste.dart';

String jwtQueVenceEm(DateTime exp) {
  String parte(Map<String, Object> m) => base64Url.encode(utf8.encode(jsonEncode(m))).replaceAll('=', '');
  return '${parte({'alg': 'HS256'})}.${parte({'exp': exp.millisecondsSinceEpoch ~/ 1000})}.assinatura';
}

void main() {
  group('token do WebSocket', () {
    final agora = DateTime(2026, 12, 7, 14);

    test('token com folga não renova', () {
      expect(Api.venceEmBreve(jwtQueVenceEm(agora.add(const Duration(minutes: 10))), agora), isFalse);
    });

    test('token vencido ou a menos de 1 min de vencer renova', () {
      expect(Api.venceEmBreve(jwtQueVenceEm(agora.subtract(const Duration(minutes: 1))), agora), isTrue);
      expect(Api.venceEmBreve(jwtQueVenceEm(agora.add(const Duration(seconds: 30))), agora), isTrue);
    });

    test('token ilegível segue como está (renovar à toa derrubaria a sessão)', () {
      expect(Api.venceEmBreve('nao-e-jwt', agora), isFalse);
    });
  });

  test('ao religar o socket, a conversa traz o que chegou com ele caído, sem duplicar', () async {
    SharedPreferences.setMockInitialValues({});
    final rede = ApiDeMentira();
    final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
    await api.definirSessao(sessaoDeTeste());
    const caminho = 'GET /tickets/33333333-3333-4333-8333-333333333333/messages';
    final minha = mensagemDeTeste(texto: 'caiu a internet');
    rede.responder(caminho, [minha.paraJson()]);
    rede.responder('POST /tickets/33333333-3333-4333-8333-333333333333/read', {'marcadas': 0});

    final conversa = ConversaEstado(api: api, canal: CanalDeEventos(), fila: FilaLocal(), chamado: chamadoDeTeste());
    await Future<void>.delayed(Duration.zero);
    while (conversa.carregando) {
      await Future<void>.delayed(const Duration(milliseconds: 10));
    }

    final resposta = mensagemDeTeste(
      id: '55555555-5555-4555-8555-555555555555',
      texto: 'Vou verificar o sinal.',
      de: Remetente.staff,
    );
    rede.responder(caminho, [minha.paraJson(), resposta.paraJson()]);
    await conversa.buscarOQueFaltou();

    expect(conversa.itens.map((i) => i.mensagem?.texto), ['caiu a internet', 'Vou verificar o sinal.']);
    conversa.dispose();
  });

  test('sem rede para renovar o token do socket, a sessão continua', () async {
    final rede = ApiDeMentira();
    final api = Api(armazenamento: ArmazenamentoEmMemoria(), cliente: rede);
    var perdeu = false;
    api.aoPerderSessao = () => perdeu = true;
    final vencido = jwtQueVenceEm(DateTime.now().subtract(const Duration(minutes: 5)));
    await api.definirSessao(Sessao.deJson({...sessaoDeTeste().paraJson(), 'accessToken': vencido}));
    rede.semRede.add('POST /auth/refresh');

    expect(await api.tokenParaSocket(), isNull);
    expect(perdeu, isFalse);
    expect(api.sessao, isNotNull);
  });
}
