/// Erro vindo da API, já no formato que a tela mostra.
///
/// A API devolve mensagem em português, sem jargão — o app repassa em vez de
/// inventar texto próprio, senão a mesma falha ganha duas redações diferentes.
class ErroDaApi implements Exception {
  ErroDaApi({
    required this.codigo,
    required this.mensagem,
    this.requestId,
    this.status,
    this.campos = const {},
    this.detalhe,
  });

  final String codigo;
  final String mensagem;

  /// O código que o cliente repete para o atendente. Aparece no rodapé do erro.
  final String? requestId;
  final int? status;

  /// campo -> problema, para marcar o campo errado no formulário.
  final Map<String, String> campos;

  /// Causa técnica, quando houve uma. Nunca vai para a tela do assinante —
  /// só aparece em build com `DIAGNOSTICO=true`.
  final String? detalhe;

  bool get semSessao => codigo == 'nao_autenticado' || status == 401;
  bool get semRede => codigo == 'sem_rede';

  factory ErroDaApi.semRede({String? detalhe}) => ErroDaApi(
        codigo: 'sem_rede',
        mensagem: 'Você está sem conexão. Vamos tentar de novo quando a internet voltar.',
        detalhe: detalhe,
      );

  @override
  String toString() => mensagem;
}
