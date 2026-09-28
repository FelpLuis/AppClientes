import 'dart:convert';
import 'dart:io';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:http/http.dart' as http;
import 'package:updown_assinante/dados/api.dart';
import 'package:updown_assinante/dados/contratos.g.dart';
import 'package:updown_assinante/estado/conexao_estado.dart';

/// Respostas de mentira para o cliente HTTP, por rota.
///
/// Não é mock de banco (o e2e de verdade é o da sessão 2, contra Postgres real): aqui
/// o que se testa é a TELA — se o toque abre a folha, se a mensagem aparece antes da
/// resposta, se o estado do envio muda. Para isso, a rede precisa ser previsível.
class ApiDeMentira extends http.BaseClient {
  ApiDeMentira();

  final List<http.BaseRequest> chamadas = [];
  final Map<String, Object> respostas = {};

  /// Status por rota, quando não for o padrão. É o que permite testar a recusa do
  /// servidor — 409 de "você já está liberado" não é o mesmo caso que rede caída, e
  /// o app trata os dois de formas diferentes de propósito.
  final Map<String, int> status = {};

  /// Rotas em que o envio estoura antes de chegar ao servidor. Aqui o app não sabe
  /// se a ação executou, e é justamente isso que muda o comportamento dele.
  final Set<String> semRede = {};

  /// Segura a próxima resposta até `liberar()` — para observar o estado "enviando".
  bool segurar = false;
  final List<void Function()> _presos = [];

  void liberar() {
    for (final f in List.of(_presos)) {
      f();
    }
    _presos.clear();
  }

  void responder(String metodoEcaminho, Object corpo) => respostas[metodoEcaminho] = corpo;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    chamadas.add(request);
    final chave = '${request.method} ${request.url.path}';

    if (semRede.contains(chave)) throw const SocketException('sem rede (de teste)');

    final corpo = respostas[chave];

    if (corpo == null) {
      return http.StreamedResponse(
        Stream.value(utf8.encode(jsonEncode({'codigo': 'nao_encontrado', 'mensagem': 'Rota sem resposta de teste: $chave'}))),
        404,
      );
    }

    if (segurar) {
      await Future<void>.delayed(const Duration(milliseconds: 5));
    }

    return http.StreamedResponse(
      Stream.value(utf8.encode(jsonEncode(corpo))),
      status[chave] ?? (request.method == 'POST' && chave.endsWith('/tickets') ? 201 : 200),
      headers: {'content-type': 'application/json'},
    );
  }
}

/// "Meu Wi-Fi" sem o plugin: o sistema responde [rede], e as trocas vêm de [mudancas].
ConexaoEstado conexaoDeTeste(
  Api api, {
  List<ConnectivityResult> rede = const [ConnectivityResult.wifi],
  Stream<List<ConnectivityResult>>? mudancas,
  bool naWeb = false,
}) =>
    ConexaoEstado(
      api: api,
      consultar: () async => rede,
      mudancas: mudancas ?? const Stream.empty(),
      naWeb: naWeb,
    );

Sessao sessaoDeTeste({bool empresa = false}) => Sessao(
      accessToken: 'token-de-teste',
      refreshToken: 'refresh-de-teste',
      expiraEm: 900,
      appInstallId: '11111111-1111-4111-8111-111111111111',
      cliente: SessaoCliente(
        id: '22222222-2222-4222-8222-222222222222',
        nome: empresa ? 'Padaria Barbosa LTDA' : 'Nelson Santos',
        documentoMascarado: empresa ? '**.639.555/0001-**' : '***.995.778-**',
        ehEmpresa: empresa,
      ),
    );

Chamado chamadoDeTeste({String protocolo = '20260921-000001', Canal canal = Canal.suporte}) => Chamado(
      id: '33333333-3333-4333-8333-333333333333',
      protocolo: protocolo,
      canal: canal,
      subtipo: null,
      assunto: 'Internet caindo à noite',
      status: StatusChamado.aberto,
      prioridade: canal == Canal.suporte ? 3 : 2,
      abertoEm: DateTime(2026, 9, 21, 9, 30),
      fechadoEm: null,
      slaVenceEm: DateTime(2026, 9, 21, 10, 30),
      naoLidas: 0,
      ultimaMensagem: null,
    );

Mensagem mensagemDeTeste({
  String id = '44444444-4444-4444-8444-444444444444',
  String? texto = 'Olá',
  Remetente de = Remetente.customer,
  String? idNoApp,
}) =>
    Mensagem(
      id: id,
      chamadoId: '33333333-3333-4333-8333-333333333333',
      tipo: TipoMensagem.texto,
      remetente: de,
      remetenteNome: null,
      texto: texto,
      midias: const [],
      idNoApp: idNoApp,
      criadaEm: DateTime(2026, 9, 21, 9, 31),
      lidaEm: null,
    );

const contratoDeTesteId = '66666666-6666-4666-8666-666666666666';

Map<String, Object?> contratoDeTeste({int down = 300, int up = 150}) => {
      'id': contratoDeTesteId,
      'plano': 'UpDown $down Mega',
      'velocidadeDownMbps': down,
      'velocidadeUpMbps': up,
      'status': 'ativo',
      'enderecoResumido': 'Rua Lima, 892',
      'inadimplente': false,
      'diasEmAtraso': 0,
      'simulado': false,
    };

