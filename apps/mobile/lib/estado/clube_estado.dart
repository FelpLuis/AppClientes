import 'package:flutter/foundation.dart';

import '../dados/api.dart';
import '../dados/contratos.g.dart';
import '../dados/erros.dart';

/// O clube de cupons (§10).
///
/// Duas decisões que moldam este objeto:
///
///  1. **A cota que decide é a do servidor.** A tela desabilita o botão quando
///     `podeResgatar` é falso, mas isso é conveniência: quem garante é a constraint
///     no banco. Por isso a recusa de cota não é tratada como erro de sistema — ela
///     é resposta esperada, e vira texto no cartão.
///
///  2. **O cupom resgatado entra na lista local na hora.** Recarregar tudo depois do
///     resgate faria o cliente esperar de novo para ver o QR que ele acabou de pedir.
class ClubeEstado extends ChangeNotifier {
  ClubeEstado({required this.api});

  final Api api;

  List<OfertaDoClube> ofertas = [];
  List<Cupom> cupons = [];

  ConsultaDoClubeCategoria? categoria;
  String busca = '';

  bool carregando = false;
  String? erro;

  /// A oferta cujo resgate está em curso. A tela mostra o progresso só nela.
  String? resgatando;

  /// Chave de idempotência por oferta, viva enquanto a tentativa não conclui.
  ///
  /// Mesma lição do autoatendimento: se a rede cair entre o pedido e a resposta, o
  /// app repete com a MESMA chave e o servidor devolve o cupom que já emitiu, em vez
  /// de queimar mais uma unidade da cota.
  final Map<String, String> _chaves = {};

  Future<void> carregar() async {
    carregando = true;
    notifyListeners();
    try {
      final resultados = await Future.wait([
        api.ofertasDoClube(
          categoria: categoria?.valor,
          busca: busca.trim().length >= 2 ? busca.trim() : null,
        ),
        api.meusCupons(),
      ]);
      ofertas = resultados[0] as List<OfertaDoClube>;
      cupons = resultados[1] as List<Cupom>;
      erro = null;
    } on ErroDaApi catch (e) {
      erro = e.mensagem;
    } catch (_) {
      erro = 'Não deu para carregar o clube agora.';
    } finally {
      carregando = false;
      notifyListeners();
    }
  }

  Future<void> filtrarPor(ConsultaDoClubeCategoria? nova) async {
    categoria = nova;
    await carregar();
  }

  Future<void> buscar(String texto) async {
    busca = texto;
    await carregar();
  }

  /// Resgata e devolve o cupom, ou a mensagem de recusa.
  ///
  /// A recusa por cota volta como texto e não como exceção: "os cupons acabaram" é
  /// uma resposta do produto, não uma falha do app, e a tela a trata como tal.
  Future<({Cupom? cupom, String? recusa})> resgatar(String ofertaId) async {
    resgatando = ofertaId;
    notifyListeners();

    final chave = _chaves.putIfAbsent(
      ofertaId,
      () => 'resgate-$ofertaId-${DateTime.now().microsecondsSinceEpoch}',
    );
    try {
      final cupom = await api.resgatarCupom(ofertaId, idempotencia: chave);
      _chaves.remove(ofertaId);
      cupons = [cupom, ...cupons];
      // A oferta some da lista de resgatáveis sem recarregar a tela inteira.
      ofertas = [
        for (final o in ofertas)
          if (o.id == ofertaId)
            OfertaDoClube(
              id: o.id,
              parceiroId: o.parceiroId,
              parceiro: o.parceiro,
              categoria: o.categoria,
              logoUrl: o.logoUrl,
              siteUrl: o.siteUrl,
              titulo: o.titulo,
              regrasMd: o.regrasMd,
              tipoDesconto: o.tipoDesconto,
              valorDesconto: o.valorDesconto,
              selo: o.selo,
              terminaEm: o.terminaEm,
              restantes: o.restantes == null ? null : (o.restantes! - 1).clamp(0, 1 << 30),
              podeResgatar: false,
              impedimento: OfertaDoClubeImpedimento.jaResgatou,
              cupomId: cupom.id,
            )
          else
            o,
      ];
      return (cupom: cupom, recusa: null);
    } on ErroDaApi catch (e) {
      // A chave morre na recusa do servidor: nada foi emitido, e repetir a mesma
      // chave faria o servidor devolver a recusa velha para sempre.
      _chaves.remove(ofertaId);
      return (cupom: null, recusa: e.mensagem);
    } catch (_) {
      // Rede caída: a chave SOBREVIVE. O app não sabe se o cupom foi emitido.
      return (cupom: null, recusa: 'Você está sem conexão. Tente de novo em instantes.');
    } finally {
      resgatando = null;
      notifyListeners();
    }
  }
}
