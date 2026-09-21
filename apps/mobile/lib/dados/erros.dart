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
  });

  final String codigo;
  final String mensagem;

  /// O código que o cliente repete para o atendente. Aparece no rodapé do erro.
  final String? requestId;
  final int? status;

  /// campo -> problema, para marcar o campo errado no formulário.
  final Map<String, String> campos;

  bool get semSessao => codigo == 'nao_autenticado' || status == 401;
  bool get semRede => codigo == 'sem_rede';

  factory ErroDaApi.semRede() => ErroDaApi(
        codigo: 'sem_rede',
        mensagem: 'Você está sem conexão. Vamos tentar de novo quando a internet voltar.',
      );

  @override
  String toString() => mensagem;
}
